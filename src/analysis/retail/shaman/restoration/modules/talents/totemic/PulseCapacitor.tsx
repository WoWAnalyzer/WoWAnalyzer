import TALENTS from 'common/TALENTS/shaman';
import Analyzer, { Options } from 'parser/core/Analyzer';
import { calculateEffectiveHealing } from 'parser/core/EventCalculateLib';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import { formatNumber } from 'common/format';
import TalentSpellText from 'parser/ui/TalentSpellText';
import { healingIncreases } from '../../../constants';
import HealingRainLocation from '../../core/HealingRainLocation';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';

class PulseCapacitor extends Analyzer.withDependencies({
  healingRainLocation: HealingRainLocation,
}) {
  protected healingRainLocation!: HealingRainLocation;

  constructor(options: Options) {
    super(options);

    this.active = this.selectedCombatant.hasTalent(TALENTS.PULSE_CAPACITOR_TALENT);
  }

  get healingContribution() {
    return this.healingRainLocation.rains
      .filter((rain) => rain.kind === 'totem')
      .flatMap((rain) => rain.ticks)
      .flatMap((tick) => [...tick.events, ...tick.petEvents])
      .reduce(
        (total, event) =>
          total + calculateEffectiveHealing(event, healingIncreases.PULSE_CAPACITOR_INCREASE),
        0,
      );
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(3)}
        category={STATISTIC_CATEGORY.HERO_TALENTS}
        size="flexible"
        tooltip={
          <>
            <strong>{formatNumber(this.healingContribution)}</strong> bonus healing
          </>
        }
      >
        <TalentSpellText talent={TALENTS.PULSE_CAPACITOR_TALENT}>
          <ItemHealingDone amount={this.healingContribution} />
        </TalentSpellText>
      </Statistic>
    );
  }
}

export default PulseCapacitor;
