import SPELLS from 'common/SPELLS';
import ENGINEERING_SPELLS from 'common/SPELLS/midnight/engineering';
import type Spell from 'common/SPELLS/Spell';
import { isMythicPlus } from 'common/isMythicPlus';
import DIFFICULTIES from 'game/DIFFICULTIES';
import type { WCLFight } from 'parser/core/Fight';

export const BATTLE_RES_SPELLS: Spell[] = [
  SPELLS.REBIRTH,
  SPELLS.RAISE_ALLY,
  SPELLS.SOULSTONE,
  SPELLS.INTERCESSION,
  ENGINEERING_SPELLS.EMERGENCY_SOUL_LINK_R1,
  ENGINEERING_SPELLS.EMERGENCY_SOUL_LINK_R2,
];
export const BATTLE_RES_SPELL_IDS = BATTLE_RES_SPELLS.map((spell) => spell.id);

const RAID_DIFFICULTIES: number[] = [
  DIFFICULTIES.LFR_RAID,
  DIFFICULTIES.NORMAL_RAID,
  DIFFICULTIES.HEROIC_RAID,
  DIFFICULTIES.MYTHIC_RAID,
];

/** Raid boss encounters: 1 charge on pull, +1 charge every (90 min / raid size). */
const RAID_POOL_TOTAL_MS = 90 * 60 * 1000;
/** Mythic+: 1 charge at the start of the key, +1 charge every 10 min, at most 5 stored. */
const MYTHIC_PLUS_RECHARGE_MS = 10 * 60 * 1000;
const MYTHIC_PLUS_MAX_CHARGES = 5;

export function hasBattleResPool(fight: WCLFight): boolean {
  if (isMythicPlus(fight)) {
    return true;
  }
  return (
    fight.boss > 0 && fight.difficulty !== undefined && RAID_DIFFICULTIES.includes(fight.difficulty)
  );
}

export interface BattleResPool {
  /** Timestamp the pool started (pull / key start). */
  start: number;
  /** Time in ms until the pool gains a charge. */
  rechargeMs: number;
  /** The most charges the pool can bank during this fight. */
  maxCharges: number;
}

export function getBattleResPool(
  fight: WCLFight,
  raidSize: number,
  start: number,
  end: number,
): BattleResPool | undefined {
  if (!hasBattleResPool(fight)) {
    return undefined;
  }
  const mythicPlus = isMythicPlus(fight);
  const rechargeMs = mythicPlus ? MYTHIC_PLUS_RECHARGE_MS : RAID_POOL_TOTAL_MS / raidSize;
  if (!Number.isFinite(rechargeMs) || rechargeMs <= 0) {
    return undefined;
  }

  const maxByDuration = 1 + Math.floor(Math.max(0, end - start) / rechargeMs);
  return {
    start,
    rechargeMs,
    maxCharges: mythicPlus ? Math.min(MYTHIC_PLUS_MAX_CHARGES, maxByDuration) : maxByDuration,
  };
}

export interface BattleResPoolState {
  /** Charges available at the requested time. */
  available: number;
  /** When the next charge arrives, or `null` if the pool is full. */
  nextChargeAt: number | null;
}

/**
 * Plays the pool forward from its start, applying the given uses, and returns its state at `at`.
 *
 * Recharging follows the same rules as `SpellUsable`, so the result can be handed to it directly:
 * one charge recharges at a time, the timer pauses while the pool is full, and a use while the
 * pool looks empty. Starts a fresh recharge instead of going negative.
 */
export function simulateBattleResPool(
  pool: BattleResPool,
  uses: number[],
  at: number,
): BattleResPoolState {
  let available = 1;
  let nextChargeAt: number | null = pool.maxCharges > 1 ? pool.start + pool.rechargeMs : null;

  const advance = (to: number) => {
    while (nextChargeAt !== null && nextChargeAt <= to) {
      available += 1;
      nextChargeAt = available < pool.maxCharges ? nextChargeAt + pool.rechargeMs : null;
    }
  };

  [...uses]
    .filter((use) => use <= at)
    .sort((a, b) => a - b)
    .forEach((use) => {
      advance(use);
      if (nextChargeAt === null || available === 0) {
        // pool was full (timer paused) or our data says it was empty: recharge starts now
        nextChargeAt = use + pool.rechargeMs;
      }
      available = Math.max(0, available - 1);
    });
  advance(at);

  return { available, nextChargeAt };
}
