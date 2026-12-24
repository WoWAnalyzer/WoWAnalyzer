import type { JSX } from 'react';
import AspectOfHarmonyBaseAnalyzer, {
  CastInfo,
} from 'analysis/retail/monk/shared/hero/MasterOfHarmony/talents/AspectOfHarmonyBase';
import { formatNumber, formatPercentage } from 'common/format';
import SPELLS from 'common/SPELLS';
import Spell from 'common/SPELLS/Spell';
import { TALENTS_MONK } from 'common/TALENTS';
import { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { HealEvent } from 'parser/core/Events';
import SpellIcon from 'interface/SpellIcon';
import Statistic from 'parser/ui/Statistic';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import TalentSpellText from 'parser/ui/TalentSpellText';
import { PerformanceMark } from 'interface/guide';
import { explanationAndDataSubsection } from 'interface/guide/components/ExplanationRow';
import { RoundedPanel } from 'interface/guide/components/GuideDivs';
import { BoxRowEntry, PerformanceBoxRow } from 'interface/guide/components/PerformanceBoxRow';
import SpellLink from 'interface/SpellLink';
import {
  evaluateQualitativePerformanceByThreshold,
  getAveragePerf,
  QualitativePerformanceThresholdRange,
} from 'parser/ui/QualitativePerformance';
import { GUIDE_CORE_EXPLANATION_PERCENT } from '../../Guide';

const targetPerfRange: QualitativePerformanceThresholdRange = {
  perfect: 1,
  good: 0.9,
  ok: 0.8,
  fail: 0.7,
};

// maybe be more strict in the future once better logs emerge
const overhealingPerfRange: QualitativePerformanceThresholdRange = {
  good: 0.6,
  ok: 0.7,
  fail: 1,
};

class AspectOfHarmony extends AspectOfHarmonyBaseAnalyzer {
  purifiedSpiritHealing = 0;
  hasPurifiedSpirit: boolean;

  constructor(options: Options) {
    super(options);
    this.hasPurifiedSpirit = this.selectedCombatant.hasTalent(TALENTS_MONK.PURIFIED_SPIRIT_TALENT);
    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.PURIFIED_SPIRIT_HEAL),
      this.onPurifiedSpiritHeal,
    );
  }

  private onPurifiedSpiritHeal(event: HealEvent) {
    this.purifiedSpiritHealing += event.amount + (event.absorbed || 0);
  }

  get hotHealing(): number {
    return super.healing;
  }

  override get healing(): number {
    return this.hotHealing + this.purifiedSpiritHealing;
  }

  private healingRow(spell: Spell, amount: number) {
    return (
      <div>
        <SpellIcon spell={spell} /> {formatNumber(this.owner.getPerSecond(amount))} HPS{' '}
        <small>
          {formatPercentage(this.owner.getPercentageOfTotalHealingDone(amount))}% of total
        </small>
      </div>
    );
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(1)}
        size="flexible"
        category={STATISTIC_CATEGORY.HERO_TALENTS}
      >
        <TalentSpellText talent={this.talent}>
          {this.healingRow(SPELLS.ASPECT_OF_HARMONY_HOT, this.hotHealing)}
          {this.hasPurifiedSpirit &&
            this.healingRow(SPELLS.PURIFIED_SPIRIT_HEAL, this.purifiedSpiritHealing)}
        </TalentSpellText>
      </Statistic>
    );
  }

  getEntryFromCast(info: CastInfo): BoxRowEntry {
    const pctRaid = info.numBuffs / this.combatants.playerCount;
    const targetPerf = evaluateQualitativePerformanceByThreshold({
      actual: pctRaid,
      isGreaterThanOrEqual: targetPerfRange,
    });
    const pctOverheal =
      info.overhealing > 0 ? info.overhealing / (info.totalHealing + info.overhealing) : 0;
    const overhealPerf = evaluateQualitativePerformanceByThreshold({
      actual: pctOverheal,
      isLessThanOrEqual: overhealingPerfRange,
    });
    const value = getAveragePerf([targetPerf, overhealPerf]);
    const tooltip = (
      <>
        <div>@ {this.owner.formatTimestamp(info.startTime)}</div>
        <div>
          # of HoTs: {info.numBuffs} <PerformanceMark perf={targetPerf} />
        </div>
        <div>
          Overhealing: {formatPercentage(pctOverheal)}% <PerformanceMark perf={overhealPerf} />
        </div>
      </>
    );
    return { value, tooltip };
  }

  get guideSubsection(): JSX.Element {
    const explanation = (
      <p>
        <b>
          <SpellLink spell={TALENTS_MONK.ASPECT_OF_HARMONY_TALENT} />
        </b>{' '}
        consumes stored vitality by healing allies after you use{' '}
        <SpellLink spell={TALENTS_MONK.THUNDER_FOCUS_TEA_TALENT} /> equal to 40% of the heal that
        consumed it. It is extremely important to try to apply the HoT to as many allies as possible
      </p>
    );
    const styleObj = {
      fontSize: 20,
    };
    const styleObjInner = {
      fontSize: 15,
    };
    const entries = this.castEntries.map((castInfo: CastInfo) => {
      return this.getEntryFromCast(castInfo);
    });
    const data = (
      <div>
        <RoundedPanel>
          <strong>
            <SpellLink spell={TALENTS_MONK.ASPECT_OF_HARMONY_TALENT} /> utilization
          </strong>
          <PerformanceBoxRow values={entries} />
          <div style={styleObj}>
            <b>{this.avgHots.toFixed(1)}</b> <small style={styleObjInner}>average HoTs</small>
          </div>
        </RoundedPanel>
      </div>
    );
    return explanationAndDataSubsection(explanation, data, GUIDE_CORE_EXPLANATION_PERCENT);
  }
}

export default AspectOfHarmony;
