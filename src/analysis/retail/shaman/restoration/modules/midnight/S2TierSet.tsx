import type { ReactNode } from 'react';
import { Trans } from '@lingui/react/macro';
import { formatNumber } from 'common/format';
import { SHAMAN_MID2_ID } from 'common/ITEMS';
import SPELLS from 'common/SPELLS/shaman';
import TALENTS from 'common/TALENTS/shaman';
import { TIERS } from 'game/TIERS';
import { SpellLink } from 'interface';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { AbsorbedEvent, CastEvent, DamageEvent, HealEvent } from 'parser/core/Events';
import ItemDamageDone from 'parser/ui/ItemDamageDone';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import ItemSetBonus from 'parser/ui/ItemSetBonus';
import ItemSetBonuses from 'parser/ui/ItemSetBonuses';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import { MID2_SET_TITLE } from 'analysis/retail/shaman/shared/constants';
import { CAST_BUFFER_MS, TIER_SET_SYNERGY_SHARE } from '../../constants';
import HealingRainLocation from '../core/HealingRainLocation';
import Deluge from '../talents/Deluge';
import Downpour from '../talents/Downpour';
import Tidewaters from '../talents/Tidewaters';

/**
 * Midnight Season 2 tier-set (Ophidian Oracle's Prophecy).
 *
 * 2-piece: Healing Wave and Chain Heal can create an extra Healing Rain at their target's location.
 * 4-piece: Condensation, a watery shield for allies inside Healing Rain.
 *
 * The extra Healing Rains have no spell id of their own, HealingRainLocation tells them apart from your own rain.
 * Overflowing Shores and Tidewaters trigger when one appears, Acid Rain damages enemies inside them, Downpour heals at
 * them too when you cast it, and Deluge works inside them. Oversurge only increases Surging Totem's own rain.
 * Healing that needs both the tier set and a talent is split evenly between the two (their Shapley value), the
 * talent's module shows the other half. Overflowing Shores and Acid Rain have no module of their own.
 */

interface TierSetShare {
  key: string;
  label: ReactNode;
  amount: number;
  isDamage?: boolean;
}

function amountOf(event: HealEvent | DamageEvent) {
  return event.amount + (event.absorbed || 0);
}

class S2TierSet extends Analyzer.withDependencies({
  healingRainLocation: HealingRainLocation,
  tidewaters: Tidewaters,
  deluge: Deluge,
  downpour: Downpour,
}) {
  private readonly has4Piece: boolean;

  private ownRainCasts: number[] = [];
  private overflowingShoresHeals: HealEvent[] = [];
  private acidRainHits: DamageEvent[] = [];
  private condensationAbsorbed = 0;
  private condensationShields = 0;

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.has2PieceByTier(TIERS.MID2);
    this.has4Piece = this.selectedCombatant.has4PieceByTier(TIERS.MID2);
    if (!this.active) {
      return;
    }

    this.addEventListener(
      Events.cast
        .by(SELECTED_PLAYER)
        .spell([TALENTS.HEALING_RAIN_TALENT, SPELLS.SURGING_TOTEM, SPELLS.HEALING_RAIN_TOTEMIC]),
      (event: CastEvent) => this.ownRainCasts.push(event.timestamp),
    );
    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.OVERFLOWING_SHORES_HEAL),
      (event: HealEvent) => this.overflowingShoresHeals.push(event),
    );
    this.addEventListener(
      Events.damage.by(SELECTED_PLAYER).spell(SPELLS.ACID_RAIN_DAMAGE),
      (event: DamageEvent) => this.acidRainHits.push(event),
    );

    if (this.has4Piece) {
      this.addEventListener(
        Events.absorbed.by(SELECTED_PLAYER).spell(SPELLS.MIDNIGHT_S2_CONDENSATION),
        (event: AbsorbedEvent) => (this.condensationAbsorbed += event.amount),
      );
      this.addEventListener(
        Events.applybuff.by(SELECTED_PLAYER).spell(SPELLS.MIDNIGHT_S2_CONDENSATION),
        () => (this.condensationShields += 1),
      );
    }
  }

  get tierRains() {
    return this.deps.healingRainLocation.rains.filter((rain) => rain.kind === 'tier');
  }

  /** Healing Rain ticks of the tier set rains */
  get rainHealing() {
    return this.tierRains
      .flatMap((rain) => rain.ticks)
      .flatMap((tick) => [...tick.events, ...tick.petEvents])
      .reduce((total, event) => total + amountOf(event), 0);
  }

  /** Overflowing Shores lands with your own cast, any other Overflowing Shores comes from a tier set rain */
  get overflowingShoresShare() {
    return (
      this.overflowingShoresHeals
        .filter(
          (event) =>
            !this.ownRainCasts.some(
              (timestamp) => Math.abs(event.timestamp - timestamp) <= CAST_BUFFER_MS,
            ),
        )
        .reduce((total, event) => total + amountOf(event), 0) * TIER_SET_SYNERGY_SHARE
    );
  }

  // Acid Rain, every rain deals its own damage with its ticks.
  get acidRainShare() {
    const rains = this.deps.healingRainLocation.rainsOf(this.acidRainHits, { withTicks: true });
    return (
      this.acidRainHits
        .filter((event) => (rains.get(event)?.kind ?? 'tier') === 'tier')
        .reduce((total, event) => total + amountOf(event), 0) * TIER_SET_SYNERGY_SHARE
    );
  }

  get twoPieceShares(): TierSetShare[] {
    const shares: TierSetShare[] = [
      {
        key: 'rain',
        label: <SpellLink spell={TALENTS.HEALING_RAIN_TALENT} />,
        amount: this.rainHealing,
      },
      {
        key: 'overflowingShores',
        label: <SpellLink spell={TALENTS.OVERFLOWING_SHORES_TALENT} />,
        amount: this.overflowingShoresShare,
      },
      {
        key: 'tidewaters',
        label: <SpellLink spell={TALENTS.TIDEWATERS_TALENT} />,
        amount: this.deps.tidewaters.tierSetShare,
      },
      {
        key: 'deluge',
        label: <SpellLink spell={TALENTS.DELUGE_TALENT} />,
        amount: this.deps.deluge.tierSetShare,
      },
      {
        key: 'downpour',
        label: <SpellLink spell={TALENTS.DOWNPOUR_TALENT} />,
        amount: this.deps.downpour.tierSetShare,
      },
      {
        key: 'acidRain',
        label: <SpellLink spell={TALENTS.ACID_RAIN_TALENT} />,
        amount: this.acidRainShare,
        isDamage: true,
      },
    ];
    return shares.filter((share) => share.key === 'rain' || share.amount > 0);
  }

  statistic() {
    const shares = this.twoPieceShares;
    const twoPieceHealing = shares
      .filter((share) => !share.isDamage)
      .reduce((total, share) => total + share.amount, 0);
    const twoPieceDamage = shares
      .filter((share) => share.isDamage)
      .reduce((total, share) => total + share.amount, 0);
    const hasSharesWithoutModule = shares.some(
      (share) => share.key === 'overflowingShores' || share.key === 'acidRain',
    );

    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(1)}
        category={STATISTIC_CATEGORY.ITEMS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.tierSet.tooltip.explanation">
                The 2-piece creates extra <SpellLink spell={TALENTS.HEALING_RAIN_TALENT} />. Healing
                that needs both the tier set and one of your talents is split evenly between them,
                so the talent shows the other half.
              </Trans>
            </p>
            <table className="table table-condensed">
              <thead>
                <tr>
                  <th>
                    <Trans id="shaman.restoration.tierSet.tooltip.source">Source</Trans>
                  </th>
                  <th>
                    <Trans id="shaman.restoration.tierSet.tooltip.share">Tier set share</Trans>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shares.map((share) => (
                  <tr key={share.key}>
                    <td>{share.label}</td>
                    <td>
                      {formatNumber(share.amount)}
                      {share.isDamage && (
                        <>
                          {' '}
                          <small>
                            <Trans id="shaman.restoration.tierSet.tooltip.damage">damage</Trans>
                          </small>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {hasSharesWithoutModule && (
              <p>
                <Trans id="shaman.restoration.tierSet.tooltip.noModule">
                  <SpellLink spell={TALENTS.OVERFLOWING_SHORES_TALENT} /> and{' '}
                  <SpellLink spell={TALENTS.ACID_RAIN_TALENT} /> have no statistic of their own, so
                  their half is not shown anywhere else.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <ItemSetBonuses setId={SHAMAN_MID2_ID} title={MID2_SET_TITLE}>
          <ItemSetBonus
            pieces={2}
            label={
              <Trans id="shaman.restoration.tierSet.twoPiece">
                Extra <SpellLink spell={TALENTS.HEALING_RAIN_TALENT} />
              </Trans>
            }
          >
            <div>
              <ItemHealingDone amount={twoPieceHealing} />
            </div>
            {twoPieceDamage > 0 && (
              <div>
                <ItemDamageDone amount={twoPieceDamage} />
              </div>
            )}
            <div>
              {this.deps.healingRainLocation.tierRainsCreated}{' '}
              <small>
                <Trans id="shaman.restoration.tierSet.rainsCreated">rains created</Trans>
              </small>
            </div>
          </ItemSetBonus>
          {this.has4Piece && (
            <>
              <hr />
              <ItemSetBonus
                pieces={4}
                label={<SpellLink spell={SPELLS.MIDNIGHT_S2_CONDENSATION} />}
              >
                <div>
                  <ItemHealingDone amount={this.condensationAbsorbed} />
                </div>
                <div>
                  {this.condensationShields}{' '}
                  <small>
                    <Trans id="shaman.restoration.tierSet.shieldsApplied">shields applied</Trans>
                  </small>
                </div>
              </ItemSetBonus>
            </>
          )}
        </ItemSetBonuses>
      </Statistic>
    );
  }
}

export default S2TierSet;
