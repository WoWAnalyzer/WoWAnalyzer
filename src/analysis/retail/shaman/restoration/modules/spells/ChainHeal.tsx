import { Trans } from '@lingui/react/macro';
import { formatNth, formatDuration } from 'common/format';
import TALENTS from 'common/TALENTS/shaman';
import Analyzer, { SELECTED_PLAYER, Options } from 'parser/core/Analyzer';
import Events, { CastEvent, EventType, HealEvent } from 'parser/core/Events';
import { ThresholdStyle } from 'parser/core/ParseResults';
import Combatants from 'parser/shared/modules/Combatants';
import RestorationAbilityTracker from '../core/RestorationAbilityTracker';
import Statistic from 'parser/ui/Statistic';
import { STATISTIC_ORDER } from 'parser/ui/StatisticBox';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import { Spec } from 'game/SPECS';
import { SpecIcon } from 'interface';
import { isMythicPlus } from 'common/isMythicPlus';
import BoringSpellValueText from 'parser/ui/BoringSpellValueText';
import AverageTargetsHit from 'parser/ui/AverageTargetsHit';
import {
  CHAIN_HEAL_TARGETS,
  ANCESTRAL_REACH_TARGET,
  FLOW_OF_THE_TIDES_TARGET,
  ANCENDANCE_TARGET,
} from 'src/analysis/retail/shaman/restoration/constants';
import { SpellLink } from 'interface';

const CHAIN_HEAL_TARGET_EFFICIENCY = 0.97;
const HEAL_WINDOW_MS = 250;
const DUNGEON_GROUP_SIZE = 5;

interface ChainHealInfo {
  target: {
    id: number | undefined;
    name: string;
    spec: Spec | undefined;
    specClassName: string;
  };
  timestamp: number;
  castNo: number;
  hits: number;
}

class ChainHeal extends Analyzer.withDependencies({
  abilityTracker: RestorationAbilityTracker,
  combatants: Combatants,
}) {
  protected abilityTracker!: RestorationAbilityTracker;
  protected combatants!: Combatants;

  buffer: (HealEvent | CastEvent)[] = [];
  chainHealHistory: ChainHealInfo[] = [];
  castIndex = 0;
  chainHealTimestamp = 0;
  /** Max targets outside of Ascendance: base spell + choice-node talent */
  baseMaxTargets: number = CHAIN_HEAL_TARGETS;
  /** Sum of the max possible targets of every tracked cast (varies with Ascendance) */
  totalMaxTargets = 0;
  trackedCasts = 0;
  isDungeon = false;
  ascendanceCasts = 0;

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS.CHAIN_HEAL_TALENT);
    this.isDungeon = isMythicPlus(this.owner.fight);
    if (this.selectedCombatant.hasTalent(TALENTS.ANCESTRAL_REACH_TALENT)) {
      this.baseMaxTargets += ANCESTRAL_REACH_TARGET;
    } else if (this.selectedCombatant.hasTalent(TALENTS.FLOW_OF_THE_TIDES_TALENT)) {
      this.baseMaxTargets += FLOW_OF_THE_TIDES_TARGET;
    }

    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(TALENTS.CHAIN_HEAL_TALENT),
      this.chainHeal,
    );
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(TALENTS.CHAIN_HEAL_TALENT),
      this.chainHeal,
    );
    this.addEventListener(Events.fightend, this.processBuffer);
  }

  maxTargetsAt(timestamp: number) {
    const hasAscendance = this.selectedCombatant.hasBuff(
      TALENTS.ASCENDANCE_RESTORATION_TALENT.id,
      timestamp,
    );
    const talentMaxTargets = this.baseMaxTargets + (hasAscendance ? ANCENDANCE_TARGET : 0);
    // In dungeons the group size caps the targets, outside of them only talents matter
    return this.isDungeon ? Math.min(talentMaxTargets, DUNGEON_GROUP_SIZE) : talentMaxTargets;
  }

  chainHeal(event: HealEvent | CastEvent) {
    if (event.type === EventType.Cast) {
      this.trackedCasts += 1;
      this.totalMaxTargets += this.maxTargetsAt(event.timestamp);
      if (
        this.selectedCombatant.hasBuff(TALENTS.ASCENDANCE_RESTORATION_TALENT.id, event.timestamp)
      ) {
        this.ascendanceCasts += 1;
      }
    }

    if (!this.chainHealTimestamp || event.timestamp - this.chainHealTimestamp > HEAL_WINDOW_MS) {
      this.processBuffer();
      this.chainHealTimestamp = event.timestamp;
    }

    this.buffer.push({
      ...event,
    });
  }

  processBuffer() {
    if (this.buffer.length === 0) {
      return;
    }
    this.castIndex += 1;
    const currentCast = this.buffer.find((event) => event.type === EventType.Cast);
    if (!currentCast) {
      return;
    }
    const combatant = this.combatants.getEntity(currentCast);
    if (!combatant) {
      return;
    }
    this.chainHealHistory[this.castIndex] = {
      target: {
        id: currentCast.targetID,
        name: combatant.name,
        spec: combatant.spec,
        specClassName: combatant.player.type,
      },
      timestamp: currentCast.timestamp,
      castNo: this.castIndex,
      hits: this.buffer.filter((event) => event.type === EventType.Heal).length,
    };
    this.buffer = [];
  }

  get avgHits() {
    const chainHeal = this.abilityTracker.getAbility(TALENTS.CHAIN_HEAL_TALENT.id);
    const casts = chainHeal.casts;
    const hits = chainHeal.healingHits;
    return hits / casts || 0;
  }

  get casts() {
    return this.abilityTracker.getAbility(TALENTS.CHAIN_HEAL_TALENT.id).casts;
  }

  /** Average max possible targets per cast, accounting for casts made during Ascendance */
  get maxTargets() {
    if (this.trackedCasts > 0) {
      return this.totalMaxTargets / this.trackedCasts;
    }
    return this.isDungeon ? Math.min(this.baseMaxTargets, DUNGEON_GROUP_SIZE) : this.baseMaxTargets;
  }

  get maxTargetsDisplay() {
    const maxTargets = this.maxTargets;
    return Number.isInteger(maxTargets) ? maxTargets : maxTargets.toFixed(2);
  }

  get suggestedTargets() {
    return this.maxTargets * CHAIN_HEAL_TARGET_EFFICIENCY;
  }

  get suggestionThreshold() {
    return {
      actual: this.avgHits,
      isLessThan: {
        minor: this.suggestedTargets, //Missed 1 target
        average: this.suggestedTargets - 1, //Missed 2-3 targets
        major: this.suggestedTargets - 2, //Missed more than 3 targets
      },
      style: ThresholdStyle.NUMBER,
    };
  }

  statistic() {
    if (this.casts === 0) {
      return false;
    }

    const singleHits = this.chainHealHistory.filter((cast) => cast.hits === 1);

    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(2)}
        category={STATISTIC_CATEGORY.TALENTS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.chainHeal.averageTargets.tooltip.summary">
                You cast a total of {this.casts} Chain Heals, which healed an average of{' '}
                {this.avgHits.toFixed(2)} out of a possible {this.maxTargetsDisplay} targets.
              </Trans>
            </p>
            {this.ascendanceCasts > 0 &&
              (!this.isDungeon || this.baseMaxTargets < DUNGEON_GROUP_SIZE) && (
                <p>
                  <Trans id="shaman.restoration.chainHeal.averageTargets.tooltip.ascendance">
                    {this.ascendanceCasts} of these casts were made during{' '}
                    <SpellLink spell={TALENTS.ASCENDANCE_RESTORATION_TALENT} />, which allows up to{' '}
                    {ANCENDANCE_TARGET} additional targets. Only those casts count with the higher
                    maximum, so the number of possible targets is an average across all your casts.
                  </Trans>
                </p>
              )}
            {this.isDungeon && (
              <p>
                <Trans id="shaman.restoration.chainHeal.averageTargets.tooltip.dungeon">
                  In Mythic+ the maximum is capped at {DUNGEON_GROUP_SIZE} targets, since your group
                  only has {DUNGEON_GROUP_SIZE} players and healing pets is not counted as useful.
                </Trans>
              </p>
            )}
          </>
        }
        dropdown={
          <>
            <aside className="pad">
              <p>
                <Trans id="shaman.restoration.chainHeal.averageTargets.title">
                  Below are the casts that only hit the initial target. A large list indicates that
                  target selection is an area for improvement.
                </Trans>
              </p>
            </aside>
            {singleHits.length > 0 && (
              <>
                <table className="table table-condensed">
                  <thead>
                    <tr>
                      <th>
                        <Trans id="common.cast">Cast</Trans>
                      </th>
                      <th>
                        <Trans id="common.time">Time</Trans>
                      </th>
                      <th>
                        <Trans id="common.target">Target</Trans>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {this.chainHealHistory
                      .filter((cast) => cast.hits === 1)
                      .map((cast) => (
                        <tr key={cast.timestamp}>
                          <th scope="row">{formatNth(cast.castNo)}</th>
                          <td>{formatDuration(cast.timestamp - this.owner.fight.start_time, 0)}</td>
                          <td className={cast.target.specClassName.replace(' ', '')}>
                            {' '}
                            <SpecIcon spec={cast.target.spec} /> {cast.target.name}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        }
      >
        <BoringSpellValueText spell={TALENTS.CHAIN_HEAL_TALENT}>
          <AverageTargetsHit
            casts={this.casts}
            hits={this.abilityTracker.getAbility(TALENTS.CHAIN_HEAL_TALENT.id).healingHits}
          />
        </BoringSpellValueText>
      </Statistic>
    );
  }
}

export default ChainHeal;
