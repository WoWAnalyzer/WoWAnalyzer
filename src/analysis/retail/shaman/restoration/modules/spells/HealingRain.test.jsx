import SPELLS from 'common/SPELLS';
import TALENTS from 'common/TALENTS/shaman';
import DIFFICULTIES from 'game/DIFFICULTIES';
import { EventType } from 'parser/core/Events';
import TestCombatLogParser from 'parser/core/tests/TestCombatLogParser';
import { DEFAULT_FIGHT } from 'parser/core/tests/constants';
import HealingRainLocation from '../core/HealingRainLocation';
import HealingRain from './HealingRain';

// Healing Rain heals each ally once per tick, so every heal of a tick has its own target
const PLAYERS = [10, 11, 12, 13, 14, 15];
const PET = 3;

const cast = (timestamp) => ({
  type: EventType.Cast,
  timestamp,
  ability: { guid: TALENTS.HEALING_RAIN_TALENT.id },
});

// Positions are in 1/100 yd, everything at 0/0 is inside the cast Healing Rain
const heal = (
  timestamp,
  { targetID = PLAYERS[0], x = 0, y = 0, amount = 100, overheal = 0 } = {},
) => ({
  type: EventType.Heal,
  timestamp,
  ability: { guid: SPELLS.HEALING_RAIN_HEAL.id },
  targetID,
  x,
  y,
  amount,
  overheal,
});

const times = (count, makeEvent) => Array.from({ length: count }, makeEvent);

describe('Shaman/Restoration/Modules/Spells/HealingRain', () => {
  // Without haste Healing Rain ticks every 2 sec
  const events = [
    cast(0),
    // Tick 1
    ...times(6, (_, i) => heal(100 + i, { targetID: PLAYERS[i] })),
    // Tick 2
    ...times(5, (_, i) => heal(2100, { targetID: PLAYERS[i] })),
    // Tick 3: heals logged a little apart are still one tick
    heal(4100, { targetID: PLAYERS[0] }),
    ...times(4, (_, i) => heal(4140, { targetID: PLAYERS[i + 1] })),
    heal(4145, { targetID: PLAYERS[5] }),
    // Tick 4
    heal(6100, { targetID: PLAYERS[0] }),
    heal(6110, { targetID: PLAYERS[1] }),
    // Pets that received no effective healing are not counted
    ...times(2, () => heal(6110, { targetID: PET, amount: 0, overheal: 100 })),
    // Tick 5
    heal(8100),
  ];

  // A tier set Healing Rain far away, ticking out of rhythm with the cast one
  const tierRainEvents = [
    ...times(2, (_, i) => heal(3000, { x: 5000, targetID: PLAYERS[i] })),
    ...times(3, (_, i) => heal(5000, { x: 5000, targetID: PLAYERS[i] })),
  ];

  const players = [1, ...PLAYERS];

  const setup = (fight = DEFAULT_FIGHT) => {
    const parser = new TestCombatLogParser(undefined, undefined, undefined, fight);
    // TestCombatant reports every talent as taken, which would include Surging Totem and disable this module
    vi.spyOn(parser.selectedCombatant, 'hasTalent').mockImplementation(
      (talent) => talent.id !== TALENTS.SURGING_TOTEM_TALENT.id,
    );
    // Without the tier set every rain is the player's own
    vi.spyOn(parser.selectedCombatant, 'has2PieceByTier').mockReturnValue(true);
    const combatants = {
      getEntity: (event) => players.includes(event.targetID),
    };
    const healingRainLocation = parser.loadModule(HealingRainLocation, {
      combatants,
      haste: { current: 0 },
    });
    const module = parser.loadModule(HealingRain, {
      healingRainLocation,
    });
    return { parser, module, healingRainLocation };
  };

  const byTimestamp = (a, b) => a.timestamp - b.timestamp;

  it('can detect ticks', () => {
    const { parser, module } = setup();
    parser.processEvents(events);
    expect(module.active).toBe(true);
    expect(module.maxTargets).toEqual(6);
    expect(module.healingRainTicks.length).toEqual(5);
    // 6 + 5 + 6 + 2 + 1
    expect(module.averageHitsPerTick).toEqual(4);
  });

  it('ignores tier set Healing Rains', () => {
    const { parser, module, healingRainLocation } = setup();
    parser.processEvents([...events, ...tierRainEvents].sort(byTimestamp));
    expect(healingRainLocation.rains.map((rain) => rain.kind)).toEqual(['cast', 'tier']);
    expect(module.healingRainTicks.length).toEqual(5);
    expect(module.averageHitsPerTick).toEqual(4);
  });

  it('caps targets at the group size in Mythic+', () => {
    const { parser, module } = setup({
      ...DEFAULT_FIGHT,
      difficulty: DIFFICULTIES.MYTHIC_PLUS_DUNGEON,
    });
    parser.processEvents(events);
    expect(module.maxTargets).toEqual(5);
    expect(module.healingRainTicks.length).toEqual(5);
    // 5 + 5 + 5 + 2 + 1
    expect(module.averageHitsPerTick).toEqual(3.6);
  });
});
