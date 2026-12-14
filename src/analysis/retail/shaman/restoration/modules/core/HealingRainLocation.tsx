import SPELLS from 'common/SPELLS';
import TALENTS from 'common/TALENTS/shaman';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { CastEvent, DamageEvent, HealEvent } from 'parser/core/Events';
import Combatants from 'parser/shared/modules/Combatants';
import { TIERS } from 'game/TIERS';
import {
  CAST_BUFFER_MS,
  DOWNPOUR_TARGETS,
  HEALING_RAIN_TARGETS,
  HEALING_RAIN_BASE_RADIUS,
  HEALING_RAIN_TICK_INTERVAL,
  OVERFLOWING_SHORES_RADIUS_INCREASE,
  SPELL_DURATIONS,
  TIER_HEALING_RAIN_DURATION,
} from '../../constants';
import Haste from './Haste';

/**
 * There is a hardcast Healing Rain (Farseer) and Surging Totem (Totemic)
 * Midnight Seasons 2 tier-set 2p has a chance to spawn a shorter HR on the initial target location of CH and HW.
 *
 * This spawned HR has no cast or summon event that is unique to the 2p. There is no better way to get a unique location.
 * Those share the heal spell id. So rains are told apart by where and when their intial heal tick land.
 *
 * A tick continues an existing rain if it lands near that rain's center, the rain hasn't expired, and the tick fits
 * the rain's rhythm (every 2 sec, reduced by haste). Otherwise it starts a new rain.
 *
 * A rain's first heals land within 250 ms of it being cast, or of Surging Totem being placed or moved. Every new rain
 * in that window is a candidate for the cast, the one that keeps ticking longer than a tier set rain can is the
 * cast's rain, if none does, the one with the most heals. Any other rain comes from the tier set and lasts at most
 * 8 sec. Without the tier set every rain is your own.
 *
 * Healing Rain is hasted, so it ends with a partial tick shortly after its last full tick. That tick belongs to the
 * ending rain and doesn't start a new one.
 *
 * Every new rain (cast or tier set, not a moved totem) triggers Tidewaters and Overflowing Shores once, in the same
 * moment as its first tick. A proc without a cast of yours is a new tier set rain. Overflowing Shores heals allies in
 * the rain, so it also tells where the rain is. With either talent a rain without a cast or a proc isn't created.
 * Its ticks are a piece of a rain that is already there, e.g. after a haste change.
 *
 * Two rains that appear in the same moment at the same spot (e.g. a queued Chain Heal procs a tier set rain right as
 * you cast) tick in step and look like one rain. Healing Rain heals each ally once per tick and at most
 * HEALING_RAIN_TARGETS of them, so a tick with an ally twice or more allies than that is two rains.
 *
 * Player positions locate the rains. Pets move too fast (or blink) for their positions to be reliable, so pet heals are
 * attached to ticks but never move a rain.
 *
 * Which rain a heal belongs to is only final once all heals have been seen, so ask at the end of the fight.
 * Units for x y coordinates are in 100th yds (x = 1 => .01 yard)
 */

export type HealingRainKind = 'cast' | 'totem' | 'tier';

export interface Point {
  x: number;
  y: number;
}

// Set to true to print every rain found, and every Totem/Rain cast, to the console at the end of the fight
const debug = false;
export interface HealingRainTick {
  timestamp: number;
  /** heals on players, these locate the rain */
  events: HealEvent[];
  petEvents: HealEvent[];
  center: Point;
}

export interface HealingRainInstance {
  kind: HealingRainKind;
  center: Point;
  ticks: HealingRainTick[];
  firstTick: number;
  lastTick: number;
  /** ticks after this can't belong to this rain anymore */
  expiresAt: number;
  /** time between ticks, predicted from haste and corrected by the ticks seen */
  tickInterval: number;
  /** the interval predicted when the rain started */
  predictedTickInterval: number;
  /** Removes a rain when no heal events happen after */
  endedAt: number | null;
  /** matched to a Healing Rain or Surging Totem cast */
  claimedByCast: boolean;
  /** when the rain runs out (best guess for tier set rains), its partial tick lands around then */
  expectedEnd: number;
}

interface PendingTick extends HealingRainTick {
  /** predicted from haste when the tick started */
  tickInterval: number;
}

interface PendingCast {
  timestamp: number;
  kind: HealingRainKind;
  expiresAt: number;
  expectedEnd: number;
  /** new rains since the cast, one of them is the cast's rain */
  candidates: HealingRainInstance[];
}

// 50 was too low, 100 was too high
// had no issues with 85ms
const TICK_BUFFER_MS = 85;
// how far off the rain's rhythm a tick may land, as a fraction of the tick interval
const PHASE_TOLERANCE = 0.25;
// once a rain's interval is known from a few ticks, a tick must land closer to its rhythm
const ESTABLISHED_TICKS = 3;
const ESTABLISHED_PHASE_TOLERANCE = 0.12;
// All rains tick at your haste. New rains are predicted from the interval measured on established rains, the Haste
// module is only used when there was no recent measurement.
const MEASURED_INTERVAL_SMOOTHING = 0.3;
const MEASURED_INTERVAL_MAX_AGE_MS = 10000;
// a rain may skip at most this many ticks (nobody in it) and still continue
const MAX_MISSED_TICKS = 1;
// heals at a rain's location this soon after its last tick belong to that tick
const LATE_HEAL_MS = 150;
// how much a new tick moves the rain's interval, low so one misplaced tick can't throw it off
const TICK_INTERVAL_SMOOTHING = 0.5;
// how far the interval may drift from the haste prediction (haste buffs during the rain)
const TICK_INTERVAL_DRIFT = 0.25;
/**
 * How far (in radii) a tick's center may be from a rain's center to continue it.
 * Both centers are averages of the players that got healed. One player can be anywhere inside the rain, the more
 * players the closer the average is to the real center. A loose value merges tier rains that partly overlap the
 * cast one, so the tolerance shrinks as more players are seen.
 */
function rainCenterTolerance(tickHeals: number, rainHeals: number) {
  return Math.max(0.75, 1.5 * Math.sqrt(1 / tickHeals + 1 / rainHeals));
}

function playerHealsOf(rain: HealingRainInstance) {
  return rain.ticks.reduce((total, tick) => total + tick.events.length, 0);
}

// a rain's first heals land this soon after it is cast, or Surging Totem is placed or moved
const CAST_CLAIM_WINDOW_MS = 250; //< I tried shorter but if two rains spawn and the palyer runs OS+TW, we get over 40 events from that alone
const SAME_PLACEMENT_MS = 1000;
const PARTIAL_TICK_SLACK_MS = 500;
// the first heal event of a rain can be logged slightly before its cast event if it hits the casting player
const CAST_LOOKBACK_MS = 100;
const DURATION_BUFFER_MS = 1000;
// Totemic Projection's cooldown, a Surging Totem can only have moved if it was used this recently
const TOTEMIC_PROJECTION_COOLDOWN_MS = 10000;
// 5% margin of error on top of the in-game radius
const RADIUS_MARGIN = 1.05;

const MAX_DURATION: Record<HealingRainKind, number> = {
  cast: SPELL_DURATIONS.HEALING_RAIN_DURATION,
  totem: SPELL_DURATIONS.SURGING_TOTEM_DURATION,
  tier: TIER_HEALING_RAIN_DURATION,
};

function distance(a: Point, b: Point) {
  return Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));
}

function centerOf(points: Point[]): Point {
  const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), {
    x: 0,
    y: 0,
  });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/** One rain tick heals each ally once up to HEALING_RAIN_TARGETS */
function fitsOneTick(events: HealEvent[], more: HealEvent[]) {
  return (
    events.length + more.length <= HEALING_RAIN_TARGETS &&
    !more.some((event) => events.some((other) => other.targetID === event.targetID))
  );
}

function positionOf(event: HealEvent): Point {
  return { x: event.x, y: event.y };
}

export interface RainSourceOptions {
  /** the effect lands with its rain's ticks (e.g. Acid Rain) */
  withTicks?: boolean;
  /** the target stands inside the rain (e.g. Downpour) */
  inside?: boolean;
  /** how many targets per rain can be hit at a time, (normal tick: 6, Downpour & OS: 5) */
  targetsPerRain?: number;
}

interface SpawnMarker {
  timestamp: number;
  positions: Point[];
  used: boolean;
}

class HealingRainLocation extends Analyzer.withDependencies({
  combatants: Combatants,
  haste: Haste,
}) {
  protected combatants!: Combatants;
  protected haste!: Haste;

  healingRainRadius: number;
  hasTierSet: boolean;
  isTotemic: boolean;

  private allRains: HealingRainInstance[] = [];
  private pendingTicks: PendingTick[] = [];
  private pendingPetHeals: HealEvent[] = [];
  private pendingCast: PendingCast | null = null;
  private lastTotemCast = -Infinity;
  private ownCasts: number[] = [];
  private incomingCast = -Infinity;
  /** Tidewaters and Overflowing Shores procs, positions are those of Overflowing Shores */
  private spawnMarkers: SpawnMarker[] = [];
  private usesSpawnMarkers = false;
  private rainsFromProcs = new Set<HealingRainInstance>();
  private rainsWithoutCastOrProc = new Set<HealingRainInstance>();
  /** Every Downpour target stands in a rain, so they check the rain locations */
  private debugDownpourHeals: HealEvent[] = [];
  private projections: number[] = [];
  private measuredTickInterval: { interval: number; timestamp: number } | null = null;

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS.HEALING_RAIN_TALENT);
    this.hasTierSet = this.selectedCombatant.has2PieceByTier(TIERS.MID2);
    this.isTotemic = this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT);
    this.healingRainRadius = this.calculateHealingRainRadius() * RADIUS_MARGIN;

    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.HEALING_RAIN_HEAL),
      this.onHealingRainHeal,
    );
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(TALENTS.HEALING_RAIN_TALENT),
      this.onHealingRainCast,
    );
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell([SPELLS.SURGING_TOTEM, SPELLS.HEALING_RAIN_TOTEMIC]),
      this.onTotemCast,
    );
    if (
      this.selectedCombatant.hasTalent(TALENTS.SURGING_TOTEM_TALENT) &&
      this.selectedCombatant.hasTalent(TALENTS.TOTEMIC_PROJECTION_TALENT)
    ) {
      this.addEventListener(
        Events.cast.by(SELECTED_PLAYER).spell(TALENTS.TOTEMIC_PROJECTION_TALENT),
        this.onTotemicProjection,
      );
    }

    this.usesSpawnMarkers =
      this.hasTierSet &&
      (this.selectedCombatant.hasTalent(TALENTS.TIDEWATERS_TALENT) ||
        this.selectedCombatant.hasTalent(TALENTS.OVERFLOWING_SHORES_TALENT));
    if (this.usesSpawnMarkers) {
      this.addEventListener(
        Events.heal
          .by(SELECTED_PLAYER)
          .spell([SPELLS.TIDEWATERS_HEAL, SPELLS.OVERFLOWING_SHORES_HEAL]),
        this.onSpawnMarker,
      );
    }

    if (debug) {
      this.addEventListener(Events.cast.by(SELECTED_PLAYER), this.debugCast);
      this.addEventListener(
        Events.heal.by(SELECTED_PLAYER).spell(SPELLS.DOWNPOUR_HEAL),
        (event: HealEvent) => this.debugDownpourHeals.push(event),
      );
      this.addEventListener(Events.fightend, this.debugRains);
    }
  }

  private secondsIntoFight(timestamp: number) {
    return ((timestamp - this.owner.fight.start_time) / 1000).toFixed(1);
  }

  private debugCast(event: CastEvent) {
    if (/totem|rain|projection/i.test(event.ability.name)) {
      console.log(
        `[HealingRainLocation] ${this.secondsIntoFight(event.timestamp)}s cast ${event.ability.name} (${event.ability.guid})`,
      );
    }
  }

  private debugRains() {
    if (this.usesSpawnMarkers) {
      const tierProcs = this.spawnMarkers.filter((marker) => !this.isOwnProc(marker));
      console.log(
        `procs ${this.spawnMarkers.length}: from your casts ${this.spawnMarkers.length - tierProcs.length}, ` +
          `tier set ${tierProcs.length} (${tierProcs.filter((marker) => marker.positions.length > 0).length} with location, ` +
          `${tierProcs.filter((marker) => marker.used).length} matched to a rain), ` +
          `rains without a cast or proc ${this.rainsWithoutCastOrProc.size}`,
      );
    }
    console.table(
      this.rains.map((rain) => ({
        kind: rain.kind,
        fromCast: rain.claimedByCast,
        fromProc: this.rainsFromProcs.has(rain),
        withoutCastOrProc: this.rainsWithoutCastOrProc.has(rain),
        start: this.secondsIntoFight(rain.firstTick),
        end: this.secondsIntoFight(rain.lastTick),
        ticks: rain.ticks.length,
        playersPerTick: (
          rain.ticks.reduce((total, tick) => total + tick.events.length, 0) / rain.ticks.length
        ).toFixed(1),
        xYd: (rain.center.x / 100).toFixed(1),
        yYd: (rain.center.y / 100).toFixed(1),
        intervalMs: Math.round(rain.tickInterval),
      })),
    );
    this.debugDownpour();
  }

  /**
   * Every Downpour target stands in a rain, so they check the rain locations. Targets outside every rain on the ground
   * point to a rain that was missed or placed wrong, unless Surging Totem was just moved.
   */
  private debugDownpour() {
    if (this.debugDownpourHeals.length === 0) {
      return;
    }
    const found = this.debugDownpourHeals.map((event) => ({
      event,
      found: this.sourcesOf(event, { inside: true }).found,
    }));
    const count = (kind: string) => found.filter((heal) => heal.found === kind).length;
    const sharedOut = this.rainsOf(this.debugDownpourHeals, {
      inside: true,
      targetsPerRain: DOWNPOUR_TARGETS,
    });
    console.log(
      `Downpour targets: ${found.length}, inside a rain ${count('inside')}, ` +
        `at a moved Surging Totem ${count('movedTotem')}, outside every rain ${count('onGround')}, ` +
        `over ${DOWNPOUR_TARGETS} per rain found (so at a tier set rain that wasn't found) ` +
        `${found.length - sharedOut.size}`,
    );
    const outside = found.filter((heal) => heal.found !== 'inside');
    if (outside.length > 0) {
      console.table(
        outside.map(({ event, found }) => {
          const nearest = Math.min(
            ...this.rainsOnGroundAt(event.timestamp).map((rain) =>
              distance(rain.center, positionOf(event)),
            ),
          );
          return {
            time: this.secondsIntoFight(event.timestamp),
            found,
            target: event.targetID,
            xYd: (event.x / 100).toFixed(1),
            yYd: (event.y / 100).toFixed(1),
            nearestRainYd: Number.isFinite(nearest) ? (nearest / 100).toFixed(1) : 'none',
          };
        }),
      );
    }
  }

  /**
   * Radius of a Healing Rain in 1/100 yd, based on talents. Overflowing Shores adds 2 yd to every rain, Surging Totem's
   * included. Oversized Totems and Totemic Focus don't make Surging Totem's rain bigger.
   */
  calculateHealingRainRadius(): number {
    let radius = HEALING_RAIN_BASE_RADIUS;
    if (this.selectedCombatant.hasTalent(TALENTS.OVERFLOWING_SHORES_TALENT)) {
      radius += OVERFLOWING_SHORES_RADIUS_INCREASE;
    }
    return radius;
  }

  /** All Healing Rains found so far: cast, Surging Totem and tier set */
  get rains(): HealingRainInstance[] {
    this.flush();
    this.resolvePendingCast();
    return this.allRains;
  }

  /**
   * The Healing Rain the target of a heal was standing in at that time, if any.
   * Your own Healing Rain or Surging Totem wins over a tier set rain when they overlap.
   */
  healingRainAt(event: HealEvent): HealingRainInstance | undefined {
    return this.healingRainAtPoint(event.timestamp, positionOf(event));
  }

  /** The Healing Rain covering a point at a given time, if any. Your own rain wins over a tier set rain. */
  healingRainAtPoint(timestamp: number, point: Point): HealingRainInstance | undefined {
    const rains = this.rains.filter(
      (rain) =>
        rain.firstTick <= timestamp &&
        timestamp <= this.onGroundUntil(rain) &&
        distance(rain.center, point) <= this.healingRainRadius,
    );
    return rains.find((rain) => rain.kind !== 'tier') ?? rains[0];
  }

  /** All the rains on the ground at that time */
  rainsOnGroundAt(timestamp: number): HealingRainInstance[] {
    return this.rains.filter(
      (rain) => rain.firstTick <= timestamp && timestamp <= this.onGroundUntil(rain),
    );
  }

  /**
   * The rains an event can have come from, best first, for effects that every rain deals on its own:
   * - Acid Rain (withTicks) lands with its rain's ticks. A hit is a hit, an enemy's position is the center of its
   *   hitbox and can be far outside, so the rains that ticked in that moment count, even on Jupiter.
   * - Downpour (inside) heals up to 5 allies standing in each rain, all rains at once. The rains the target stands in
   *   count. Surging Totem is the only rain that moves without a new Overflowing Shores or Tidewaters, so a target
   *   outside every known rain is at the totem's new spot if Totemic Projection was used shortly before (or queued
   *   with it).
   * Otherwise any rain on the ground. Nearer rains come first, your own rain isn't preferred like in healingRainAt.
   */
  private sourcesOf(
    event: HealEvent | DamageEvent,
    { withTicks = false, inside = false }: RainSourceOptions,
  ): {
    rains: HealingRainInstance[];
    /** the first rains are the likely ones, the rest are second choice */
    likely: number;
    found: 'ticking' | 'inside' | 'movedTotem' | 'onGround';
  } {
    const point =
      event.x !== undefined && event.y !== undefined ? { x: event.x, y: event.y } : undefined;
    const byDistance = (rains: HealingRainInstance[]) =>
      point ? rains.sort((a, b) => distance(a.center, point) - distance(b.center, point)) : rains;

    if (withTicks) {
      const ticking = this.rains.filter((rain) =>
        rain.ticks.some((tick) => Math.abs(tick.timestamp - event.timestamp) <= TICK_BUFFER_MS),
      );
      if (ticking.length > 0) {
        // a rain whose tick healed nobody isn't seen ticking
        const others = this.rainsOnGroundAt(event.timestamp).filter(
          (rain) => !ticking.includes(rain),
        );
        return {
          rains: [...byDistance(ticking), ...byDistance(others)],
          likely: ticking.length,
          found: 'ticking',
        };
      }
    }
    const onGround = this.rainsOnGroundAt(event.timestamp);
    if (inside && point) {
      const around = onGround.filter(
        (rain) => distance(rain.center, point) <= this.healingRainRadius,
      );
      if (around.length > 0) {
        return { rains: byDistance(around), likely: around.length, found: 'inside' };
      }
      const movedTotem = this.totemMayHaveMoved(event.timestamp)
        ? this.rains.filter(
            (rain) =>
              rain.kind === 'totem' &&
              rain.firstTick - CAST_CLAIM_WINDOW_MS <= event.timestamp &&
              event.timestamp <= this.onGroundUntil(rain),
          )
        : [];
      if (movedTotem.length > 0) {
        return { rains: byDistance(movedTotem), likely: movedTotem.length, found: 'movedTotem' };
      }
    }
    return { rains: byDistance(onGround), likely: onGround.length, found: 'onGround' };
  }

  /** Totemic Projection was used this recently, or queued with the event */
  private totemMayHaveMoved(timestamp: number) {
    return this.projections.some(
      (projection) =>
        projection <= timestamp + CAST_CLAIM_WINDOW_MS &&
        timestamp - projection <= TOTEMIC_PROJECTION_COOLDOWN_MS,
    );
  }

  /**
   * Which rain each event came from, see sourcesOf. Events of the same moment are shared out together, nearest first:
   * a rain hits each target once at a time, and at most targetsPerRain of them. Events left out came from a rain that
   * wasn't found. Your own rain is always found from its cast, so those are tier set rains. Call it at the end of the
   * fight.
   */
  rainsOf<T extends HealEvent | DamageEvent>(
    events: T[],
    options: RainSourceOptions = {},
  ): Map<T, HealingRainInstance> {
    const result = new Map<T, HealingRainInstance>();
    const shareOut = (moment: T[]) => {
      const pairs = moment
        .flatMap((event) => {
          const point =
            event.x !== undefined && event.y !== undefined ? { x: event.x, y: event.y } : undefined;
          const { rains, likely } = this.sourcesOf(event, options);
          return rains.map((rain, rank) => ({
            event,
            rain,
            secondChoice: rank >= likely,
            distance: point ? distance(rain.center, point) : rank,
          }));
        })
        .sort((a, b) => Number(a.secondChoice) - Number(b.secondChoice) || a.distance - b.distance);
      const hitByRain = new Map<HealingRainInstance, Set<string>>();
      pairs.forEach(({ event, rain }) => {
        if (result.has(event)) {
          return;
        }
        const hit = hitByRain.get(rain) ?? new Set<string>();
        const target = `${event.targetID}.${event.targetInstance ?? 0}`;
        if (hit.has(target) || hit.size >= (options.targetsPerRain ?? Infinity)) {
          return;
        }
        hit.add(target);
        hitByRain.set(rain, hit);
        result.set(event, rain);
      });
    };
    let moment: T[] = [];
    events.forEach((event) => {
      if (moment.length > 0 && event.timestamp - moment[0].timestamp > TICK_BUFFER_MS) {
        shareOut(moment);
        moment = [];
      }
      moment.push(event);
    });
    shareOut(moment);
    return result;
  }

  /**
   * A rain runs out with its last (partial) tick. One removed early stays until the recast or move, as long as that
   * came before it would have run out.
   */
  private onGroundUntil(rain: HealingRainInstance) {
    return rain.endedAt !== null ? Math.max(rain.lastTick, rain.expectedEnd) : rain.lastTick;
  }

  onHealingRainHeal(event: HealEvent) {
    this.flush(event.timestamp - TICK_BUFFER_MS);
    if (!this.combatants.getEntity(event)) {
      this.pendingPetHeals.push(event);
      return;
    }
    // Each location collects its own tick, all targets of one rain tick are within one diameter of each other
    const position = positionOf(event);
    const tick = this.pendingTicks.find(
      (tick) =>
        distance(tick.center, position) <= this.healingRainRadius * 2 &&
        fitsOneTick(tick.events, [event]),
    );
    if (tick) {
      tick.events.push(event);
      tick.center = centerOf(tick.events.map(positionOf));
      return;
    }
    this.pendingTicks.push({
      timestamp: event.timestamp,
      events: [event],
      petEvents: [],
      center: position,
      tickInterval: this.predictTickInterval(event.timestamp),
    });
  }

  private predictTickInterval(timestamp: number) {
    const measured = this.measuredTickInterval;
    if (measured && timestamp - measured.timestamp <= MEASURED_INTERVAL_MAX_AGE_MS) {
      return measured.interval;
    }
    return HEALING_RAIN_TICK_INTERVAL / (1 + this.haste.current);
  }

  private phaseTolerance(rain: HealingRainInstance) {
    return rain.ticks.length >= ESTABLISHED_TICKS ? ESTABLISHED_PHASE_TOLERANCE : PHASE_TOLERANCE;
  }

  /** Whether a heal at this time can be the first tick of the pending cast's rain */
  private isInClaimWindow(timestamp: number) {
    const cast = this.pendingCast;
    if (!cast) {
      return false;
    }
    const fightStart = this.owner.fight.start_time;
    if (cast.timestamp >= fightStart) {
      return timestamp >= cast.timestamp && timestamp - cast.timestamp <= CAST_CLAIM_WINDOW_MS;
    }
    // a Surging Totem placed before the pull shows up with its first tick in the fight
    return (
      timestamp >= fightStart &&
      timestamp - fightStart <=
        this.predictTickInterval(timestamp) * (1 + PHASE_TOLERANCE) + CAST_CLAIM_WINDOW_MS
    );
  }

  onSpawnMarker(event: HealEvent) {
    const isOverflowingShores = event.ability.guid === SPELLS.OVERFLOWING_SHORES_HEAL.id;
    // all heals of one proc, and Tidewaters and Overflowing Shores of the same rain
    const last = this.spawnMarkers[this.spawnMarkers.length - 1];
    const marker =
      last && event.timestamp - last.timestamp <= CAST_BUFFER_MS
        ? last
        : { timestamp: event.timestamp, positions: [], used: false };
    if (marker !== last) {
      this.spawnMarkers.push(marker);
    }
    if (isOverflowingShores) {
      marker.positions.push(positionOf(event));
    }
  }

  /**
   * How many tier set rains appeared. With Tidewaters or Overflowing Shores each one procs once, which is exact. Two
   * rains in the same moment share one proc, like Tidewaters counts them.
   */
  get tierRainsCreated() {
    if (this.usesSpawnMarkers) {
      return this.spawnMarkers.filter((marker) => !this.isOwnProc(marker)).length;
    }
    return this.rains.filter((rain) => rain.kind === 'tier').length;
  }

  /** Your cast's procs come right with it, the same window Tidewaters uses to tell them apart */
  private isOwnProc(marker: SpawnMarker) {
    return this.ownCasts.some(
      (timestamp) => Math.abs(marker.timestamp - timestamp) <= CAST_BUFFER_MS,
    );
  }

  /**
   * Uses up a tier set proc of a rain that starts with this tick. With located procs (Overflowing Shores) only those
   * near the tick, otherwise procs without a location too.
   */
  private takeSpawnMarker(tick: PendingTick, locatedOnly: boolean, sameMomentOnly = false) {
    const marker = this.spawnMarkers.find((marker) => {
      if (marker.used || this.isOwnProc(marker)) {
        return false;
      }
      if (marker.positions.length > 0) {
        // Overflowing Shores heals allies in the new rain, in the same moment as its first tick
        return (
          Math.abs(marker.timestamp - tick.timestamp) <= CAST_BUFFER_MS &&
          distance(centerOf(marker.positions), tick.center) <=
            this.healingRainRadius *
              Math.max(1, rainCenterTolerance(tick.events.length, marker.positions.length))
        );
      }
      return (
        !locatedOnly &&
        marker.timestamp <= tick.timestamp + CAST_BUFFER_MS &&
        marker.timestamp >=
          tick.timestamp -
            (sameMomentOnly ? 0 : tick.tickInterval * (1 + PHASE_TOLERANCE)) -
            CAST_BUFFER_MS
      );
    });
    if (marker) {
      marker.used = true;
    }
    return marker !== undefined;
  }

  private startTierRainFromProc(tick: PendingTick) {
    const rain = this.startRain(tick);
    this.rainsFromProcs.add(rain);
    this.allRains.push(rain);
  }

  onHealingRainCast(event: CastEvent) {
    this.ownCasts.push(event.timestamp);
    this.startCast(event.timestamp, 'cast');
  }

  onTotemCast(event: CastEvent) {
    this.ownCasts.push(event.timestamp);
    // Surging Totem and its Healing Rain events are logged together
    if (event.timestamp - this.lastTotemCast <= SAME_PLACEMENT_MS) {
      return;
    }
    this.lastTotemCast = event.timestamp;
    this.startCast(event.timestamp, 'totem');
  }

  /** The totem moves with its remaining duration, so its rain continues at the new location */
  onTotemicProjection(event: CastEvent) {
    this.projections.push(event.timestamp);
    this.incomingCast = event.timestamp;
    this.flush();
    this.resolvePendingCast();
    const totemRain = this.allRains
      .filter((rain) => rain.kind === 'totem' && rain.expiresAt > event.timestamp)
      .pop();
    if (!totemRain) {
      return;
    }
    const { expiresAt, expectedEnd } = totemRain;
    this.endRain(totemRain, event.timestamp);
    this.openPendingCast(event.timestamp, 'totem', expiresAt, expectedEnd);
  }

  private startCast(timestamp: number, kind: HealingRainKind) {
    this.incomingCast = timestamp;
    this.flush();
    this.resolvePendingCast();
    // Only one Healing Rain (or Surging Totem) can be active, a new cast removes the old one
    this.allRains
      .filter((rain) => rain.kind === kind && rain.expiresAt > timestamp)
      .forEach((rain) => this.endRain(rain, timestamp));
    this.openPendingCast(
      timestamp,
      kind,
      timestamp + MAX_DURATION[kind] + DURATION_BUFFER_MS,
      timestamp + MAX_DURATION[kind],
    );
  }

  /** A rain removed early, by a recast or a moved totem. Heals after that belong to the new rain. */
  private endRain(rain: HealingRainInstance, timestamp: number) {
    rain.expiresAt = timestamp;
    rain.endedAt = timestamp;
    rain.expectedEnd = Math.min(rain.expectedEnd, timestamp);
    // its partial tick may have been logged just before the cast and been taken for a new rain
    this.allRains
      .filter(
        (other) =>
          other !== rain &&
          !other.claimedByCast &&
          other.ticks.length === 1 &&
          other.firstTick <= timestamp &&
          timestamp - other.firstTick <= CAST_LOOKBACK_MS &&
          this.isPartialTick(rain, other.ticks[0]),
      )
      .forEach((partial) => {
        this.appendPartialTick(rain, partial.ticks[0]);
        this.allRains.splice(this.allRains.indexOf(partial), 1);
      });
  }

  private openPendingCast(
    timestamp: number,
    kind: HealingRainKind,
    expiresAt: number,
    expectedEnd: number,
  ) {
    this.pendingCast = { timestamp, kind, expiresAt, expectedEnd, candidates: [] };
    // The first tick of this cast may already have been logged before the cast
    this.allRains
      .filter(
        (rain) =>
          !rain.claimedByCast &&
          rain.ticks.length === 1 &&
          rain.firstTick <= timestamp &&
          timestamp - rain.firstTick <= CAST_LOOKBACK_MS,
      )
      .forEach((rain) => this.addCandidate(rain));
  }

  private addCandidate(rain: HealingRainInstance) {
    const cast = this.pendingCast;
    if (!cast) {
      return;
    }
    cast.candidates.push(rain);
    rain.expiresAt = Math.max(rain.expiresAt, cast.expiresAt);
    // without the tier set there is nothing to confuse the cast's rain with
    if (!this.hasTierSet) {
      this.claim(rain);
    }
  }

  /** The candidate becomes the cast's rain, the other candidates are tier set rains */
  private claim(rain: HealingRainInstance) {
    const cast = this.pendingCast;
    if (!cast) {
      return;
    }
    rain.kind = cast.kind;
    rain.claimedByCast = true;
    rain.expiresAt = cast.expiresAt;
    rain.expectedEnd = cast.expectedEnd;
    cast.candidates
      .filter((other) => other !== rain)
      .forEach((other) => {
        other.expiresAt = Math.min(
          other.expiresAt,
          other.firstTick + MAX_DURATION[other.kind] + DURATION_BUFFER_MS,
        );
      });
    this.pendingCast = null;
  }

  /** No candidate outlived a tier set rain (yet), pick the one with the most heals */
  private resolvePendingCast() {
    const cast = this.pendingCast;
    if (!cast) {
      return;
    }
    const best = cast.candidates.reduce<HealingRainInstance | undefined>(
      (best, rain) => (!best || playerHealsOf(rain) > playerHealsOf(best) ? rain : best),
      undefined,
    );
    if (best) {
      this.claim(best);
    }
    this.pendingCast = null;
  }

  /**
   * Processes the ticks that started before the given time (all of them by default). Safe to call at any time.
   * Pet heals go to the nearest tick at the same time, pets without a player tick form a tick of their own.
   */
  private flush(before = Infinity) {
    const ready = this.pendingTicks.filter((tick) => tick.timestamp < before);
    this.pendingTicks = this.pendingTicks.filter((tick) => tick.timestamp >= before);

    const readyPets = this.pendingPetHeals.filter(
      (event) => event.timestamp < before - TICK_BUFFER_MS || before === Infinity,
    );
    this.pendingPetHeals = this.pendingPetHeals.filter((event) => !readyPets.includes(event));
    const petsWithoutTick: HealEvent[] = [];
    readyPets.forEach((event) => {
      const position = positionOf(event);
      const nearest = [...ready, ...this.pendingTicks]
        .filter((tick) => Math.abs(tick.timestamp - event.timestamp) <= TICK_BUFFER_MS)
        .sort((a, b) => distance(a.center, position) - distance(b.center, position))[0];
      if (nearest) {
        nearest.petEvents.push(event);
      } else {
        petsWithoutTick.push(event);
      }
    });

    ready.sort((a, b) => a.timestamp - b.timestamp).forEach((tick) => this.addTick(tick));

    // pets without a player tick, grouped by time
    let petTick: HealEvent[] = [];
    petsWithoutTick.forEach((event) => {
      if (petTick.length > 0 && event.timestamp - petTick[0].timestamp > TICK_BUFFER_MS) {
        this.addPetOnlyTick(petTick[0].timestamp, petTick);
        petTick = [];
      }
      petTick.push(event);
    });
    if (petTick.length > 0) {
      this.addPetOnlyTick(petTick[0].timestamp, petTick);
    }
  }

  private addTick(tick: PendingTick) {
    // The first heals after a cast are the new rain, even where they would also fit a tier set rain
    if (this.pendingCast?.candidates.length === 0 && this.isInClaimWindow(tick.timestamp)) {
      this.allRains.push(this.startRain(tick));
      return;
    }

    // A tier set proc at this tick's location is a new rain, even where the tick would also fit another rain
    if (this.usesSpawnMarkers && this.takeSpawnMarker(tick, true)) {
      this.startTierRainFromProc(tick);
      return;
    }

    // Late heals of a tick that was already processed
    const lateFor = this.allRains
      .filter(
        (rain) =>
          !this.wasEndedBefore(rain, tick.timestamp) &&
          tick.timestamp >= rain.lastTick &&
          tick.timestamp - rain.lastTick <= LATE_HEAL_MS &&
          fitsOneTick(rain.ticks[rain.ticks.length - 1].events, tick.events) &&
          this.isNear(rain, tick),
      )
      .sort((a, b) => distance(a.center, tick.center) - distance(b.center, tick.center))[0];
    if (lateFor) {
      const lastTick = lateFor.ticks[lateFor.ticks.length - 1];
      lastTick.events.push(...tick.events);
      lastTick.petEvents.push(...tick.petEvents);
      if (lastTick.events.length > 0) {
        lastTick.center = centerOf(lastTick.events.map(positionOf));
        lateFor.center = centerOf(lateFor.ticks.flatMap((tick) => tick.events).map(positionOf));
      }
      return;
    }

    // how well the tick fits a rain by location and rhythm: lower is better, Infinity if it doesn't fit
    const fitOf = (rain: HealingRainInstance) => {
      const maxDistance =
        this.healingRainRadius * rainCenterTolerance(tick.events.length, playerHealsOf(rain));
      const maxRhythmError = rain.tickInterval * this.phaseTolerance(rain);
      const distanceFit = distance(rain.center, tick.center) / maxDistance;
      const rhythmFit = this.rhythmError(rain, tick.timestamp) / maxRhythmError;
      return distanceFit <= 1 && rhythmFit <= 1 ? distanceFit + rhythmFit : Infinity;
    };
    const rain = this.allRains
      .filter((rain) => tick.timestamp <= rain.expiresAt)
      .map((rain) => ({ rain, fit: fitOf(rain) }))
      .filter(({ fit }) => fit !== Infinity)
      .sort((a, b) => a.fit - b.fit)[0]?.rain;

    if (rain) {
      this.appendTick(rain, tick);
      return;
    }

    // A tier set proc in the same moment makes this a new rain's first tick, not the partial tick of a rain running out
    if (this.usesSpawnMarkers && this.takeSpawnMarker(tick, false, true)) {
      this.startTierRainFromProc(tick);
      return;
    }

    const endingRain = this.allRains
      .filter((rain) => this.isPartialTick(rain, tick))
      .sort((a, b) => distance(a.center, tick.center) - distance(b.center, tick.center))[0];
    if (endingRain) {
      this.appendPartialTick(endingRain, tick);
      return;
    }

    if (this.usesSpawnMarkers && this.takeSpawnMarker(tick, false)) {
      this.startTierRainFromProc(tick);
      return;
    }

    // Without a cast or a tier set proc this is a piece of a rain that is already there. A cast makes one rain, plus
    // a second one in the same moment and spot when a tier set rain appeared with it and the tick was split.
    const isTwin =
      this.pendingCast?.candidates.some(
        (candidate) =>
          candidate.ticks.length === 1 &&
          Math.abs(candidate.firstTick - tick.timestamp) <= TICK_BUFFER_MS &&
          this.isNear(candidate, tick),
      ) ?? false;
    const isFirstOfCast =
      (this.pendingCast?.candidates.length === 0 && this.isInClaimWindow(tick.timestamp)) ||
      (tick.timestamp <= this.incomingCast &&
        this.incomingCast - tick.timestamp <= CAST_LOOKBACK_MS);
    if (this.usesSpawnMarkers && !isTwin && !isFirstOfCast) {
      const pieceOf = this.allRains
        .filter(
          (rain) =>
            !this.wasEndedBefore(rain, tick.timestamp) &&
            tick.timestamp <= rain.expiresAt &&
            tick.timestamp > rain.lastTick &&
            this.isNear(rain, tick),
        )
        .sort((a, b) => distance(a.center, tick.center) - distance(b.center, tick.center))[0];
      if (pieceOf) {
        this.appendTick(pieceOf, tick, true);
        return;
      }
      const rain = this.startRain(tick);
      this.rainsWithoutCastOrProc.add(rain);
      this.allRains.push(rain);
      return;
    }

    this.allRains.push(this.startRain(tick));
  }

  private wasEndedBefore(rain: HealingRainInstance, timestamp: number) {
    return rain.endedAt !== null && timestamp > rain.endedAt;
  }

  private isNear(rain: HealingRainInstance, tick: HealingRainTick) {
    if (tick.events.length === 0) {
      return false;
    }
    const maxDistance =
      this.healingRainRadius * rainCenterTolerance(tick.events.length, playerHealsOf(rain));
    return distance(rain.center, tick.center) <= maxDistance;
  }

  /** An early tick at a rain's location around the time it runs out is its partial tick */
  private isPartialTick(rain: HealingRainInstance, tick: HealingRainTick) {
    const gap = tick.timestamp - rain.lastTick;
    if (
      this.wasEndedBefore(rain, tick.timestamp) ||
      gap <= 0 ||
      gap >= rain.tickInterval * (1 - this.phaseTolerance(rain))
    ) {
      return false;
    }
    if (!this.isNear(rain, tick)) {
      return false;
    }
    // A tier set rain's end is only a guess, its early ticks may have gone to another rain. Taking a new rain on top
    // of it for its partial tick costs that rain one tick, missing the partial tick would count an extra rain.
    const isCandidate = this.pendingCast?.candidates.includes(rain) ?? false;
    if (rain.kind === 'tier' && !isCandidate) {
      return tick.timestamp <= rain.firstTick + TIER_HEALING_RAIN_DURATION + PARTIAL_TICK_SLACK_MS;
    }
    // a candidate can still turn out to be the cast's rain, which ends later
    const possibleEnds = isCandidate
      ? [rain.expectedEnd, this.pendingCast!.expectedEnd]
      : [rain.expectedEnd];
    return possibleEnds.some(
      (end) =>
        tick.timestamp >= end - rain.tickInterval - PARTIAL_TICK_SLACK_MS &&
        tick.timestamp <= end + PARTIAL_TICK_SLACK_MS,
    );
  }

  /** The partial tick is a rain's last tick */
  private appendPartialTick(rain: HealingRainInstance, tick: HealingRainTick) {
    rain.ticks.push(tick);
    rain.lastTick = tick.timestamp;
    rain.expiresAt = tick.timestamp;
    if (tick.events.length > 0) {
      rain.center = centerOf(rain.ticks.flatMap((tick) => tick.events).map(positionOf));
    }
  }

  /** Only pets got healed, so there is no reliable position. Attach it to the rain whose rhythm fits best. */
  private addPetOnlyTick(timestamp: number, petEvents: HealEvent[]) {
    const rain = this.allRains
      .filter((rain) => timestamp <= rain.expiresAt && this.fitsRhythm(rain, timestamp))
      .sort((a, b) => this.rhythmError(a, timestamp) - this.rhythmError(b, timestamp))[0];
    if (!rain) {
      return;
    }
    this.appendTick(rain, { timestamp, events: [], petEvents, center: rain.center });
  }

  /** A piece is a tick that didn't fit the rain's rhythm, so it says nothing about the tick interval */
  private appendTick(rain: HealingRainInstance, tick: HealingRainTick, isPiece = false) {
    const gap = tick.timestamp - rain.lastTick;
    // follow haste changes during the rain
    const ticksPassed = Math.max(1, Math.round(gap / rain.tickInterval));
    const observedInterval = isPiece ? rain.tickInterval : gap / ticksPassed;
    // an established rain measures the interval every rain ticks at
    if (
      !isPiece &&
      ticksPassed === 1 &&
      rain.ticks.length >= ESTABLISHED_TICKS &&
      tick.events.length > 0 &&
      Math.abs(observedInterval - rain.tickInterval) <= rain.tickInterval * PHASE_TOLERANCE
    ) {
      const measured = this.measuredTickInterval;
      this.measuredTickInterval = {
        interval: measured
          ? measured.interval * (1 - MEASURED_INTERVAL_SMOOTHING) +
            observedInterval * MEASURED_INTERVAL_SMOOTHING
          : observedInterval,
        timestamp: tick.timestamp,
      };
    }
    const smoothedInterval =
      rain.tickInterval * (1 - TICK_INTERVAL_SMOOTHING) +
      observedInterval * TICK_INTERVAL_SMOOTHING;
    rain.tickInterval = Math.min(
      rain.predictedTickInterval * (1 + TICK_INTERVAL_DRIFT),
      Math.max(rain.predictedTickInterval * (1 - TICK_INTERVAL_DRIFT), smoothedInterval),
    );
    rain.ticks.push(tick);
    rain.lastTick = tick.timestamp;
    if (tick.events.length > 0) {
      rain.center = centerOf(rain.ticks.flatMap((tick) => tick.events).map(positionOf));
    }
    // a tier set rain can't last this long, so this candidate is the cast's rain
    if (
      this.pendingCast?.candidates.includes(rain) &&
      tick.timestamp - rain.firstTick > TIER_HEALING_RAIN_DURATION + DURATION_BUFFER_MS
    ) {
      this.claim(rain);
    }
  }

  private rhythmError(rain: HealingRainInstance, timestamp: number) {
    const gap = timestamp - rain.lastTick;
    if (gap <= 0) {
      return Infinity;
    }
    const ticksPassed = Math.max(1, Math.round(gap / rain.tickInterval));
    if (ticksPassed > MAX_MISSED_TICKS + 1) {
      return Infinity;
    }
    return Math.abs(gap - ticksPassed * rain.tickInterval);
  }

  private fitsRhythm(rain: HealingRainInstance, timestamp: number) {
    return this.rhythmError(rain, timestamp) <= rain.tickInterval * this.phaseTolerance(rain);
  }

  private startRain(tick: PendingTick): HealingRainInstance {
    // Without the tier set a rain without a cast is a hardcast pre-pull
    const kind: HealingRainKind = this.hasTierSet ? 'tier' : this.isTotemic ? 'totem' : 'cast';
    const rain: HealingRainInstance = {
      kind,
      center: tick.center,
      ticks: [tick],
      firstTick: tick.timestamp,
      lastTick: tick.timestamp,
      expiresAt: tick.timestamp + MAX_DURATION[kind] + DURATION_BUFFER_MS,
      tickInterval: tick.tickInterval,
      predictedTickInterval: tick.tickInterval,
      claimedByCast: false,
      expectedEnd: tick.timestamp + MAX_DURATION[kind],
      endedAt: null,
    };

    if (this.isInClaimWindow(tick.timestamp)) {
      this.addCandidate(rain);
    }
    return rain;
  }
}

export default HealingRainLocation;
