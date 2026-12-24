import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, {
  DamageEvent,
  ApplyBuffEvent,
  CastEvent,
  RefreshBuffEvent,
  RemoveBuffEvent,
} from 'parser/core/Events';
import SPELLS from 'common/SPELLS/rogue';
import TALENTS from 'common/TALENTS/rogue';
import AbilityTracker from 'parser/shared/modules/AbilityTracker';
import AlwaysBeCasting from 'analysis/retail/rogue/subtlety/modules/features/AlwaysBeCasting';
import { ThresholdStyle } from 'parser/core/ParseResults';
import EnergyTracker from 'analysis/retail/rogue/shared/EnergyTracker';
import ComboPointTracker from 'analysis/retail/rogue/shared/ComboPointTracker';
import SpellUsable from 'parser/shared/modules/SpellUsable';
import { getHeroTree, hasAncientArts3, HeroTree } from '../../constants';

/**
 * Secret Technique coming off cooldown a moment into the window is still expected to be used, so
 * a cooldown shorter than this counts as available on entry.
 */
export const SECRET_TECHNIQUE_GRACE_MS = 2000;

/**
 * Shadow Dance and Secret Technique are usually sent by the same macro, so their events can land
 * in either order within a few milliseconds. A Secret Technique cast this close to the window
 * opening belongs to it, even though SpellUsable has already started its cooldown by then.
 */
export const SECRET_TECHNIQUE_PAIRING_BUFFER_MS = 250;

/**
 * Ancient Arts has to be set up by an earlier cast, so an Eviscerate with less than a GCD left in
 * the window could not have been paired with it. Graded on time remaining rather than on being the
 * last cast, so a lone Eviscerate early in a window is still judged.
 */
export const ANCIENT_ARTS_PAIRING_WINDOW_MS = 1000;

/** The finishers that can be spent inside a Shadow Dance window. */
export const FINISHER_SPELL_IDS: number[] = [
  SPELLS.EVISCERATE.id,
  SPELLS.BLACK_POWDER.id,
  SPELLS.SECRET_TECHNIQUE.id,
  SPELLS.COUP_DE_GRACE_CAST.id,
];

/** The damage that counts towards a Shadow Dance window's total. */
const DANCE_DAMAGE_SPELL_IDS: number[] = [
  // Builders
  SPELLS.SHADOWSTRIKE.id,
  SPELLS.SHURIKEN_STORM.id,
  // Big Finishers
  SPELLS.SECRET_TECHNIQUE.id,
  SPELLS.SECRET_TECHNIQUE_DAMAGE.id,
  SPELLS.COUP_DE_GRACE_DAMAGE.id,
  // Black Powder
  SPELLS.BLACK_POWDER.id,
  SPELLS.BLACK_POWDER_SHADOW.id,
  SPELLS.BLACK_POWDER_ANCIENT_ARTS_DAMAGE.id,
  // Eviscerate
  SPELLS.EVISCERATE.id,
  SPELLS.EVISCERATE_SHADOWED_FINISHERS_DAMAGE.id,
  SPELLS.EVISCERATE_ANCIENT_ARTS_DAMAGE.id,
  SPELLS.EVISCERATE_COUP_DE_GRACE_DAMAGE.id,
  SPELLS.EVISCERATE_COUP_DE_GRACE_2_DAMAGE.id,
  SPELLS.EVISCERATE_COUP_DE_GRACE_3_DAMAGE.id,
  SPELLS.EVISCERATE_COUP_DE_GRACE_4_DAMAGE.id,
  SPELLS.EVISCERATE_COUP_DE_GRACE_5_DAMAGE.id,
  SPELLS.EVISCERATE_COUP_DE_GRACE_6_DAMAGE.id,
  1, // Melee damage
  // Passives
  SPELLS.LASHE_MACABRE_DAMAGE.id,
  SPELLS.SHADOW_BLADES_DAMAGE.id,
  SPELLS.UNSEEN_BLADE_DAMAGE.id,
  SPELLS.NIMBLE_FURY_DAMAGE.id,
];

export default class ShadowDance extends Analyzer.withDependencies({
  abilityTracker: AbilityTracker,
  alwaysBeCasting: AlwaysBeCasting,
  energyTracker: EnergyTracker,
  comboPointTracker: ComboPointTracker,
  spellUsable: SpellUsable,
}) {
  protected abilityTracker!: AbilityTracker;
  protected alwaysBeCasting!: AlwaysBeCasting;
  protected energyTracker!: EnergyTracker;
  protected comboPointTracker!: ComboPointTracker;
  protected spellUsable!: SpellUsable;

  // Conditional talent checks
  hasShadowBlades: boolean = this.selectedCombatant.hasTalent(TALENTS.SHADOW_BLADES_TALENT);
  heroTree: HeroTree = getHeroTree(this.selectedCombatant);
  ancientArts3Talented: boolean = hasAncientArts3(this.selectedCombatant);

  danceData: ShadowDanceData[] = [];

  /** The window currently running, or null between Dances. */
  private openDance: ShadowDanceData | null = null;

  /** When the player first dealt damage this fight; Dances that end before it are pre-pull. */
  private firstDamageTimestamp: number | null = null;

  /** How many Shadow Dances have been cast so far inside the current Shadow Blades window. */
  private dancesInCurrentShadowBlades = 0;

  /** Last Secret Technique cast, kept so one fired just before the window still counts as part of it. */
  private lastSecretTechnique: DanceCast | null = null;

  constructor(options: Options) {
    super(options);
    this.addEventListener(
      Events.applybuff.by(SELECTED_PLAYER).spell(SPELLS.SHADOW_DANCE_BUFF),
      this.onDanceStart,
    );
    // Pressing Dance again a moment before the previous one runs out refreshes the buff instead of
    // applying it, but it is still a new Dance.
    this.addEventListener(
      Events.refreshbuff.by(SELECTED_PLAYER).spell(SPELLS.SHADOW_DANCE_BUFF),
      this.onDanceStart,
    );
    this.addEventListener(
      Events.removebuff.by(SELECTED_PLAYER).spell(SPELLS.SHADOW_DANCE_BUFF),
      this.onDanceEnd,
    );
    this.addEventListener(Events.damage.by(SELECTED_PLAYER), this.onDamage);
    this.addEventListener(
      Events.applybuff.by(SELECTED_PLAYER).spell(TALENTS.SHADOW_BLADES_TALENT),
      this.onShadowBladesApplied,
    );
    this.addEventListener(Events.cast.by(SELECTED_PLAYER), this.onCast);
    this.addEventListener(Events.fightend, this.onFightEnd);
  }

  /**
   * The standard opener is Shadow Dance -> Shadow Blades: both are off-GCD and instant, so the
   * first dance of the pair is already running by the time Shadow Blades lands. A window that is
   * still open at that point therefore counts as the first dance of this Shadow Blades, otherwise
   * the dance that follows would be numbered first and the second-dance exemption would land on
   * the wrong window.
   */
  private onShadowBladesApplied(event: ApplyBuffEvent) {
    const openDance = this.currentDance(event.timestamp);

    this.dancesInCurrentShadowBlades = openDance ? 1 : 0;

    if (openDance) {
      openDance.danceIndexInShadowBlades = this.dancesInCurrentShadowBlades;
      // The window was opened a moment before Shadow Blades, so treating it as though Shadow
      // Blades was not up would misreport the pair as a cooldown misalignment.
      openDance.shadowBladesActive = true;
    }
  }

  private onDanceStart(event: ApplyBuffEvent | RefreshBuffEvent) {
    // On a refresh the previous Dance was still up, so it ends where this one starts.
    this.closeOpenDance(event.timestamp);
    const shadowBladesActive =
      this.hasShadowBlades &&
      this.selectedCombatant.hasBuff(TALENTS.SHADOW_BLADES_TALENT.id, event.timestamp);

    if (shadowBladesActive) {
      this.dancesInCurrentShadowBlades += 1;
    }

    // Trickster: a Secret Technique logged before Shadow Dance does not count as inside it, even
    // in the same millisecond (checked against logs), so only Deathstalker pairs one cast early.
    const pairedSecretTechnique =
      this.heroTree === HeroTree.Trickster ? null : this.getPairedSecretTechnique(event.timestamp);
    // Consumed: it belongs to this window and must not be attributed to the next one too.
    this.lastSecretTechnique = null;

    const dance: ShadowDanceData = {
      applied: event.timestamp,
      // Set for real when the window closes.
      removed: this.owner.fight.end_time,
      damage: [],
      totalDamage: 0,
      duration: 0,
      isDowntime: false,
      energyAtCast: this.energyTracker.current,
      comboPointsAtCast: this.comboPointTracker.current,
      secretTechniqueAvailable:
        !this.spellUsable.isOnCooldown(SPELLS.SECRET_TECHNIQUE.id) ||
        pairedSecretTechnique !== null,
      secretTechniqueCooldownRemaining: this.spellUsable.cooldownRemaining(
        SPELLS.SECRET_TECHNIQUE.id,
        event.timestamp,
      ),
      shadowBladesActive,
      danceIndexInShadowBlades: shadowBladesActive ? this.dancesInCurrentShadowBlades : 0,
      // Seeded with the paired cast so finisher ordering sees it in the right position.
      casts: pairedSecretTechnique ? [pairedSecretTechnique] : [],
    };

    this.danceData.push(dance);
    this.openDance = dance;
  }

  private onDanceEnd(event: RemoveBuffEvent) {
    this.closeOpenDance(event.timestamp);
  }

  private closeOpenDance(timestamp: number) {
    if (!this.openDance) {
      return;
    }
    this.openDance.removed = timestamp;
    this.openDance.duration = timestamp - this.openDance.applied;
    this.openDance = null;
  }

  private onDamage(event: DamageEvent) {
    if (event.targetIsFriendly) {
      return;
    }
    if (this.firstDamageTimestamp === null) {
      this.firstDamageTimestamp = event.timestamp;
    }

    const dance = this.currentDance(event.timestamp);
    if (!dance || !DANCE_DAMAGE_SPELL_IDS.includes(event.ability.guid)) {
      return;
    }
    dance.damage.push(event);
    dance.totalDamage += event.amount + (event.absorb || 0);
  }

  /**
   * A Secret Technique cast in the instant before this window opened, if any. Events from the same
   * macro can arrive in either order, so one that landed just before still belongs to the window.
   */
  private getPairedSecretTechnique(danceTimestamp: number): DanceCast | null {
    if (
      !this.lastSecretTechnique ||
      danceTimestamp - this.lastSecretTechnique.timestamp > SECRET_TECHNIQUE_PAIRING_BUFFER_MS ||
      this.lastSecretTechnique.timestamp > danceTimestamp
    ) {
      return null;
    }

    return this.lastSecretTechnique;
  }

  /**
   * Records every cast that lands inside the current Shadow Dance window, along with the two buffs
   * we care about at that exact moment. Buff state has to be sampled here — checking it later
   * would only ever see the end of the fight.
   */
  private onCast(event: CastEvent) {
    const cast: DanceCast = {
      timestamp: event.timestamp,
      spellId: event.ability.guid,
      hasDarkestNight: this.selectedCombatant.hasBuff(
        SPELLS.DARKEST_NIGHT_BUFF.id,
        event.timestamp,
      ),
      hasAncientArts:
        this.ancientArts3Talented &&
        this.selectedCombatant.hasBuff(SPELLS.ANCIENT_ARTS_BUFF.id, event.timestamp),
    };

    const dance = this.currentDance(event.timestamp);

    if (cast.spellId === SPELLS.SECRET_TECHNIQUE.id) {
      // Only worth remembering when no window is open - otherwise it already belongs to that one,
      // and holding on to it could attribute the same cast to a second window as well.
      this.lastSecretTechnique = dance ? null : cast;
    }

    if (!dance) {
      return;
    }

    dance.casts.push(cast);
  }

  private currentDance(timestamp: number): ShadowDanceData | undefined {
    const dance = this.openDance;
    if (!dance || timestamp < dance.applied) {
      return undefined;
    }
    return dance;
  }

  /**
   * Eviscerates cast under Darkest Night that were missing Ancient Arts.
   *
   * Casts in the last {@link ANCIENT_ARTS_PAIRING_WINDOW_MS} of the window are exempt: there was
   * no time left to line the two buffs up, so dropping Ancient Arts there is expected rather than
   * a mistake.
   */
  getMissedAncientArtsEviscerates(dance: ShadowDanceData): DanceCast[] {
    return dance.casts.filter(
      (cast) =>
        cast.spellId === SPELLS.EVISCERATE.id &&
        cast.hasDarkestNight &&
        !cast.hasAncientArts &&
        dance.removed - cast.timestamp > ANCIENT_ARTS_PAIRING_WINDOW_MS,
    );
  }

  /**
   * Position of Secret Technique among the finishers spent in this window, 1-based, or `null` if
   * it was never cast. Only Eviscerate, Black Powder and Secret Technique count as finishers, so
   * builders in between do not push the position out.
   */
  getSecretTechniqueFinisherPosition(dance: ShadowDanceData): number | null {
    const finishers = dance.casts.filter((cast) => FINISHER_SPELL_IDS.includes(cast.spellId));
    const index = finishers.findIndex((cast) => cast.spellId === SPELLS.SECRET_TECHNIQUE.id);

    return index === -1 ? null : index + 1;
  }

  /**
   * Whether Secret Technique could be spent in this window: it was off cooldown when the window
   * opened, or close enough to coming off that it still lands early in the window.
   */
  isSecretTechniqueUsable(dance: ShadowDanceData): boolean {
    return (
      dance.secretTechniqueAvailable ||
      dance.secretTechniqueCooldownRemaining <= SECRET_TECHNIQUE_GRACE_MS
    );
  }

  onFightEnd() {
    // A Dance still up when the fight ends (or one whose removal is missing from the log).
    this.closeOpenDance(this.owner.fight.end_time);

    // Pre-pull Dances, cast before the player had hit anything, are not graded or listed.
    const firstDamage = this.firstDamageTimestamp;
    this.danceData = this.danceData.filter(
      (dance) => firstDamage !== null && dance.removed > firstDamage,
    );

    // No finishers means no supercharged combo points were spent, like a travel Dance between
    // packs. These are listed but not graded.
    this.danceData.forEach((dance) => {
      dance.isDowntime = !dance.casts.some((cast) => FINISHER_SPELL_IDS.includes(cast.spellId));
    });

    this.analyzeDance();
  }

  /** Dances that are graded: everything except downtime Dances. */
  get gradedDances(): ShadowDanceData[] {
    return this.danceData.filter((dance) => !dance.isDowntime);
  }

  /** Downtime Dances: no finishers were cast in them, so they are listed but not graded. */
  get downtimeDances(): ShadowDanceData[] {
    return this.danceData.filter((dance) => dance.isDowntime);
  }

  analyzeDance = () => {
    this.danceData.forEach((d) => {
      const activeTime = this.alwaysBeCasting.getActiveTimeMillisecondsInWindow(
        d.applied,
        d.removed || this.owner.fight.end_time,
      );
      const activeTimePercent = activeTime / ((d.removed || this.owner.fight.end_time) - d.applied);
      d.activeTime = activeTimePercent;
    });
  };

  get averageDamage() {
    const graded = this.gradedDances;
    return graded.reduce((total, dance) => total + dance.totalDamage, 0) / graded.length;
  }

  get averageActiveTime() {
    const graded = this.gradedDances;
    const active = graded.reduce((active, dance) => active + (dance.activeTime || 0), 0);
    return active / graded.length;
  }

  get danceTotalDamage() {
    return this.danceData.reduce((total, dance) => total + dance.totalDamage, 0);
  }

  get shadowDanceActiveTimeThresholds() {
    return {
      actual: this.averageActiveTime,
      isLessThan: {
        minor: 0.95,
        average: 0.9,
        major: 0.8,
      },
      style: ThresholdStyle.PERCENTAGE,
    };
  }
}

export interface DanceCast {
  timestamp: number;
  spellId: number;
  hasDarkestNight: boolean;
  hasAncientArts: boolean;
}

export interface ShadowDanceData {
  applied: number;
  removed: number;
  activeTime?: number;
  damage: DamageEvent[];
  totalDamage: number;
  duration: number;
  /** No finishers were cast in it (for example a travel Dance between packs); not graded. */
  isDowntime: boolean;
  numberAbilitiesUsed?: number;
  energyAtCast: number;
  comboPointsAtCast: number;
  secretTechniqueAvailable: boolean;
  /** Milliseconds left on Secret Technique's cooldown when the window opened; 0 when ready. */
  secretTechniqueCooldownRemaining: number;
  shadowBladesActive: boolean;
  /** 1-based position of this dance within the current Shadow Blades window; 0 when none active. */
  danceIndexInShadowBlades: number;
  casts: DanceCast[];
}
