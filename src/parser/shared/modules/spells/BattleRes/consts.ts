import SPELLS from 'src/common/SPELLS';
import ENGINEERING_SPELLS from 'common/SPELLS/midnight/engineering';
import type Spell from 'src/common/SPELLS/Spell';
import DIFFICULTIES from 'src/game/DIFFICULTIES';
import { isMythicPlus } from 'src/common/isMythicPlus';
import { WCLFight } from 'src/parser/core/Fight';

export const BATTLE_RES_SPELLS: Spell[] = [
  ENGINEERING_SPELLS.EMERGENCY_SOUL_LINK_R2,
  ENGINEERING_SPELLS.EMERGENCY_SOUL_LINK_R1,
  SPELLS.REBIRTH,
  SPELLS.RAISE_ALLY,
  SPELLS.SOULSTONE,
  SPELLS.INTERCESSION,
];

export const BATTLE_RES_SPELL_IDS = BATTLE_RES_SPELLS.map((spell) => spell.id);

const POOLED_RAID_DIFFICULTIES: number[] = [
  // LFR does not pool charges
  DIFFICULTIES.NORMAL_RAID,
  DIFFICULTIES.HEROIC_RAID,
  DIFFICULTIES.MYTHIC_RAID,
];

export function hasBattleResPool(fight: WCLFight): boolean {
  if (isMythicPlus(fight)) {
    return true;
  }
  return (
    fight.boss > 0 &&
    fight.difficulty !== undefined &&
    POOLED_RAID_DIFFICULTIES.includes(fight.difficulty)
  );
}
