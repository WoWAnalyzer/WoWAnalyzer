import { BATTLE_RES_SPELL_IDS, hasBattleResPool } from 'common/battleRes';
import { captureException } from 'common/errorLogger';
import { fetchEvents } from 'common/fetchWclApi';
import { AnyEvent, CastEvent, EventType } from 'parser/core/Events';
import { WCLFight } from 'parser/core/Fight';
import { isCommonError } from '../handleApiError';

const BATTLE_RES_FILTER = `type = "cast" and ability.id in (${BATTLE_RES_SPELL_IDS.join(', ')})`;

const isBattleResCast = (event: AnyEvent): event is CastEvent =>
  event.type === EventType.Cast && BATTLE_RES_SPELL_IDS.includes(event.ability.guid);

const castKey = (event: CastEvent) =>
  `${event.timestamp}-${event.sourceID}-${event.targetID}-${event.ability.guid}`;

export function shouldLoadBattleResCasts(
  fight: WCLFight,
  playerId: number,
  events: AnyEvent[],
): boolean {
  return (
    hasBattleResPool(fight) &&
    events.some((event) => isBattleResCast(event) && event.sourceID === playerId)
  );
}

export function mergeBattleResCasts(events: AnyEvent[], extra: AnyEvent[]): AnyEvent[] {
  const known = new Set(events.filter(isBattleResCast).map(castKey));
  const missing = extra
    .filter((event) => isBattleResCast(event) && !known.has(castKey(event)))
    .sort((a, b) => a.timestamp - b.timestamp);
  if (missing.length === 0) {
    return events;
  }

  const merged: AnyEvent[] = [];
  let index = 0;
  for (const event of events) {
    while (index < missing.length && missing[index].timestamp < event.timestamp) {
      merged.push(missing[index]);
      index += 1;
    }
    merged.push(event);
  }
  return merged.concat(missing.slice(index));
}

export async function loadBattleResCasts(
  reportCode: string,
  fight: WCLFight,
  playerId: number,
  events: AnyEvent[],
): Promise<AnyEvent[]> {
  if (!shouldLoadBattleResCasts(fight, playerId, events)) {
    return events;
  }

  try {
    const casts = await fetchEvents(
      reportCode,
      fight.start_time,
      fight.end_time,
      undefined,
      BATTLE_RES_FILTER,
    );
    return mergeBattleResCasts(events, casts);
  } catch (err) {
    if (!isCommonError(err)) {
      captureException(err as Error);
    }
    return events;
  }
}
