import { isMythicPlus } from 'common/isMythicPlus';
import type { WCLFight } from 'parser/core/Fight';
import Analyzer, { Options } from 'src/parser/core/Analyzer';
import Abilities from 'src/parser/core/modules/Abilities';
import Combatants from '../../Combatants';
import SpellUsable from '../../SpellUsable';
import { BATTLE_RES_SPELL_IDS, BATTLE_RES_SPELLS, hasBattleResPool } from './consts';
import SPELL_CATEGORY from 'src/parser/core/SPELL_CATEGORY';
import Events, { AnyEvent, CastEvent } from 'src/parser/core/Events';
import { i18n } from '@lingui/core';
import { defineMessage } from '@lingui/core/macro';

/** Raid boss encounters: 1 charge on pull, +1 charge every (90 min / raid size). */
const RAID_POOL_TOTAL_MS = 90 * 60 * 1000;
/** Mythic+: 1 charge at the start of the key, +1 charge every 10 min, at most 5 stored. */
const MYTHIC_PLUS_RECHARGE_MS = 10 * 60 * 1000;
const MAX_CHARGES = 5;

export interface BattleResPool {
  /** Timestamp the pool started (pull / key start). */
  start: number;
  /** Time in ms until the pool gains a charge. */
  rechargeMs: number;
  /** The most charges the pool can bank during this fight. */
  maxCharges: number;
}

function battleResCooldownMs(fight: WCLFight, raidSize: number): number {
  if (isMythicPlus(fight)) {
    return MYTHIC_PLUS_RECHARGE_MS;
  } else {
    // don't trust fight.size blindly
    return RAID_POOL_TOTAL_MS / raidSize;
  }
}

export default class BattleRes extends Analyzer.withDependencies({
  abilities: Abilities,
  combatants: Combatants,
  spellUsable: SpellUsable,
}) {
  #cooldown = -1;
  #maxCharges = 1;
  #primarySpellId = 0;
  #casts = 0;

  constructor(options: Options) {
    super(options);

    this.active = hasBattleResPool(this.owner.fight);
    if (!this.active) {
      return;
    }

    const existing = BATTLE_RES_SPELL_IDS.find((spellId) =>
      this.deps.abilities.getAbility(spellId),
    );
    if (existing) {
      this.deps.abilities.remove(existing);
    }
    const spells = existing ? [existing, ...BATTLE_RES_SPELL_IDS] : BATTLE_RES_SPELL_IDS;
    this.#primarySpellId = spells[0];
    this.#cooldown = battleResCooldownMs(this.owner.fight, this.deps.combatants.playerCount);

    this.deps.abilities.add({
      spell: spells,
      category: SPELL_CATEGORY.UTILITY,
      cooldown: this.#cooldown / 1000,
      charges: 1,
      gcd: {
        base: 1500,
      },
      castEfficiency: {
        name: i18n._(
          defineMessage({
            id: 'common.combatResurrectionShared',
            message: 'Combat Resurrection (Shared)',
          }),
        ),
        suggestion: false,
        casts: () => this.#casts,
        maxCasts: () => {
          return Math.ceil(this.owner.fightDuration / this.#cooldown);
        },
      },
    });

    this.addEventListener(Events.cast.spell(BATTLE_RES_SPELLS), this.onBattleResCast);
    this.addEventListener(Events.any, this.increaseMaxCharges);
  }

  private increaseMaxCharges(event: AnyEvent) {
    const maxCharges = Math.min(
      MAX_CHARGES,
      Math.ceil((event.timestamp - this.owner.fight.start_time) / this.#cooldown),
    );
    if (maxCharges > this.#maxCharges) {
      this.deps.abilities.increaseMaxCharges(
        event,
        this.#primarySpellId,
        maxCharges - this.#maxCharges,
      );
      this.#maxCharges = maxCharges;
    }
  }

  private onBattleResCast(event: CastEvent) {
    this.#casts += 1;
    // SpellUsable already spends a charge for the player's own use
    if (event.sourceID !== this.selectedCombatant.id) {
      this.deps.spellUsable.beginCooldown(event, this.#primarySpellId);
    }
  }
}
