import Analyzer, { Options } from 'parser/core/Analyzer';
import Abilities from 'parser/core/modules/Abilities';
import SpellUsable from 'parser/shared/modules/SpellUsable';
import Combatants from 'parser/shared/modules/Combatants';
import SPELL_CATEGORY from 'parser/core/SPELL_CATEGORY';
import ENGINEERING_SPELLS from 'common/SPELLS/midnight/engineering';
import Events, { CastEvent } from 'parser/core/Events';
import {
  BATTLE_RES_SPELLS,
  BattleResPool,
  getBattleResPool,
  simulateBattleResPool,
} from 'common/battleRes';

/** Personal cooldown of the item outside of a shared battle res pool (seconds). */
const ITEM_COOLDOWN = 600;

const ITEM_SPELL_IDS = [
  ENGINEERING_SPELLS.EMERGENCY_SOUL_LINK_R1.id,
  ENGINEERING_SPELLS.EMERGENCY_SOUL_LINK_R2.id,
];

export default class EmergencySoulLink extends Analyzer.withDependencies({
  abilities: Abilities,
  combatants: Combatants,
  spellUsable: SpellUsable,
}) {
  private readonly pool: BattleResPool | undefined;
  private poolInitialized = false;
  private poolUsesBeforeInit: number[] = [];

  constructor(options: Options) {
    super(options);

    const fight = this.owner.fight;
    this.pool = getBattleResPool(
      fight,
      fight.size || this.deps.combatants.playerCount,
      fight.start_time - (fight.offset_time ?? 0),
      fight.original_end_time ?? fight.end_time,
    );

    this.deps.abilities.add({
      spell: ITEM_SPELL_IDS,
      category: SPELL_CATEGORY.CONSUMABLE,
      cooldown: this.pool ? this.pool.rechargeMs / 1000 : ITEM_COOLDOWN,
      charges: 1,
      gcd: null,
      castEfficiency: {
        suggestion: false,
      },
    });

    if (this.pool) {
      this.addEventListener(Events.cast.spell(BATTLE_RES_SPELLS), this.onBattleResCast);
    }
  }

  private onBattleResCast(event: CastEvent) {
    const isOwnItemUse =
      event.sourceID === this.selectedCombatant.id && ITEM_SPELL_IDS.includes(event.ability.guid);

    if (!this.poolInitialized) {
      if (isOwnItemUse) {
        this.initializePool(event);
      } else {
        this.poolUsesBeforeInit.push(event.timestamp);
      }
      return;
    }

    // SpellUsable already spends a charge for the player's own item use
    if (!isOwnItemUse) {
      this.deps.spellUsable.beginCooldown(event, ITEM_SPELL_IDS[0]);
    }
  }

  private initializePool(event: CastEvent) {
    const pool = this.pool!;
    this.poolInitialized = true;

    const before = simulateBattleResPool(pool, this.poolUsesBeforeInit, event.timestamp);
    const available = Math.max(0, before.available - 1);
    const nextChargeAt =
      before.nextChargeAt === null || before.available === 0
        ? event.timestamp + pool.rechargeMs
        : before.nextChargeAt;

    const spellId = ITEM_SPELL_IDS[0];
    if (pool.maxCharges > 1) {
      this.deps.abilities.increaseMaxCharges(event, spellId, pool.maxCharges - 1);
    }
    for (let i = 0; i < available; i += 1) {
      this.deps.spellUsable.endCooldown(spellId, event.timestamp, false);
    }
    // SpellUsable started a full recharge now, the pool's next charge may be sooner
    const alreadyRecharged = event.timestamp + pool.rechargeMs - nextChargeAt;
    if (alreadyRecharged > 0) {
      this.deps.spellUsable.reduceCooldown(spellId, alreadyRecharged, event.timestamp);
    }
  }
}
