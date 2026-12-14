// Shared
import CoreCombatLogParser from 'parser/core/CombatLogParser';
import { AstralShift, SpiritWolf, StaticCharge } from 'analysis/retail/shaman/shared';
import EarthElemental from 'src/analysis/retail/shaman/shared/talents/EarthElemental';
import ManaSpring from 'analysis/retail/shaman/shared/talents/ManaSpring';
import ManaTracker from 'parser/core/healingEfficiency/ManaTracker';
import LowHealthHealing from 'parser/shared/modules/features/LowHealthHealing';
import ManaLevelChart from 'parser/shared/modules/resources/mana/ManaLevelChart';
import ManaUsageChart from 'parser/shared/modules/resources/mana/ManaUsageChart';
//Core
import StatTracker from './modules/core/StatTracker';
import SpellManaCost from 'src/analysis/retail/shaman/restoration/modules/core/SpellManaCost';
import Abilities from './modules/Abilities';
import HealingDone from './modules/core/HealingDone';
import HealingEfficiencyDetails from './modules/core/HealingEfficiencyDetails';
import HealingEfficiencyTracker from './modules/core/HealingEfficiencyTracker';
import HealingRainLocation from './modules/core/HealingRainLocation';
import RestorationAbilityTracker from './modules/core/RestorationAbilityTracker';
import AlwaysBeCasting from './modules/features/AlwaysBeCasting';
import MasteryEffectiveness from './modules/features/MasteryEffectiveness';
import CooldownThroughputTracker from './modules/features/CooldownThroughputTracker';
import Haste from './modules/core/Haste';
// Talents
import ChainHeal from './modules/spells/ChainHeal';
import EarthShield from './modules/spells/EarthShield'; // technically shared
import HealingRain from './modules/spells/HealingRain';
import LavaSurge from './modules/spells/LavaSurge';
import EarthlivingWeapon from './modules/talents/EarthlivingWeapon';
import HealingStreamTotem from './modules/spells/HealingStreamTotem';
import UndercurrentGraph from './modules/features/UndercurrentGraph';
import CoalescingWaterGraph from './modules/features/CoalescingWaterGraph';
import Resurgence from './modules/spells/Resurgence';
import SpiritLinkDamageReduction from './modules/spells/SpiritLinkDamageReduction';
import WaterShield from './modules/spells/WaterShield';
import AncestralVigor from './modules/talents/AncestralVigor';
import Ascendance from './modules/talents/Ascendance';
import Deluge from './modules/talents/Deluge';
import Downpour from './modules/talents/Downpour';
import NaturesGuardian from './modules/talents/NaturesGuardian';
import Torrent from './modules/talents/Torrent';
import UnleashLife from './modules/talents/UnleashLife';
import EarthenAccord from './modules/talents/EarthenAccord';
import Undercurrent from './modules/talents/Undercurrent';
import NaturesSwiftness from './modules/talents/NaturesSwiftness';
import WhiteWater from './modules/talents/WhiteWater';
import TidalWaves from './modules/features/TidalWaves';
import TherazanesResilience from './modules/talents/TherazanesResilience';
import ReactiveWarding from './modules/talents/ReactiveWarding';
import Tidewaters from './modules/talents/Tidewaters';
// Hero talents
import SurgingTotem from './modules/talents/totemic/SurgingTotem';
import LivelyTotems from './modules/talents/totemic/LivelyTotems';
import TotemicRebound from './modules/talents/totemic/TotemicRebound';
import AmplificationCore from './modules/talents/totemic/AmplificationCore';
import Oversurge from './modules/talents/totemic/Oversurge';
import Splitstream from './modules/talents/totemic/Splitstream';
import ImbuementMastery from './modules/talents/totemic/ImbuementMastery';
import Earthsurge from './modules/talents/totemic/Earthsurge';
import PulseCapacitor from './modules/talents/totemic/PulseCapacitor';
import SupportiveImbuements from './modules/talents/totemic/SupportiveImbuements';
import MysticKnowledge from './modules/talents/farseer/MysticKnowledge';
import OfferingFromBeyond from './modules/talents/farseer/OfferingFromBeyond';
import EarthenCommunion from './modules/talents/farseer/EarthenCommunion';
// Spells
// Tiers
import S2TierSet from './modules/midnight/S2TierSet';
// Normalizers
import EarthShieldNormalizer from './normalizers/EarthShieldNormalizer';
import WaterShieldNormalizer from './normalizers/WaterShieldNormalizer';
import RiptideNormalizer from './normalizers/RiptideNormalizer';
import CastLinkNormalizer from './normalizers/EventLinkNormalizer';
import UnleashLifeNormalizer from './normalizers/UnleashLifeNormalizer';
import ChainHealNormalizer from './normalizers/ChainHealNormalizer';
import LivelyTotemsNormalizer from './normalizers/LivelyTotemsNormalizer';
import RestoChanneling from './normalizers/RestoChanneling';
import GlobalCooldown from './modules/core/GlobalCooldown';
import RiptideTracker from './modules/core/RiptideTracker';
import RiptideAttributor from './modules/core/RiptideAttributor';
import EarthlivingTracker from './modules/core/EarthlivingTracker';
import EarthlivingAttributor from './modules/core/EarthlivingAttributor';
import PrimalTideCore from './modules/talents/PrimalTideCore';
import WavespeakersBlessing from './modules/talents/WavespeakersBlessing';
import AncestralReach from './modules/talents/AncestralReach';
import FlowOfTheTides from './modules/talents/FlowOfTheTides';
import EarthShieldBreakdown from './modules/features/EarthShieldBreakdown';
import EarthenHarmony from '../shared/talents/EarthenHarmony'; // technically shared
import ElementalOrbit from '../shared/talents/ElementalOrbit'; // technically shared
import Guide from './Guide';
import Riptide from './modules/talents/Riptide';
import SurgingTotemPrePullNormalizer from 'analysis/retail/shaman/restoration/normalizers/SurgingTotemPrePullNormalizer';

class CombatLogParser extends CoreCombatLogParser {
  static specModules = {
    lowHealthHealing: LowHealthHealing,
    healingDone: HealingDone,
    abilities: Abilities,
    healingRainLocation: HealingRainLocation,
    restorationAbilityTracker: RestorationAbilityTracker,
    manaTracker: ManaTracker,
    hpmDetails: HealingEfficiencyDetails,
    hpmTracker: HealingEfficiencyTracker,

    // Generic healer things
    manaLevelChart: ManaLevelChart,
    manaUsageChart: ManaUsageChart,

    //Core
    statTracker: StatTracker,
    spellManaCost: SpellManaCost,
    haste: Haste,

    // Features
    alwaysBeCasting: AlwaysBeCasting,
    masteryEffectiveness: MasteryEffectiveness,
    cooldownThroughputTracker: CooldownThroughputTracker,
    earthShieldBreakdown: EarthShieldBreakdown,
    undercurrentGraph: UndercurrentGraph,
    coalescingWaterGraph: CoalescingWaterGraph,

    // Talents
    torrent: Torrent,
    unleashLife: UnleashLife,
    earthenAccord: EarthenAccord,
    deluge: Deluge,
    ancestralVigor: AncestralVigor,
    downpour: Downpour,
    ascendance: Ascendance,
    naturesGuardian: NaturesGuardian,
    undercurrent: Undercurrent,
    primalTideCore: PrimalTideCore,
    wavespeakersBlessing: WavespeakersBlessing,
    ancestralReach: AncestralReach,
    flowOfTheTides: FlowOfTheTides,
    earthenHarmony: EarthenHarmony,
    naturesSwiftness: NaturesSwiftness,
    whiteWater: WhiteWater,
    earthLivingWeapon: EarthlivingWeapon,
    tidalWaves: TidalWaves,
    therazanesResilience: TherazanesResilience,
    reactiveWarding: ReactiveWarding,
    tidewaters: Tidewaters,

    // Hero talents
    surgingTotem: SurgingTotem,
    livelyTotems: LivelyTotems,
    totemicRebound: TotemicRebound,
    amplificationCore: AmplificationCore,
    oversurge: Oversurge,
    splitstream: Splitstream,
    imbuementMastery: ImbuementMastery,
    earthsurge: Earthsurge,
    pulseCapacitor: PulseCapacitor,
    supportiveImbuements: SupportiveImbuements,
    offeringFromBeyond: OfferingFromBeyond,
    mysticKnowledge: MysticKnowledge,
    earthenCommunion: EarthenCommunion,

    // Spells
    riptide: Riptide,
    chainHeal: ChainHeal,
    healingRain: HealingRain,
    lavaSurge: LavaSurge,
    resurgence: Resurgence,
    healingStreamTotem: HealingStreamTotem,

    waterShield: WaterShield,
    spiritLinkDamageReduction: SpiritLinkDamageReduction,

    // Shared
    spiritWolf: SpiritWolf,
    staticCharge: StaticCharge,
    astralShift: AstralShift,
    earthShield: EarthShield,
    elementalOrbit: ElementalOrbit,
    earthElemental: EarthElemental,
    manaSpring: ManaSpring,

    // Normalizers
    earthShieldNormalizer: EarthShieldNormalizer,
    waterShieldNormalizer: WaterShieldNormalizer,
    surgingTotemPrePullNormalizer: SurgingTotemPrePullNormalizer,
    riptideNormalizer: RiptideNormalizer,
    castLinkNormalizer: CastLinkNormalizer,
    unleashLifeNormalizer: UnleashLifeNormalizer,
    chainHealNormalizer: ChainHealNormalizer,
    livelyTotemsNormalizer: LivelyTotemsNormalizer,
    channeling: RestoChanneling,
    globalCooldown: GlobalCooldown,
    riptideTracker: RiptideTracker,
    riptideAttributor: RiptideAttributor,
    earthlivingTracker: EarthlivingTracker,
    earthlivingAttributor: EarthlivingAttributor,

    // Tiers
    s2TierSet: S2TierSet,

    // Items
  };
  static guide = Guide;
}

export default CombatLogParser;
