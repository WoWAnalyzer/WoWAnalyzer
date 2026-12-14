import Analyzer, { Options, SELECTED_PLAYER, SELECTED_PLAYER_PET } from 'parser/core/Analyzer';
import TALENTS from 'common/TALENTS/shaman';
import SPELLS from 'common/SPELLS/shaman';
import Events, { DamageEvent, DeathEvent, HealEvent, SummonEvent } from 'parser/core/Events';
import { calculateEffectiveHealing, calculateOverhealing } from 'parser/core/EventCalculateLib';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import TalentSpellText from 'parser/ui/TalentSpellText';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import { formatNumber } from 'common/format';
import { SpellLink } from 'interface';
import { healingIncreases } from 'analysis/retail/shaman/restoration/constants';
import HealingRainLocation from '../../core/HealingRainLocation';
import { Trans } from '@lingui/react/macro';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';

interface HealingTideTotemWindow {
  id: number;
  instance?: number;
  start: number;
  /** Infinity until the totem expires or is removed */
  end: number;
}

/**
 * Oversurge (Totemic): Surging Totem heals for 150% more while Ascendance or Healing Tide Totem is active.
 *
 * Only Surging Totem's own rain is increased, not the Healing Rains from the Midnight Season 2 tier-set 2p.
 * Which heal belongs to which rain is only known once the rains have been located, so this is calculated
 * at the end of the fight.
 */
export default class Oversurge extends Analyzer.withDependencies({
  healingRainLocation: HealingRainLocation,
}) {
  protected healingRainLocation!: HealingRainLocation;

  healingDoneFromTalent = 0;
  overhealingDoneFromTalent = 0;

  private healingTideTotems: HealingTideTotemWindow[] = [];
  private acidRainHits: DamageEvent[] = [];

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS.OVERSURGE_TALENT);
    if (!this.active) {
      return;
    }
    if (this.selectedCombatant.hasTalent(TALENTS.HEALING_TIDE_TOTEM_TALENT)) {
      this.addEventListener(
        Events.summon.by(SELECTED_PLAYER).spell(SPELLS.HEALING_TIDE_TOTEM),
        this.onHealingTideTotemSummon,
      );
      this.addEventListener(Events.death.to(SELECTED_PLAYER_PET), this.onPetDeath);
    }
    this.addEventListener(Events.fightend, this.onFightEnd);
  }

  /** Oversurge is active while Ascendance or Healing Tide Totem is */
  isEmpowered(timestamp: number) {
    return (
      this.selectedCombatant.hasBuff(SPELLS.ASCENDANCE_RESTORATION_BUFF.id, timestamp) ||
      this.healingTideTotems.some((totem) => totem.start <= timestamp && timestamp <= totem.end)
    );
  }

  onHealingTideTotemSummon(event: SummonEvent) {
    this.healingTideTotems.push({
      id: event.targetID,
      instance: event.targetInstance,
      start: event.timestamp,
      end: Infinity,
    });
  }

  // The totem dies when it expires, or when it is removed early via 5-totem limit
  onPetDeath(event: DeathEvent) {
    const totem = this.healingTideTotems.find(
      (totem) =>
        totem.end === Infinity &&
        totem.id === event.targetID &&
        totem.instance === event.targetInstance,
    );
    if (totem) {
      totem.end = event.timestamp;
    }
  }

  onFightEnd() {
    this.healingRainLocation.rains
      .filter((rain) => rain.kind === 'totem')
      .flatMap((rain) => rain.ticks)
      .flatMap((tick) => [...tick.events, ...tick.petEvents])
      .filter((event) => this.isEmpowered(event.timestamp))
      .forEach((event: HealEvent) => {
        this.healingDoneFromTalent += calculateEffectiveHealing(
          event,
          healingIncreases.OVERSURGE_INCREASE,
        );
        this.overhealingDoneFromTalent += calculateOverhealing(
          event,
          healingIncreases.OVERSURGE_INCREASE,
        );
      });
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(2)}
        category={STATISTIC_CATEGORY.HERO_TALENTS}
        size="flexible"
        tooltip={
          <>
            <p>
              <Trans id="shaman.restoration.oversurge.healingDone.tooltip">
                <strong>{formatNumber(this.healingDoneFromTalent)}</strong> bonus healing (
                {formatNumber(this.overhealingDoneFromTalent)} overhealing) while{' '}
                <SpellLink spell={TALENTS.ASCENDANCE_RESTORATION_TALENT} /> or{' '}
                <SpellLink spell={TALENTS.HEALING_TIDE_TOTEM_TALENT} /> was active.
              </Trans>
            </p>
            {this.healingRainLocation.hasTierSet && (
              <p>
                <Trans id="shaman.restoration.oversurge.tooltip.tierSet">
                  Only <SpellLink spell={SPELLS.SURGING_TOTEM} /> itself is increased, not the extra{' '}
                  <SpellLink spell={TALENTS.HEALING_RAIN_TALENT} /> from the tier set.
                </Trans>
              </p>
            )}
          </>
        }
      >
        <TalentSpellText talent={TALENTS.OVERSURGE_TALENT}>
          <ItemHealingDone amount={this.healingDoneFromTalent} />
        </TalentSpellText>
      </Statistic>
    );
  }
}
