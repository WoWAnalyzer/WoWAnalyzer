import type { ReactNode } from 'react';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import SPELLS from 'common/SPELLS/shaman';
import TALENTS from 'common/TALENTS/shaman';
import Events, { HealEvent } from 'parser/core/Events';
import { calculateEffectiveHealing } from 'parser/core/EventCalculateLib';
import Combatants from 'parser/shared/modules/Combatants';
import DonutChart from 'parser/ui/DonutChart';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import TalentSpellText from 'parser/ui/TalentSpellText';
import { formatNumber, formatPercentage } from 'common/format';
import { SpellLink } from 'interface';
import { Trans } from '@lingui/react/macro';
import { TIERS } from 'game/TIERS';
import { healingIncreases, RESTORATION_COLORS, TIER_SET_SYNERGY_SHARE } from '../../constants';
import HealingRainLocation from '../core/HealingRainLocation';
import RiptideTracker from '../core/RiptideTracker';

/**
 * Healing Wave and Chain Heal heal for an additional 15% on targets within your Healing Rain or affected by your
 * Riptide.
 *
 * The bonus applies once, so a target with Riptide that also stands in Healing Rain is counted under Riptide.
 * Healing Rain includes Surging Totem's rain and the rains from the Midnight Season 2 tier-set 2p. Rain positions are only
 * known once their heals have landed, so that part is worked out at the end of the fight. Pets are not counted.
 */

type DelugeSource = 'riptide' | 'rain' | 'tier';

interface Tally {
  heals: number;
  healing: number;
}

const emptyTally = (): Tally => ({ heals: 0, healing: 0 });

// space between the two charts, with a divider in the same color as the <hr /> above them
const CHART_SPACING = 15;
const CHART_DIVIDER = { borderLeft: '1px solid #4f4f4f', paddingLeft: CHART_SPACING };

class Deluge extends Analyzer.withDependencies({
  combatants: Combatants,
  healingRainLocation: HealingRainLocation,
  riptideTracker: RiptideTracker,
}) {
  protected combatants!: Combatants;
  protected healingRainLocation!: HealingRainLocation;
  protected riptideTracker!: RiptideTracker;

  delugeIncrease = healingIncreases.DELUGE_HEALING_INCREASE;
  isTotemic = false;
  hasTierSet = false;
  totalHeals = 0;
  bySource: Record<DelugeSource, Tally> = {
    riptide: emptyTally(),
    rain: emptyTally(),
    tier: emptyTally(),
  };
  bySpell: Record<number, Tally> = {
    [SPELLS.HEALING_WAVE.id]: emptyTally(),
    [TALENTS.CHAIN_HEAL_TALENT.id]: emptyTally(),
  };

  /** Deluge healing on heals inside tier set rains, before splitting it with the tier set */
  tierSetSynergyHealing = 0;

  private healsToCheckForRain: HealEvent[] = [];

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS.DELUGE_TALENT);
    if (!this.active) {
      return;
    }
    this.isTotemic = this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT);
    this.hasTierSet = this.selectedCombatant.has2PieceByTier(TIERS.MID2);
    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell([TALENTS.CHAIN_HEAL_TALENT, SPELLS.HEALING_WAVE]),
      this._onHeal,
    );
    this.addEventListener(Events.fightend, this._onFightEnd);
  }

  get healing() {
    return this.bySource.riptide.healing + this.bySource.rain.healing + this.bySource.tier.healing;
  }

  get fromRiptideHealing() {
    return this.bySource.riptide.healing;
  }

  /** Player hard cast Healing Rain or Surging Totem */
  get fromHealingRainHealing() {
    return this.bySource.rain.healing;
  }

  get fromTierRainHealing() {
    return this.bySource.tier.healing;
  }

  get increasedHeals() {
    return this.bySource.riptide.heals + this.bySource.rain.heals + this.bySource.tier.heals;
  }

  get rainSpell() {
    return this.isTotemic ? SPELLS.SURGING_TOTEM : TALENTS.HEALING_RAIN_TALENT;
  }

  _onHeal(event: HealEvent) {
    // Pets are not tracked
    if (!this.combatants.players[event.targetID]) {
      return;
    }
    this.totalHeals += 1;
    const targetId = event.targetID;
    if (
      this.riptideTracker.hots[targetId] &&
      this.riptideTracker.hots[targetId][TALENTS.RIPTIDE_TALENT.id]
    ) {
      this.record('riptide', event);
    } else {
      // Checked for Healing Rain at the end, so that it doesn't double dip on targets with Riptide
      this.healsToCheckForRain.push(event);
    }
  }

  _onFightEnd() {
    this.healsToCheckForRain.forEach((event) => {
      const rain = this.healingRainLocation.healingRainAt(event);
      if (rain) {
        this.record(rain.kind === 'tier' ? 'tier' : 'rain', event);
      }
    });
  }

  /** Splitting between S2 2p Healing rain and Deluge, this is the tier set's share */
  get tierSetShare() {
    return this.tierSetSynergyHealing * TIER_SET_SYNERGY_SHARE;
  }

  private record(source: DelugeSource, event: HealEvent) {
    let healing = calculateEffectiveHealing(event, this.delugeIncrease);
    if (source === 'tier') {
      this.tierSetSynergyHealing += healing;
      healing -= healing * TIER_SET_SYNERGY_SHARE;
    }
    this.bySource[source].heals += 1;
    this.bySource[source].healing += healing;
    this.bySpell[event.ability.guid].heals += 1;
    this.bySpell[event.ability.guid].healing += healing;
  }

  private valueTooltip(tally: Tally): ReactNode {
    return (
      <Trans id="shaman.restoration.deluge.chart.valueTooltip">
        {formatNumber(tally.healing)} healing from {tally.heals} increased heals
      </Trans>
    );
  }

  get sourceChart() {
    const items = [
      {
        color: RESTORATION_COLORS.RIPTIDE,
        label: <Trans id="shaman.restoration.spell.riptide">Riptide</Trans>,
        spellId: TALENTS.RIPTIDE_TALENT.id,
        tally: this.bySource.riptide,
      },
      {
        color: RESTORATION_COLORS.HEALING_RAIN,
        label: this.isTotemic ? (
          <Trans id="shaman.restoration.spell.surgingTotem">Surging Totem</Trans>
        ) : (
          <Trans id="shaman.restoration.spell.healingRain">Healing Rain</Trans>
        ),
        spellId: this.rainSpell.id,
        tally: this.bySource.rain,
      },
      {
        color: RESTORATION_COLORS.HEALING_RAIN_TIER_SET,
        label: <Trans id="shaman.restoration.deluge.chart.tierSet">Tier Set</Trans>,
        spellId: TALENTS.HEALING_RAIN_TALENT.id,
        tally: this.bySource.tier,
      },
    ];
    return this.chart(items);
  }

  get spellChart() {
    const items = [
      {
        color: RESTORATION_COLORS.CHAIN_HEAL,
        label: <Trans id="shaman.restoration.spell.chainHeal">Chain Heal</Trans>,
        spellId: TALENTS.CHAIN_HEAL_TALENT.id,
        tally: this.bySpell[TALENTS.CHAIN_HEAL_TALENT.id],
      },
      {
        color: RESTORATION_COLORS.HEALING_WAVE,
        label: <Trans id="shaman.restoration.spell.healingWave">Healing Wave</Trans>,
        spellId: SPELLS.HEALING_WAVE.id,
        tally: this.bySpell[SPELLS.HEALING_WAVE.id],
      },
    ];
    return this.chart(items);
  }

  private chart(
    items: { color: string; label: ReactNode; spellId: number; tally: Tally }[],
  ): ReactNode {
    const chartItems = items
      .filter((item) => item.tally.healing > 0)
      .sort((a, b) => b.tally.healing - a.tally.healing)
      .map(({ tally, ...item }) => ({
        ...item,
        value: tally.healing,
        valueTooltip: this.valueTooltip(tally),
      }));
    return <DonutChart items={chartItems} />;
  }

  statistic() {
    const increasedShare = this.totalHeals > 0 ? this.increasedHeals / this.totalHeals : 0;
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(25)}
        category={STATISTIC_CATEGORY.TALENTS}
        size="flexible"
        wide
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.deluge.tooltip.explanation">
                <SpellLink spell={SPELLS.HEALING_WAVE} /> and{' '}
                <SpellLink spell={TALENTS.CHAIN_HEAL_TALENT} /> heal for more on targets with your{' '}
                <SpellLink spell={TALENTS.RIPTIDE_TALENT} /> or standing in a Healing Rain. The
                bonus applies once per heal, so each heal is counted under one source:
              </Trans>
            </p>
            <ul>
              <li>
                <Trans id="shaman.restoration.deluge.tooltip.riptide">
                  <SpellLink spell={TALENTS.RIPTIDE_TALENT} />: the target had your Riptide, even if
                  it also stood in a Healing Rain.
                </Trans>
              </li>
              <li>
                <Trans id="shaman.restoration.deluge.tooltip.rain">
                  <SpellLink spell={this.rainSpell} />: the target had no Riptide and stood in your
                  own rain.
                </Trans>
              </li>
              {this.hasTierSet && (
                <li>
                  <Trans id="shaman.restoration.deluge.tooltip.tierSet">
                    Tier set <SpellLink spell={TALENTS.HEALING_RAIN_TALENT} />: the target had no
                    Riptide and only stood in a rain from the tier set.
                  </Trans>
                </li>
              )}
            </ul>
            <p>
              <Trans id="shaman.restoration.deluge.tooltip.pets">
                Heals on pets are not counted.
              </Trans>
            </p>
            {this.tierSetSynergyHealing > 0 && (
              <p>
                <Trans id="shaman.restoration.deluge.tooltip.tierSetShare">
                  Heals on targets inside tier set rains need both Deluge and the tier set, so that
                  healing is split evenly. Half is shown here, the other half under the tier set.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <TalentSpellText talent={TALENTS.DELUGE_TALENT}>
          <div>
            <ItemHealingDone amount={this.healing} />
          </div>
          {this.totalHeals > 0 && (
            <div>
              {formatPercentage(increasedShare, 0)}%{' '}
              <small>
                <Trans id="shaman.restoration.deluge.increasedShare">
                  of {this.totalHeals} heals increased
                </Trans>
              </small>
            </div>
          )}
        </TalentSpellText>
        {this.healing > 0 && (
          <aside className="pad">
            <hr />
            <div className="flex" style={{ gap: CHART_SPACING }}>
              <div className="flex-main">
                <header>
                  <label>
                    <Trans id="shaman.restoration.deluge.chart.bySource">
                      Bonus healing by source
                    </Trans>
                  </label>
                </header>
                {this.sourceChart}
              </div>
              <div className="flex-main" style={CHART_DIVIDER}>
                <header>
                  <label>
                    <Trans id="shaman.restoration.deluge.chart.bySpell">
                      Bonus healing by spell
                    </Trans>
                  </label>
                </header>
                {this.spellChart}
              </div>
            </div>
          </aside>
        )}
      </Statistic>
    );
  }
}

export default Deluge;
