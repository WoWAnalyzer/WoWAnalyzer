import { cloneElement } from 'react';
import { Trans } from '@lingui/react/macro';
import Analyzer from 'parser/core/Analyzer';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import StatisticsListBox, { STATISTIC_ORDER } from 'parser/ui/StatisticsListBox';
import { SaveThemAll } from 'analysis/retail/monk/shared';
import DancingMists from '../spells/DancingMists';
import MistyPeaks from '../spells/MistyPeaks';
import RapidDiffusion from '../spells/RapidDiffusion';
import RisingMist from '../spells/RisingMist';
import InvokeChiJi from '../spells/InvokeChiJi';
import InvokeYulon from '../spells/InvokeYulon';
import { TALENTS_MONK } from 'common/TALENTS';
import MistsOfLife from '../spells/MistsOfLife';
import MistWrap from '../spells/MistWrap';
import SheilunsGift from '../spells/SheilunsGift';
import VeilOfPride from '../spells/VeilOfPride';
import LegacyOfWisdom from '../spells/LegacyOfWisdom';
import AncientTeachings from '../spells/AncientTeachings';
import TearOfMorning from '../spells/TearOfMorning';
import LotusInfusion from '../spells/LotusInfusion';
import CraneStyle from '../spells/CraneStyle';
import ZenPulse from '../spells/ZenPulse';
import AverageTimeBetweenRSKs from '../spells/AverageTimeBetweenRSKs';
import WayOfTheSerpent from '../spells/WayOfTheSerpent';
import WayOfTheCrane from '../spells/WayOfTheCrane';
import PeacefulMending from '../spells/PeacefulMending';
import Spiritfont from '../spells/Spiritfont';
import InvigoratingMists from '../spells/InvigoratingMists';
import EmperorsFavor from '../spells/EmperorsFavor';
import TranquilTea from '../spells/TranquilTea';
import MorningBreeze from '../spells/MorningBreeze';
import Mistline from '../spells/Mistline';
import VitalExpenditure from '../spells/VitalExpenditure';
import DanceOfChiJi from '../spells/DanceOfChiJi';
import ResplendentMist from '../spells/ResplendentMist';

class TalentHealingStatistic extends Analyzer {
  static dependencies = {
    risingMist: RisingMist,
    mistyPeaks: MistyPeaks,
    invokeChiji: InvokeChiJi,
    invokeYulon: InvokeYulon,
    dancingMists: DancingMists,
    rapidDiffusion: RapidDiffusion,
    saveThemAll: SaveThemAll,
    resplendentMist: ResplendentMist,
    mistsOfLife: MistsOfLife,
    mistWrap: MistWrap,
    sheiluns: SheilunsGift,
    veilOfPride: VeilOfPride,
    legacyOfWisdom: LegacyOfWisdom,
    ancientTeachings: AncientTeachings,
    tearOfMorning: TearOfMorning,
    lotusInfusion: LotusInfusion,
    craneStyle: CraneStyle,
    zenPulse: ZenPulse,
    rushingWindKick: AverageTimeBetweenRSKs,
    wayOfTheSerpent: WayOfTheSerpent,
    wayOfTheCrane: WayOfTheCrane,
    peacefulMending: PeacefulMending,
    spiritfont: Spiritfont,
    invigoratingMists: InvigoratingMists,
    emperorsFavor: EmperorsFavor,
    tranquilTea: TranquilTea,
    morningBreeze: MorningBreeze,
    mistline: Mistline,
    vitalExpenditure: VitalExpenditure,
    danceOfChiJi: DanceOfChiJi,
  };

  protected risingMist!: RisingMist;
  protected mistyPeaks!: MistyPeaks;
  protected invokeChiji!: InvokeChiJi;
  protected invokeYulon!: InvokeYulon;
  protected dancingMists!: DancingMists;
  protected rapidDiffusion!: RapidDiffusion;
  protected saveThemAll!: SaveThemAll;
  protected resplendentMist!: ResplendentMist;
  protected mistsOfLife!: MistsOfLife;
  protected mistWrap!: MistWrap;
  protected sheiluns!: SheilunsGift;
  protected veilOfPride!: VeilOfPride;
  protected legacyOfWisdom!: LegacyOfWisdom;
  protected ancientTeachings!: AncientTeachings;

  protected tearOfMorning!: TearOfMorning;
  protected lotusInfusion!: LotusInfusion;
  protected craneStyle!: CraneStyle;
  protected zenPulse!: ZenPulse;
  protected rushingWindKick!: AverageTimeBetweenRSKs;
  protected wayOfTheSerpent!: WayOfTheSerpent;
  protected wayOfTheCrane!: WayOfTheCrane;
  protected peacefulMending!: PeacefulMending;
  protected spiritfont!: Spiritfont;
  protected invigoratingMists!: InvigoratingMists;
  protected emperorsFavor!: EmperorsFavor;
  protected tranquilTea!: TranquilTea;
  protected morningBreeze!: MorningBreeze;
  protected mistline!: Mistline;
  protected vitalExpenditure!: VitalExpenditure;
  protected danceOfChiJi!: DanceOfChiJi;

  buildTalentList() {
    const talentList = [];
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.INVOKE_CHI_JI_THE_RED_CRANE_TALENT)) {
      talentList.push(this.invokeChiji.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.INVOKE_YULON_THE_JADE_SERPENT_TALENT)) {
      talentList.push(this.invokeYulon.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.RISING_MIST_TALENT)) {
      talentList.push(this.risingMist.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.MISTY_PEAKS_TALENT)) {
      talentList.push(this.mistyPeaks.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.DANCING_MISTS_TALENT)) {
      talentList.push(this.dancingMists.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.RAPID_DIFFUSION_TALENT)) {
      talentList.push(this.rapidDiffusion.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.SAVE_THEM_ALL_TALENT)) {
      talentList.push(this.saveThemAll.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.RESPLENDENT_MIST_TALENT)) {
      talentList.push(this.resplendentMist.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.MISTS_OF_LIFE_TALENT)) {
      talentList.push(this.mistsOfLife.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.MIST_WRAP_TALENT)) {
      talentList.push(this.mistWrap.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.SHEILUNS_GIFT_TALENT)) {
      talentList.push(this.sheiluns.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.VEIL_OF_PRIDE_TALENT)) {
      talentList.push(this.veilOfPride.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.LEGACY_OF_WISDOM_TALENT)) {
      talentList.push(this.legacyOfWisdom.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.JADEFIRE_TEACHINGS_TALENT)) {
      talentList.push(this.ancientTeachings.talentHealingStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.TEAR_OF_MORNING_TALENT)) {
      talentList.push(this.tearOfMorning.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.LOTUS_INFUSION_TALENT)) {
      talentList.push(this.lotusInfusion.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.CRANE_STYLE_TALENT)) {
      talentList.push(this.craneStyle.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.ZEN_PULSE_TALENT)) {
      talentList.push(this.zenPulse.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.RUSHING_WIND_KICK_MISTWEAVER_TALENT)) {
      talentList.push(this.rushingWindKick.substatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.WAY_OF_THE_SERPENT_TALENT)) {
      talentList.push(this.wayOfTheSerpent.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.WAY_OF_THE_CRANE_TALENT)) {
      talentList.push(this.wayOfTheCrane.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.PEACEFUL_MENDING_TALENT)) {
      talentList.push(this.peacefulMending.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.SPIRITFONT_1_MISTWEAVER_TALENT)) {
      talentList.push(this.spiritfont.subStatistic());
    }
    if (
      this.selectedCombatant.hasTalent(TALENTS_MONK.INVIGORATING_MISTS_TALENT) &&
      this.selectedCombatant.hasTalent(TALENTS_MONK.SHEILUNS_GIFT_TALENT)
    ) {
      talentList.push(this.invigoratingMists.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.EMPERORS_FAVOR_TALENT)) {
      talentList.push(this.emperorsFavor.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.TRANQUIL_TEA_TALENT)) {
      talentList.push(this.tranquilTea.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.MORNING_BREEZE_TALENT)) {
      talentList.push(this.morningBreeze.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.MISTLINE_TALENT)) {
      talentList.push(this.mistline.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.VITAL_EXPENDITURE_TALENT)) {
      talentList.push(this.vitalExpenditure.subStatistic());
    }
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.DANCE_OF_CHI_JI_MISTWEAVER_TALENT)) {
      talentList.push(this.danceOfChiJi.subStatistic());
    }

    const sortedTalentList = talentList.sort(
      (a, b) => parseFloat(b.props.value) - parseFloat(a.props.value),
    );

    // Add key to each entry for rendering
    // oxlint-disable-next-line react/no-clone-element
    return sortedTalentList.map((talent, index) => cloneElement(talent, { key: index }));
  }

  statistic() {
    return (
      <StatisticsListBox
        title={<Trans id="monk.mistweaver.talentBox.title">Talent Summary</Trans>}
        tooltip={
          <Trans id="monk.mistweaver.talentBox.tooltip">
            <p>
              The purpose of this is to show the overall HPS impact of each talent. So not only what
              the talent itself did, but also feeding and synergy or interactions with other spells
              or talents. The percentage shown is what you'd lose without the talent, ignoring what
              you'd gain from the other options.
            </p>
            <p>
              Note: Due to the synergies that exist between certain talents there is some overlap in
              the HPS contribution shown. Detailed breakdowns of each talent's impact can be found
              in the Talents Section.
            </p>
          </Trans>
        }
        position={STATISTIC_ORDER.CORE(9)}
        category={STATISTIC_CATEGORY.GENERAL}
        bodyStyle={{}}
      >
        <div style={{ borderBottom: 0, marginBottom: 0, paddingBottom: 0 }} />
        {this.buildTalentList()}
      </StatisticsListBox>
    );
  }
}

export default TalentHealingStatistic;
