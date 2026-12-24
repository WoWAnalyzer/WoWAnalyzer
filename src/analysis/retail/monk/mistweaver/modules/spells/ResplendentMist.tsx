import { formatNumber, formatPercentage } from 'common/format';
import SPELLS from 'common/SPELLS';
import { TALENTS_MONK } from 'common/TALENTS';
import { SpellLink } from 'interface';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { HasHitpoints, HealEvent } from 'parser/core/Events';
import { calculateEffectiveHealing } from 'parser/core/EventCalculateLib';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import StatisticListBoxItem from 'parser/ui/StatisticListBoxItem';
import TalentSpellText from 'parser/ui/TalentSpellText';
import { RESPLENDENT_MIST_MAX_INCREASE_PER_RANK } from '../../constants';

// gust of mists healing scales linearly with the target's missing health
class ResplendentMist extends Analyzer {
  talent = TALENTS_MONK.RESPLENDENT_MIST_TALENT;
  healing = 0;
  excludedHealing = 0;
  maxIncrease: number;

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(this.talent);
    this.maxIncrease =
      RESPLENDENT_MIST_MAX_INCREASE_PER_RANK * this.selectedCombatant.getTalentRank(this.talent);

    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell([SPELLS.GUSTS_OF_MISTS, SPELLS.GUST_OF_MISTS_CHIJI]),
      this.onGustHeal,
    );
  }

  private onGustHeal(event: HealEvent) {
    const healAmount = event.amount || 0;
    if (!HasHitpoints(event)) {
      this.excludedHealing += healAmount;
      return;
    }

    const hpBeforeHeal = event.hitPoints - healAmount;
    const increase = (1 - hpBeforeHeal / event.maxHitPoints) * this.maxIncrease;
    this.healing += calculateEffectiveHealing(event, increase);
  }

  subStatistic() {
    return (
      <StatisticListBoxItem
        title={<SpellLink spell={this.talent} />}
        value={`${formatPercentage(this.owner.getPercentageOfTotalHealingDone(this.healing))} %`}
      />
    );
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(12)}
        size="flexible"
        category={STATISTIC_CATEGORY.TALENTS}
        tooltip={
          <>
            <div>Total Healed: {formatNumber(this.healing)}</div>
            {this.excludedHealing > 0 && (
              <div>
                Excluded healing with incomplete data:{' '}
                {formatPercentage(this.owner.getPercentageOfTotalHealingDone(this.excludedHealing))}
                % of total
              </div>
            )}
          </>
        }
      >
        <TalentSpellText talent={this.talent}>
          <ItemHealingDone amount={this.healing} />
        </TalentSpellText>
      </Statistic>
    );
  }
}

export default ResplendentMist;
