import type { ReactNode } from 'react';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import TALENTS from 'common/TALENTS/shaman';
import Events, { CastEvent, HealEvent } from 'parser/core/Events';
import Statistic from 'parser/ui/Statistic';
import TalentSpellText from 'parser/ui/TalentSpellText';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import { formatNumber, formatPercentage } from 'common/format';
import SPELLS from 'common/SPELLS';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import SpellLink from 'interface/SpellLink';
import HealingRainLocation from '../core/HealingRainLocation';
import { CAST_BUFFER_MS, DOWNPOUR_TARGETS, TIER_SET_SYNERGY_SHARE } from '../../constants';
import { Trans } from '@lingui/react/macro';
import { TIERS } from 'game/TIERS';

/**
 * Midnight Season 2 2p rains replicate each Downpour cast.
 * So if two rains have been spawned by the 2p and you have one active Surging Totem
 * One Downpour cast has three locations in the same moment.
 * Each of them can hit for the full number of 5 targets. If the rains are stacked
 * they can also hit the same target.
 */

function healingOf(event: HealEvent) {
  return event.amount + (event.absorbed || 0);
}

type DownpourSource = 'rain' | 'tier';

interface DownpourTally {
  rains: number;
  heals: number;
  healing: number;
  overheal: number;
}

const emptyTally = (): DownpourTally => ({ rains: 0, heals: 0, healing: 0, overheal: 0 });

function overhealPercentOf(tally: DownpourTally) {
  const total = tally.healing + tally.overheal;
  return total > 0 ? tally.overheal / total : 0;
}

function targetsPerRainOf(tally: DownpourTally) {
  return tally.rains > 0 ? tally.heals / tally.rains : 0;
}

class Downpour extends Analyzer.withDependencies({
  healingRainLocation: HealingRainLocation,
}) {
  protected healingRainLocation!: HealingRainLocation;

  isTotemic = false;
  hasTierSet = false;
  rainCasts = 0;
  downpourCasts = 0;
  downpourHits = 0;
  /** all healing done by Downpour, e.g. for mana efficiency */
  downpourHealing = 0;
  /** at your own Healing Rain or Surging Totem, and at tier set rains */
  bySource: Record<DownpourSource, DownpourTally> = { rain: emptyTally(), tier: emptyTally() };

  private downpourHeals: HealEvent[] = [];
  private downpourCastTimestamps: number[] = [];

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS.DOWNPOUR_TALENT);
    this.isTotemic = this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT);
    this.hasTierSet = this.selectedCombatant.has2PieceByTier(TIERS.MID2);

    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell([TALENTS.HEALING_RAIN_TALENT, SPELLS.SURGING_TOTEM]),
      this._onRainCast,
    );
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(SPELLS.DOWNPOUR_ABILITY),
      this._onDownpourCast,
    );
    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.DOWNPOUR_HEAL),
      this._ondownpourHealing,
    );
    this.addEventListener(Events.fightend, this._onFightEnd);
  }

  _onRainCast() {
    this.rainCasts += 1;
  }

  _onDownpourCast(event: CastEvent) {
    this.downpourCasts += 1;
    this.downpourCastTimestamps.push(event.timestamp);
  }

  _ondownpourHealing(event: HealEvent) {
    this.downpourHits += 1;
    this.downpourHealing += healingOf(event);
    this.downpourHeals.push(event);
  }

  _onFightEnd() {
    // Downpour is used to correct the locations of the spawned
    const rains = this.healingRainLocation.rainsOf(this.downpourHeals, {
      inside: true,
      targetsPerRain: DOWNPOUR_TARGETS,
    });
    this.downpourCastTimestamps.forEach((timestamp, index) => {
      const next = this.downpourCastTimestamps[index + 1] ?? Infinity;
      const notFound = this.downpourHeals.filter(
        (event) =>
          event.timestamp >= timestamp - CAST_BUFFER_MS &&
          event.timestamp < next - CAST_BUFFER_MS &&
          !rains.has(event),
      ).length;
      const onGround = this.healingRainLocation.rainsOnGroundAt(timestamp);
      const tierRains = onGround.filter((rain) => rain.kind === 'tier').length;
      this.bySource.tier.rains += tierRains + Math.ceil(notFound / DOWNPOUR_TARGETS);
      this.bySource.rain.rains += onGround.length > 0 ? onGround.length - tierRains : 1;
    });
    this.downpourHeals.forEach((event) => {
      const tally = this.bySource[(rains.get(event)?.kind ?? 'tier') === 'tier' ? 'tier' : 'rain'];
      tally.heals += 1;
      tally.healing += healingOf(event);
      tally.overheal += event.overheal || 0;
    });
  }

  get tierSetSynergyHealing() {
    return this.bySource.tier.healing;
  }

  get tierSetShare() {
    return this.tierSetSynergyHealing * TIER_SET_SYNERGY_SHARE;
  }

  get rainLocations() {
    return this.bySource.rain.rains + this.bySource.tier.rains;
  }

  get talentHealing() {
    return this.downpourHealing - this.tierSetShare;
  }

  get availableDownpourCasts() {
    return this.selectedCombatant.hasTalent(TALENTS.DOUBLE_DIP_TALENT)
      ? this.rainCasts * 2
      : this.rainCasts;
  }

  get wastedDownpourCasts() {
    return Math.max(0, this.availableDownpourCasts - this.downpourCasts);
  }

  get wastedDownpourCastsPercent() {
    return this.availableDownpourCasts > 0
      ? this.wastedDownpourCasts / this.availableDownpourCasts
      : 0;
  }

  get averageTargetsPerRain() {
    return this.rainLocations > 0 ? this.downpourHits / this.rainLocations : 0;
  }

  get rainSpell() {
    return this.isTotemic ? SPELLS.SURGING_TOTEM : TALENTS.HEALING_RAIN_TALENT;
  }

  get sources(): {
    key: DownpourSource;
    label: ReactNode;
    tally: DownpourTally;
    healing: number;
  }[] {
    return [
      {
        key: 'rain' as const,
        label: <SpellLink spell={this.rainSpell} />,
        tally: this.bySource.rain,
        healing: this.bySource.rain.healing,
      },
      {
        key: 'tier' as const,
        label: (
          <Trans id="shaman.restoration.downpour.tooltip.tierSet">
            Tier set <SpellLink spell={TALENTS.HEALING_RAIN_TALENT} />
          </Trans>
        ),
        tally: this.bySource.tier,
        healing: this.bySource.tier.healing - this.tierSetShare,
      },
    ].filter((source) => source.tally.rains > 0 || source.tally.heals > 0);
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(27)}
        category={STATISTIC_CATEGORY.TALENTS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.downpour.tooltip.targets">
                Downpour heals up to {DOWNPOUR_TARGETS} allies at every Healing Rain on the ground
                when you cast it. Targets per rain counts each of those rains, also the ones where
                nobody was healed.
              </Trans>
            </p>
            {this.hasTierSet && this.downpourCasts > 0 && (
              <table className="table table-condensed">
                <thead>
                  <tr>
                    <th>
                      <Trans id="shaman.restoration.downpour.tooltip.source">Source</Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.downpour.tooltip.rains">Rains</Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.downpour.tooltip.averageTargets">
                        Avg. targets
                      </Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.downpour.tooltip.healing">Healing</Trans>
                    </th>
                    <th>
                      <Trans id="shaman.restoration.downpour.tooltip.overhealing">
                        Overhealing
                      </Trans>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {this.sources.map((source) => (
                    <tr key={source.key}>
                      <td>{source.label}</td>
                      <td>{source.tally.rains}</td>
                      <td>{targetsPerRainOf(source.tally).toFixed(2)}</td>
                      <td>{formatNumber(source.healing)}</td>
                      <td>{formatPercentage(overhealPercentOf(source.tally))}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {this.tierSetSynergyHealing > 0 && (
              <p>
                <Trans id="shaman.restoration.downpour.tooltip.tierSetShare">
                  At tier set rains that healing needs both Downpour and the tier set, so it is
                  split evenly. Half is shown here, the other half under the tier set.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <TalentSpellText talent={TALENTS.DOWNPOUR_TALENT}>
          <div>
            <ItemHealingDone amount={this.talentHealing} />
          </div>
          <div>
            {formatNumber(this.wastedDownpourCasts)}{' '}
            <small>
              <Trans id="shaman.restoration.downpour.wastedProcs">
                wasted procs ({formatPercentage(this.wastedDownpourCastsPercent)}%)
              </Trans>
            </small>
          </div>
          <div>
            {this.averageTargetsPerRain.toFixed(2)}{' '}
            <small>
              <Trans id="shaman.restoration.downpour.targetsPerRain">
                / {DOWNPOUR_TARGETS} targets per rain
              </Trans>
            </small>
          </div>
        </TalentSpellText>
      </Statistic>
    );
  }
}

export default Downpour;
