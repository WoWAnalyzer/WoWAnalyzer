import type { JSX } from 'react';
import SPELLS from 'common/SPELLS';
import TALENTS, { TALENTS_SHAMAN } from 'common/TALENTS/shaman';
import { SpellLink } from 'interface';
import { explanationAndDataSubsection } from 'interface/guide/components/ExplanationRow';
import { RoundedPanel } from 'interface/guide/components/GuideDivs';
import Analyzer, { Options } from 'parser/core/Analyzer';
import { HealEvent } from 'parser/core/Events';
import CastEfficiencyBar from 'parser/ui/CastEfficiencyBar';
import { GapHighlight } from 'parser/ui/CooldownBar';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import { GUIDE_CORE_EXPLANATION_PERCENT } from '../../Guide';
import { HEALING_RAIN_TARGETS } from '../../constants';
import BoringSpellValueText from 'parser/ui/BoringSpellValueText';
import { Trans } from '@lingui/react/macro';
import { isMythicPlus } from 'common/isMythicPlus';
import HealingRainLocation, { HealingRainTick } from '../core/HealingRainLocation';

const DUNGEON_GROUP_SIZE = 5;
interface HealingRainTickInfo {
  timestamp: number;
  hits: number;
}

/**
 * Pets only count if they actually got healed, as Rain prioritizes injured pets over non-injured players.
 * Fully overhealing a pet guarantees that there are not enough (injured) players in the Healing Rain.
 */
function isUsefulHit(event: HealEvent) {
  return !(event.overheal && event.amount === 0);
}

function hitsOf(tick: HealingRainTick) {
  return tick.events.length + tick.petEvents.filter(isUsefulHit).length;
}

class HealingRain extends Analyzer.withDependencies({
  healingRainLocation: HealingRainLocation,
}) {
  protected healingRainLocation!: HealingRainLocation;

  maxTargets = HEALING_RAIN_TARGETS;
  isDungeon = false;

  constructor(options: Options) {
    super(options);
    this.active =
      this.selectedCombatant.hasTalent(TALENTS.HEALING_RAIN_TALENT) &&
      !this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT);
    if (!this.active) {
      return;
    }
    this.isDungeon = isMythicPlus(this.owner.fight);
    // In dungeons the group size caps the targets, outside of them only talents matter
    this.maxTargets = this.isDungeon
      ? Math.min(HEALING_RAIN_TARGETS, DUNGEON_GROUP_SIZE)
      : HEALING_RAIN_TARGETS;
  }

  // Ticks of your own Healing Rain casts. Tier set rains are left out.
  get healingRainTicks(): HealingRainTickInfo[] {
    return this.healingRainLocation.rains
      .filter((rain) => rain.kind === 'cast')
      .flatMap((rain) => rain.ticks)
      .map((tick) => ({ timestamp: tick.timestamp, hits: Math.min(this.maxTargets, hitsOf(tick)) }))
      .filter((tick) => tick.hits > 0);
  }

  get averageHitsPerTick() {
    const ticks = this.healingRainTicks;
    const totalHits = ticks.reduce((total, tick) => total + tick.hits, 0);
    return totalHits / ticks.length;
  }

  /** Guide subsection describing the proper usage of Healing Rain */
  get guideSubsection(): JSX.Element {
    const explanation = (
      <p>
        <b>
          <SpellLink spell={TALENTS_SHAMAN.HEALING_RAIN_TALENT} />
        </b>{' '}
        is one of your best sources of consistent throughput and can be augmented to do more healing
        through <SpellLink spell={TALENTS.OVERFLOWING_SHORES_TALENT} /> and more damage through{' '}
        <SpellLink spell={TALENTS.ACID_RAIN_TALENT} />. Aside from being strong throughput, this{' '}
        spell also buffs <SpellLink spell={SPELLS.HEALING_WAVE} /> and{' '}
        <SpellLink spell={TALENTS.CHAIN_HEAL_TALENT} /> through{' '}
        <SpellLink spell={TALENTS.DELUGE_TALENT} />
      </p>
    );

    const data = (
      <div>
        <RoundedPanel>
          <strong>
            <SpellLink spell={TALENTS_SHAMAN.HEALING_RAIN_TALENT} /> cast efficiency
          </strong>
          <div className="flex-main chart" style={{ padding: 15 }}>
            {this.subStatistic()}
          </div>
        </RoundedPanel>
      </div>
    );

    return explanationAndDataSubsection(explanation, data, GUIDE_CORE_EXPLANATION_PERCENT);
  }

  subStatistic() {
    return (
      <CastEfficiencyBar
        spell={TALENTS_SHAMAN.HEALING_RAIN_TALENT}
        gapHighlightMode={GapHighlight.FullCooldown}
        minimizeIcons
        useThresholds
      />
    );
  }

  statistic() {
    if (isNaN(this.averageHitsPerTick)) {
      return false;
    }

    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(24)}
        category={STATISTIC_CATEGORY.TALENTS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.healingRain.averageTargets.tooltip">
                <SpellLink spell={SPELLS.HEALING_RAIN_HEAL} iconStyle={{ height: '1.25em' }} /> The
                average number of targets healed per Healing Rain tick out of the maximum amount of{' '}
                {this.maxTargets} targets.
              </Trans>
            </p>
            {this.isDungeon && (
              <p>
                <Trans id="shaman.restoration.healingRain.averageTargets.tooltip.dungeon">
                  In Mythic+ the maximum is capped at {DUNGEON_GROUP_SIZE} targets, since your group
                  only has {DUNGEON_GROUP_SIZE} players and healing pets is not counted as useful.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <BoringSpellValueText spell={SPELLS.HEALING_RAIN_HEAL}>
          {this.averageHitsPerTick.toFixed(2)} <small>/ {this.maxTargets} targets per tick</small>
        </BoringSpellValueText>
      </Statistic>
    );
  }
}

export default HealingRain;
