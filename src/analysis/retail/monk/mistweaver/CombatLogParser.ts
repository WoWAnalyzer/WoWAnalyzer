import {
  MysticTouch,
  TouchOfDeath,
  SaveThemAll,
  CelestialHooks,
} from 'analysis/retail/monk/shared';
import CoreCombatLogParser from 'parser/core/CombatLogParser';
import ManaTracker from 'parser/core/healingEfficiency/ManaTracker';
import LowHealthHealing from 'parser/shared/modules/features/LowHealthHealing';
import ManaLevelChart from 'parser/shared/modules/resources/mana/ManaLevelChart';
import ManaUsageChart from 'parser/shared/modules/resources/mana/ManaUsageChart';
import CoreChanneling from 'parser/shared/normalizers/Channeling';

import GlobalCooldown from './modules/core/GlobalCooldown';
import HotTrackerMW from './modules/core/HotTrackerMW';
import HotAttributor from './modules/core/HotAttributor';
import Abilities from './modules/features/Abilities';
import AlwaysBeCasting from './modules/features/AlwaysBeCasting';
import Buffs from './modules/features/Buffs';
import CooldownThroughputTracker from './modules/features/CooldownThroughputTracker';
import EvmVivCastRatio from './modules/features/EvmVivCastRatio';
import MasteryStats from './modules/features/MasteryStats';
import MistweaverHealingEfficiencyDetails from './modules/features/MistweaverHealingEfficiencyDetails';
import HealingEfficiencyTracker from './modules/features/MistweaverHealingEfficiencyTracker';
import REMGraph from './modules/features/REMGraph';
import ManaTeaGraph from './modules/features/ManaTeaGraph';
import ManaGraph from './modules/features/ManaGraph';
import JadeBond from './modules/spells/JadeBond';
import RisingSunRevival from './modules/spells/UpliftedSpirits';
import AncientTeachings from './modules/spells/AncientTeachings';
import EnvelopingMists from './modules/spells/EnvelopingMists';
import InvokeYulon from './modules/spells/InvokeYulon';
import RenewingMist from './modules/spells/RenewingMist';
import Revival from './modules/spells/Revival';
import RisingSunKick from './modules/spells/RisingSunKick';
import SoothingMist from './modules/spells/SoothingMist';
import SpinningCraneKick from './modules/spells/SpinningCraneKick';
import ThunderFocusTea from './modules/spells/ThunderFocusTea';
import Vivify from './modules/spells/Vivify';
import AverageTimeBetweenRSKSs from './modules/spells/AverageTimeBetweenRSKs';
import InvokeChiJi from './modules/spells/InvokeChiJi';
import JadeSerpentStatue from './modules/spells/JadeSerpentStatue';
import ManaTea from './modules/spells/ManaTea';
import MistyPeaks from './modules/spells/MistyPeaks';
import ResplendentMist from './modules/spells/ResplendentMist';
import MistsOfLife from './modules/spells/MistsOfLife';
import RisingMist from './modules/spells/RisingMist';
import VivaciousVivification from './modules/spells/VivaciousVivify';
import YulonsWhisper from './modules/spells/YulonsWhisper';
import HotApplicationNormalizer from './normalizers/HotApplicationNormalizer';
import HotRemovalNormalizer from './normalizers/HotRemovalNormalizer';
import CastLinkNormalizer from './normalizers/CastLinkNormalizer';
import RapidDiffusion from './modules/spells/RapidDiffusion';
import DancingMists from './modules/spells/DancingMists';
import MistyPeaksHealingBreakdown from './modules/features/MistyPeaksHealingBreakdown';
import TalentHealingStatistic from './modules/features/TalentHealingStatistic';
import HeroTalentHealingStatistic from './modules/features/HeroTalentHealingStatistic';
import SheilunsGift from './modules/spells/SheilunsGift';
import MistWrap from './modules/spells/MistWrap';
import LegacyOfWisdom from './modules/spells/LegacyOfWisdom';
import VeilOfPride from './modules/spells/VeilOfPride';
import Guide from './Guide';
import SheilunsGiftCloudTracker from './modules/spells/SheilunsGiftCloudTracker';
import SheilunsGiftCloudGraph from './modules/spells/SheilunsGiftCloudGraph';
import HotCountGraph from './modules/features/HotCountGraph';
import AplCheck from './modules/core/apl/AplCheck';
import RisingMistBreakdown from './modules/features/RisingMistBreakdown';
import CalmingCoalescence from './modules/spells/CalmingCoalescence';
import LifeCocoon from './modules/spells/LifeCocoon';
import SecretInfusion from './modules/spells/SecretInfusion';
import MWSpellManaCost from './modules/core/SpellManaCost';
import ManaTeaSources from './modules/spells/ManaTeaSources';
import EnergizingBrew from './modules/spells/EnergizingBrew';
import TearOfMorning from './modules/spells/TearOfMorning';
import LotusInfusion from './modules/spells/LotusInfusion';
import CraneStyle from './modules/spells/CraneStyle';
import ZenPulse from './modules/spells/ZenPulse';
import PoolOfMists from './modules/spells/PoolOfMists';
import HeartOfTheJadeSerpent from './modules/spells/HeartOfTheJadeSerpent';
import RestoreBalance from '../shared/hero/ConduitOfTheCelestials/talents/RestoreBalance';
import ConduitOfTheCelestialsEventLinks from '../shared/hero/ConduitOfTheCelestials/normalizers/ConduitOfTheCelestialsEventLinks';
import CelestialConduitNormalizer from '../shared/hero/ConduitOfTheCelestials/normalizers/CelestialConduitNormalizer';
import CelestialConduit from './modules/spells/CelestialConduit';
import StrengthOfTheBlackOx from './modules/heroTalents/StrengthOfTheBlackOx';
import HarmonicGambit from '../shared/hero/MasterOfHarmony/talents/HarmonicGambit';
import AspectOfHarmony from './modules/heroTalents/AspectOfHarmony';
import MeditativeFocus from './modules/heroTalents/MeditativeFocus';
import YulonsKnowledge from './modules/heroTalents/YulonsKnowledge';
import StampedeOfTheAncients from './modules/heroTalents/StampedeOfTheAncients';
import UnityWithin from './modules/heroTalents/UnityWithin';
import TempleTraining from './modules/heroTalents/TempleTraining';
import EndlessDraught from './modules/heroTalents/EndlessDraught';
import XuensGuidance from './modules/heroTalents/XuensGuidance';
import TeachingsOfTheMonastery from './modules/spells/TeachingsOfTheMonastery';
import NiuzaosProtection from './modules/heroTalents/NiuzaosProtection';
import CourageOfTheWhiteTiger from './modules/heroTalents/CourageOfTheWhiteTiger';
import FlowingWisdom from './modules/heroTalents/FlowingWisdom';
import InnerCompass from '../shared/hero/ConduitOfTheCelestials/talents/InnerCompass';
import PathOfTheFallingStar from '../shared/hero/ConduitOfTheCelestials/talents/PathOfTheFallingStar';
import RushingWindKick from './modules/spells/RushingWindKick';
import JadeEmpowerment from './modules/spells/JadeEmpowerment';
import MistyCoalescence from './modules/spells/MistyCoalescence';
import S1TierSet from './modules/tier/S1TierSet';
import S2TierSet from './modules/tier/S2TierSet';
import AmplifiedRush from './modules/spells/AmplifiedRush';
import WayOfTheSerpent from './modules/spells/WayOfTheSerpent';
import MovementTracker from './modules/features/MovementDuringBuffTracker';
import CastingWhileMoving from './modules/features/CastingWhileMoving';
import WayOfTheCrane from './modules/spells/WayOfTheCrane';
import AncientTeachingsLinkNormalizer from './normalizers/AncientTeachingsLinkNormalizer';
import SoothingMistLinkNormalizer from './normalizers/SoothingMistLinkNormalizer';
import CelestialBuffNormalizer from './normalizers/CelestialBuffNormalizer';
import PeacefulMending from './modules/spells/PeacefulMending';
import Spiritfont from './modules/spells/Spiritfont';
import InvigoratingMists from './modules/spells/InvigoratingMists';
import EmperorsFavor from './modules/spells/EmperorsFavor';
import TranquilTea from './modules/spells/TranquilTea';
import MorningBreeze from './modules/spells/MorningBreeze';
import Mistline from './modules/spells/Mistline';
import VitalExpenditure from './modules/spells/VitalExpenditure';
import DanceOfChiJi from './modules/spells/DanceOfChiJi';
import FortifyingBrew from './modules/core/defensives/FortifyingBrew';
import JadeSanctuary from './modules/core/defensives/JadeSanctuary';
import ElusiveMists from './modules/core/defensives/ElusiveMists';

class CombatLogParser extends CoreCombatLogParser {
  static specModules = {
    // Normalizer
    castLinkNormalizer: CastLinkNormalizer,
    ancientTeachingsLinkNormalizer: AncientTeachingsLinkNormalizer,
    soothingMistLinkNormalizer: SoothingMistLinkNormalizer,
    celestialBuffNormalizer: CelestialBuffNormalizer,
    celestialConduitNormalizer: CelestialConduitNormalizer,
    conduitOfTheCelestialsEventLinks: ConduitOfTheCelestialsEventLinks,
    hotApplicationNormalizer: HotApplicationNormalizer,
    hotRemovalNormalizer: HotRemovalNormalizer,

    // Core
    mwSpellManaCost: MWSpellManaCost,
    lowHealthHealing: LowHealthHealing,
    channeling: CoreChanneling,
    globalCooldown: GlobalCooldown,
    hotTrackerMW: HotTrackerMW,
    hotAttributor: HotAttributor,
    mysticTouch: MysticTouch,
    celestialHooks: CelestialHooks,

    // Generic healer things
    manaLevelChart: ManaLevelChart,
    manaUsageChart: ManaUsageChart,

    // Features
    alwaysBeCasting: AlwaysBeCasting,
    abilities: Abilities,
    cooldownThroughputTracker: CooldownThroughputTracker,
    evmVivCastRatio: EvmVivCastRatio,
    masteryStats: MasteryStats,
    buffs: Buffs,
    mistyPeaksHealingBreakdown: MistyPeaksHealingBreakdown,
    averageTimeBetweenRSKSs: AverageTimeBetweenRSKSs,
    remGraph: REMGraph,
    manaTeaGraph: ManaTeaGraph,
    manaGraph: ManaGraph,
    hotCountGraph: HotCountGraph,
    talentHealingStatistic: TalentHealingStatistic,
    heroTalentHealingStatistic: HeroTalentHealingStatistic,
    risingMistBreakdown: RisingMistBreakdown,
    movementTracker: MovementTracker,
    castingWhileMoving: CastingWhileMoving,

    // Guide helpers
    sheilunsGiftCloudTracker: SheilunsGiftCloudTracker,
    sheilunsGiftCloudGraph: SheilunsGiftCloudGraph,

    // Base Spells
    spinningCraneKick: SpinningCraneKick,
    vivify: Vivify,

    // Shared Talents
    touchOfDeath: TouchOfDeath,
    risingSunKick: RisingSunKick,
    saveThemAll: SaveThemAll,
    vivaciousVivification: VivaciousVivification,

    // MW Talents
    amplifiedRush: AmplifiedRush,
    mistyCoalescence: MistyCoalescence,
    ancientTeachings: AncientTeachings,
    energizingBrew: EnergizingBrew,
    envelopingMists: EnvelopingMists,
    invokeChiJi: InvokeChiJi,
    invokeYulon: InvokeYulon,
    jadeSerpentStatue: JadeSerpentStatue,
    jadeBond: JadeBond,
    mistWrap: MistWrap,
    manaTea: ManaTea,
    manaTeaSources: ManaTeaSources,
    mistsOfLife: MistsOfLife,
    mistyPeaks: MistyPeaks,
    resplendentMist: ResplendentMist,
    renewingMist: RenewingMist,
    mistline: Mistline,
    revival: Revival,
    risingMist: RisingMist,
    risingSunRevival: RisingSunRevival,
    soothingMist: SoothingMist,
    vitalExpenditure: VitalExpenditure,
    thunderFocusTea: ThunderFocusTea,
    yulonsWhisper: YulonsWhisper,
    rapidDiffusion: RapidDiffusion,
    dancingMists: DancingMists,
    teachingsOfTheMonestary: TeachingsOfTheMonastery,
    sheilunsGift: SheilunsGift,
    veilOfPride: VeilOfPride,
    legacyOfWisdom: LegacyOfWisdom,
    calmingCoalescence: CalmingCoalescence,
    lifeCocoon: LifeCocoon,
    secretInfusion: SecretInfusion,
    tearOfMorning: TearOfMorning,
    lotusInfusion: LotusInfusion,
    craneStyle: CraneStyle,
    zenPulse: ZenPulse,
    poolOfMists: PoolOfMists,
    rushingWindKick: RushingWindKick,
    jadeEmpowerment: JadeEmpowerment,
    wayOfTheSerpent: WayOfTheSerpent,
    wayOfTheCrane: WayOfTheCrane,
    peacefulMending: PeacefulMending,
    spiritfont: Spiritfont,
    invigoratingMists: InvigoratingMists,
    emperorsFavor: EmperorsFavor,
    tranquilTea: TranquilTea,
    morningBreeze: MorningBreeze,
    danceOfChiJi: DanceOfChiJi,

    // Hero Talents
    // Conduit
    celestialConduit: CelestialConduit,
    heartOfTheJadeSerpent: HeartOfTheJadeSerpent,
    restoreBalance: RestoreBalance,
    apl: AplCheck,
    // Harmony
    harmonicGambit: HarmonicGambit,

    // Borrowed Power
    s1TierSet: S1TierSet,
    s2TierSet: S2TierSet,

    // Mana Tab
    manaTracker: ManaTracker,
    hpmDetails: MistweaverHealingEfficiencyDetails,
    hpmTracker: HealingEfficiencyTracker,

    // Hero Talents
    strengthOfTheBlackOx: StrengthOfTheBlackOx,
    aspectOfHarmony: AspectOfHarmony,
    meditativeFocus: MeditativeFocus,
    yulonsKnowledge: YulonsKnowledge,
    stampedeOfTheAncients: StampedeOfTheAncients,
    unityWithin: UnityWithin,
    templeTraining: TempleTraining,
    endlessDraught: EndlessDraught,
    xuensGuidance: XuensGuidance,
    niuzaosProtection: NiuzaosProtection,
    courageOfTheWhiteTiger: CourageOfTheWhiteTiger,
    flowingWisdom: FlowingWisdom,
    innerCompass: InnerCompass,
    pathOfTheFallingStar: PathOfTheFallingStar,

    // Defensives
    fortifyingBrew: FortifyingBrew,
    jadeSanctuary: JadeSanctuary,
    elusiveMists: ElusiveMists,
  };
  static guide = Guide;
}

export default CombatLogParser;
