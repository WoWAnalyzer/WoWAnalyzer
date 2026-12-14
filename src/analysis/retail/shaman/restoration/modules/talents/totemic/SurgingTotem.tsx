import type { JSX } from 'react';
import SPELLS from 'common/SPELLS';
import TALENTS, { TALENTS_SHAMAN } from 'common/TALENTS/shaman';
import { SpellLink } from 'interface';
import { explanationAndDataSubsection } from 'interface/guide/components/ExplanationRow';
import { RoundedPanel } from 'interface/guide/components/GuideDivs';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { HealEvent, CastEvent, RemoveBuffEvent } from 'parser/core/Events';
import CastEfficiencyBar from 'parser/ui/CastEfficiencyBar';
import { GapHighlight } from 'parser/ui/CooldownBar';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import BoringSpellValueText from 'parser/ui/BoringSpellValueText';
import { GUIDE_CORE_EXPLANATION_PERCENT } from '../../../Guide';
import { BoxRowEntry } from 'interface/guide/components/PerformanceBoxRow';
import { didMoteExpire } from '../../../normalizers/EventLinkNormalizer';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import CastSummaryAndBreakdown from 'interface/guide/components/CastSummaryAndBreakdown';
import { HEALING_RAIN_TARGETS, WHIRLING_ELEMENTS_MOTES } from '../../../constants';
import HealingRainLocation, { HealingRainTick } from '../../core/HealingRainLocation';
import { Trans } from '@lingui/react/macro';
import { isMythicPlus } from 'common/isMythicPlus';

const DUNGEON_GROUP_SIZE = 5;
interface HealingRainTickInfo {
  timestamp: number;
  hits: number;
}

interface SurgingTotemCast {
  timestamp: number;
  WhirlingAir: number;
  WhirlingEarth: number;
  WhirlingWater: number;
}

/**
 * Pets only count if they actually got healed, as Rain prioritizes injured pets over non-injured players.
 * Fully overhealing a pet guarantees that there are not enough players in the Healing Rain.
 */
function isUsefulHit(event: HealEvent) {
  return !(event.overheal && event.amount === 0);
}

function hitsOf(tick: HealingRainTick) {
  return tick.events.length + tick.petEvents.filter(isUsefulHit).length;
}

class SurgingTotem extends Analyzer.withDependencies({
  healingRainLocation: HealingRainLocation,
}) {
  protected healingRainLocation!: HealingRainLocation;

  maxTargets = HEALING_RAIN_TARGETS;
  isDungeon = false;

  //SurgingTotemCasts: Cast[] = [];
  SurgingTotemCasts: SurgingTotemCast[] = [];
  castEntries: BoxRowEntry[] = [];

  whirlingMotesConsumed: Record<number, number> = {
    [SPELLS.WHIRLING_AIR.id]: 0,
    [SPELLS.WHIRLING_EARTH.id]: 0,
    [SPELLS.WHIRLING_WATER.id]: 0,
  };

  whirlingMotesExpired: Record<number, number> = {
    [SPELLS.WHIRLING_AIR.id]: 0,
    [SPELLS.WHIRLING_EARTH.id]: 0,
    [SPELLS.WHIRLING_WATER.id]: 0,
  };

  constructor(options: Options) {
    super(options);
    this.active =
      this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT) &&
      this.selectedCombatant.hasTalent(TALENTS.WHIRLING_ELEMENTS_TALENT);
    if (!this.active) {
      return;
    }
    this.isDungeon = isMythicPlus(this.owner.fight);
    // In dungeons the group size caps the targets, outside of them only talents matter
    this.maxTargets = this.isDungeon
      ? Math.min(HEALING_RAIN_TARGETS, DUNGEON_GROUP_SIZE)
      : HEALING_RAIN_TARGETS;
    this.addEventListener(Events.cast.by(SELECTED_PLAYER), this._onCast);
    this.addEventListener(
      Events.removebuff.by(SELECTED_PLAYER).spell(WHIRLING_ELEMENTS_MOTES),
      this._onRemoveBuff,
    );
    this.addEventListener(Events.fightend, this._onFightEnd);
  }

  _onFightEnd() {
    this._rateCasts(this.SurgingTotemCasts);
  }
  /** Ticks of Surging Totem's rain. Tier set rains are left out. */
  get totemRainTicks(): HealingRainTick[] {
    return this.healingRainLocation.rains
      .filter((rain) => rain.kind === 'totem')
      .flatMap((rain) => rain.ticks);
  }

  get healingRainTicks(): HealingRainTickInfo[] {
    return this.totemRainTicks
      .map((tick) => ({ timestamp: tick.timestamp, hits: Math.min(this.maxTargets, hitsOf(tick)) }))
      .filter((tick) => tick.hits > 0);
  }

  get totalHealingDone() {
    return this.totemRainTicks
      .flatMap((tick) => [...tick.events, ...tick.petEvents])
      .reduce((total, event) => total + event.amount + (event.absorbed || 0), 0);
  }

  get averageHitsPerTick() {
    const ticks = this.healingRainTicks;
    const totalHits = ticks.reduce((total, tick) => total + tick.hits, 0);
    return totalHits / ticks.length;
  }

  _onCast(event: CastEvent) {
    const spellId = event.ability.guid;

    if (spellId === SPELLS.SURGING_TOTEM.id) {
      this.SurgingTotemCasts.push({
        timestamp: event.timestamp,
        WhirlingAir: 0,
        WhirlingEarth: 0,
        WhirlingWater: 0,
      });
    }
  }

  _onRemoveBuff(event: RemoveBuffEvent) {
    const spellId = event.ability.guid;
    if (didMoteExpire(event)) {
      this.whirlingMotesExpired[spellId] += 1;
    } else {
      this.whirlingMotesConsumed[spellId] += 1;
      if (this.SurgingTotemCasts.length === 0) {
        // it is possible to have one of the buffs pre-pull. make up a cast at 0 if that occurred
        this.SurgingTotemCasts.push({
          timestamp: 0,
          WhirlingAir: 0,
          WhirlingEarth: 0,
          WhirlingWater: 0,
        });
      }
      switch (event.ability.guid) {
        case SPELLS.WHIRLING_AIR.id: {
          this.SurgingTotemCasts[this.SurgingTotemCasts.length - 1].WhirlingAir = 1;
          break;
        }
        case SPELLS.WHIRLING_EARTH.id: {
          this.SurgingTotemCasts[this.SurgingTotemCasts.length - 1].WhirlingEarth = 1;
          break;
        }
        case SPELLS.WHIRLING_WATER.id: {
          this.SurgingTotemCasts[this.SurgingTotemCasts.length - 1].WhirlingWater = 1;
          break;
        }
        default:
          break;
      }
    }
  }

  /** Guide subsection describing the proper usage of Surging Totem */
  get guideSubsection(): JSX.Element {
    const explanation = (
      <>
        <p>
          <b>
            <SpellLink spell={SPELLS.SURGING_TOTEM} />
          </b>{' '}
          is central to your gameplay as a Totemic Shaman. It should be active at all times as it
          casts a longer and more potent version of{' '}
          <SpellLink spell={SPELLS.HEALING_RAIN_TOTEMIC} />. You can{' '}
          {!this.selectedCombatant.hasTalent(TALENTS_SHAMAN.TOTEMIC_PROJECTION_TALENT) ? (
            <>talent into </>
          ) : (
            <>use </>
          )}
          <SpellLink spell={TALENTS_SHAMAN.TOTEMIC_PROJECTION_TALENT} /> to reposition it every 10
          seconds.
        </p>
        <p>
          It can be augmented to do more healing through{' '}
          <SpellLink spell={TALENTS.OVERFLOWING_SHORES_TALENT} /> and more damage through{' '}
          <SpellLink spell={TALENTS.ACID_RAIN_TALENT} />. Aside from being strong throughput, this
          spell also buffs <SpellLink spell={SPELLS.HEALING_WAVE} /> and{' '}
          <SpellLink spell={TALENTS.CHAIN_HEAL_TALENT} /> through{' '}
          <SpellLink spell={TALENTS.DELUGE_TALENT} />.
        </p>
        {this.selectedCombatant.hasTalent(TALENTS_SHAMAN.WHIRLING_ELEMENTS_TALENT) && (
          <p>
            Through <SpellLink spell={TALENTS_SHAMAN.WHIRLING_ELEMENTS_TALENT} />, every cast
            produces three motes, each offering a powerful buff :{' '}
            <SpellLink spell={SPELLS.WHIRLING_AIR} />, <SpellLink spell={SPELLS.WHIRLING_EARTH} />{' '}
            and <SpellLink spell={SPELLS.WHIRLING_WATER} />. You should always try and consume these
            buffs.
          </p>
        )}
      </>
    );

    const data = (
      <div>
        <RoundedPanel>
          <strong>
            <SpellLink spell={SPELLS.SURGING_TOTEM} /> cast efficiency
          </strong>
          <div className="flex-main chart" style={{ padding: 15 }}>
            {this.subStatistic()}
          </div>
          {this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT) &&
            this.guideCastBreakdown()}
        </RoundedPanel>
      </div>
    );

    return explanationAndDataSubsection(explanation, data, GUIDE_CORE_EXPLANATION_PERCENT);
  }

  subStatistic() {
    return (
      <CastEfficiencyBar
        spell={SPELLS.SURGING_TOTEM}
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
        position={STATISTIC_ORDER.CORE(1)}
        category={STATISTIC_CATEGORY.HERO_TALENTS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.surgingTotem.averageTargets.tooltip">
                <SpellLink spell={SPELLS.SURGING_TOTEM} iconStyle={{ height: '1.25em' }} /> The
                average number of targets healed by Surging Totem out of the maximum amount of{' '}
                {this.maxTargets} targets.
              </Trans>
            </p>
            {this.isDungeon && (
              <p>
                <Trans id="shaman.restoration.surgingTotem.averageTargets.tooltip.dungeon">
                  In Mythic+ the maximum is capped at {DUNGEON_GROUP_SIZE} targets, since your group
                  only has {DUNGEON_GROUP_SIZE} players and healing pets is not counted as useful.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <BoringSpellValueText spell={SPELLS.SURGING_TOTEM}>
          {this.averageHitsPerTick.toFixed(2)} <small>/ {this.maxTargets} targets per tick</small>
        </BoringSpellValueText>
      </Statistic>
    );
  }
  //<PerformanceBoxRow values={this.castEntries} />
  guideCastBreakdown() {
    return (
      <>
        <div>
          Over the course of the fight, you cast <strong>{this.SurgingTotemCasts.length}</strong>{' '}
          <SpellLink spell={SPELLS.SURGING_TOTEM} /> and consumed{' '}
          <strong>{this.whirlingMotesConsumed[SPELLS.WHIRLING_AIR.id]}</strong>{' '}
          <SpellLink spell={SPELLS.WHIRLING_AIR} />,{' '}
          <strong>{this.whirlingMotesConsumed[SPELLS.WHIRLING_EARTH.id]}</strong>{' '}
          <SpellLink spell={SPELLS.WHIRLING_EARTH} />, and{' '}
          <strong>{this.whirlingMotesConsumed[SPELLS.WHIRLING_WATER.id]}</strong>{' '}
          <SpellLink spell={SPELLS.WHIRLING_WATER} />. The following breakdown represents your usage
          of the elemental motes.
        </div>

        <CastSummaryAndBreakdown
          spell={SPELLS.SURGING_TOTEM}
          castEntries={this.castEntries}
          perfectExtraExplanation="all 3 motes consumed"
          goodExtraExplanation="2 motes consumed"
          okExtraExplanation="1 mote consumed"
          badExtraExplanation="all motes wasted"
        />
      </>
    );
  }

  _rateCasts(casts: SurgingTotemCast[]) {
    casts.forEach((SurgingTotemCast) => {
      let value = null;

      switch (
        SurgingTotemCast.WhirlingAir +
        SurgingTotemCast.WhirlingEarth +
        SurgingTotemCast.WhirlingWater
      ) {
        case 3:
          value = QualitativePerformance.Perfect;
          break;
        case 2:
          value = QualitativePerformance.Good;
          break;
        case 1:
          value = QualitativePerformance.Ok;
          break;
        default:
          value = QualitativePerformance.Fail;
      }

      const tooltip = (
        <>
          <div>
            <strong>@ {this.owner.formatTimestamp(SurgingTotemCast.timestamp)}</strong>
          </div>
          {!SurgingTotemCast.WhirlingAir && (
            <div>
              <SpellLink spell={SPELLS.WHIRLING_AIR} /> not consumed.
            </div>
          )}
          {!SurgingTotemCast.WhirlingEarth && (
            <div>
              <SpellLink spell={SPELLS.WHIRLING_EARTH} /> not consumed.
            </div>
          )}
          {!SurgingTotemCast.WhirlingWater && (
            <div>
              <SpellLink spell={SPELLS.WHIRLING_WATER} /> not consumed.
            </div>
          )}
          {value === QualitativePerformance.Perfect && <div>All motes consumed ✅</div>}
        </>
      );

      this.castEntries.push({ value, tooltip });
    });
  }
}

export default SurgingTotem;
