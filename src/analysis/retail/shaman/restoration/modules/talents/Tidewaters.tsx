import type { ReactNode } from 'react';
import SPELLS from 'common/SPELLS';
import TALENTS_SHAMAN from 'common/TALENTS/shaman';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { HealEvent } from 'parser/core/Events';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import Statistic from 'parser/ui/Statistic';
import { formatNumber, formatPercentage } from 'common/format';
import TalentSpellText from 'parser/ui/TalentSpellText';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import SpellLink from 'interface/SpellLink';
import { Trans } from '@lingui/react/macro';
import { TIERS } from 'game/TIERS';
import { getTidewatersCast } from '../../normalizers/EventLinkNormalizer';
import { TIER_SET_SYNERGY_SHARE } from '../../constants';

/**
 * When you cast Healing Rain, each ally with your Riptide on them is healed for (264.6% of Spell power).
 *
 * Surging Totem's Healing Rain and the Healing Rains from the Midnight Season 2 tier-set 2p trigger it as well. The heals of
 * one trigger are grouped together. EventLinkNormalizer links them to the Healing Rain or Surging Totem cast that
 * triggered them, triggers without a cast come from the tier set.
 */

interface TidewatersTrigger {
  timestamp: number;
  // each ally is healed once per trigger, counting targets keeps a doubled heal from counting twice.
  targets: Set<number>;
  healing: number;
  overheal: number;
  fromCast: boolean;
}

interface TidewatersSource {
  key: string;
  label: ReactNode;
  triggers: TidewatersTrigger[];
  healing: number;
}

// all heals of one trigger land at the same time
const TRIGGER_BUFFER_MS = 100;

function healingOf(triggers: TidewatersTrigger[]) {
  return triggers.reduce((total, trigger) => total + trigger.healing, 0);
}

function overhealPercentOf(triggers: TidewatersTrigger[]) {
  const overheal = triggers.reduce((total, trigger) => total + trigger.overheal, 0);
  const total = healingOf(triggers) + overheal;
  return total > 0 ? overheal / total : 0;
}

function averageTargetsOf(triggers: TidewatersTrigger[]) {
  if (triggers.length === 0) {
    return 0;
  }
  return triggers.reduce((total, trigger) => total + trigger.targets.size, 0) / triggers.length;
}

export default class Tidewaters extends Analyzer {
  triggers: TidewatersTrigger[] = [];
  isTotemic = false;
  hasTierSet = false;

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS_SHAMAN.TIDEWATERS_TALENT);
    if (!this.active) {
      return;
    }
    this.isTotemic = this.selectedCombatant.hasTalent(TALENTS_SHAMAN.SURGING_TOTEM_TALENT);
    this.hasTierSet = this.selectedCombatant.has2PieceByTier(TIERS.MID2);

    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.TIDEWATERS_HEAL),
      this.onTidewatersHeal,
    );
  }

  /** Player cast */
  get rainSpell() {
    return this.isTotemic ? SPELLS.SURGING_TOTEM : TALENTS_SHAMAN.HEALING_RAIN_TALENT;
  }

  get castTriggers() {
    return this.triggers.filter((trigger) => trigger.fromCast);
  }

  get tierTriggers() {
    return this.triggers.filter((trigger) => !trigger.fromCast);
  }

  /** Healing credited to Tidewaters: All player casts and their respective share from 2p */
  get tidewatersHealing() {
    return healingOf(this.castTriggers) + healingOf(this.tierTriggers) - this.tierSetShare;
  }

  /** Sharply */
  get tierSetShare() {
    return healingOf(this.tierTriggers) * TIER_SET_SYNERGY_SHARE;
  }

  get averageTargets() {
    return averageTargetsOf(this.triggers);
  }

  onTidewatersHeal(event: HealEvent) {
    let trigger = this.triggers[this.triggers.length - 1];
    if (!trigger || event.timestamp - trigger.timestamp > TRIGGER_BUFFER_MS) {
      trigger = {
        timestamp: event.timestamp,
        targets: new Set(),
        healing: 0,
        overheal: 0,
        fromCast: false,
      };
      this.triggers.push(trigger);
    }
    trigger.targets.add(event.targetID);
    trigger.healing += event.amount + (event.absorbed || 0);
    trigger.overheal += event.overheal || 0;
    if (getTidewatersCast(event)) {
      trigger.fromCast = true;
    }
  }

  get sources(): TidewatersSource[] {
    return [
      {
        key: 'cast',
        label: <SpellLink spell={this.rainSpell} />,
        triggers: this.castTriggers,
        healing: healingOf(this.castTriggers),
      },
      {
        key: 'tier',
        label: (
          <Trans id="shaman.restoration.tidewaters.tooltip.tierSet">
            Tier set <SpellLink spell={TALENTS_SHAMAN.HEALING_RAIN_TALENT} />
          </Trans>
        ),
        triggers: this.tierTriggers,
        healing: healingOf(this.tierTriggers) - this.tierSetShare,
      },
    ].filter((source) => source.triggers.length > 0);
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(26)}
        category={STATISTIC_CATEGORY.TALENTS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.tidewaters.tooltip.explanation">
                Each time Tidewaters triggers, every ally with your{' '}
                <SpellLink spell={TALENTS_SHAMAN.RIPTIDE_TALENT} /> is healed. More targets per
                trigger means your Riptides were spread wider when it happened.
              </Trans>
            </p>
            {this.hasTierSet && this.triggers.length > 0 && (
              <table className="table table-condensed">
                <thead>
                  <tr>
                    <th>
                      <Trans id="shaman.restoration.tidewaters.tooltip.source">Source</Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.tidewaters.tooltip.triggers">Triggers</Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.tidewaters.tooltip.averageTargets">
                        Avg. targets
                      </Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.tidewaters.tooltip.healing">Healing</Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.tidewaters.tooltip.overhealing">
                        Overhealing
                      </Trans>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {this.sources.map((source) => (
                    <tr key={source.key}>
                      <td>{source.label}</td>
                      <td>{source.triggers.length}</td>
                      <td>{averageTargetsOf(source.triggers).toFixed(2)}</td>
                      <td>{formatNumber(source.healing)}</td>
                      <td>{formatPercentage(overhealPercentOf(source.triggers))}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {this.tierTriggers.length > 0 && (
              <p>
                <Trans id="shaman.restoration.tidewaters.tooltip.tierSetShare">
                  Triggers from tier set rains need both Tidewaters and the tier set, so their
                  healing is split evenly. Half is shown here, the other half under the tier set.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <TalentSpellText talent={TALENTS_SHAMAN.TIDEWATERS_TALENT}>
          <div>
            <ItemHealingDone amount={this.tidewatersHealing} />
          </div>
          {this.triggers.length > 0 && (
            <div>
              {this.averageTargets.toFixed(2)}{' '}
              <small>
                <Trans id="shaman.restoration.tidewaters.averageTargets">
                  average targets per trigger
                </Trans>
              </small>
            </div>
          )}
        </TalentSpellText>
      </Statistic>
    );
  }
}
