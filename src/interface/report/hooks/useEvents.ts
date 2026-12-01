import { WCLEventsResponse } from 'common/WCL_TYPES';
import { captureException } from 'common/errorLogger';
import fetchWcl, { fetchEvents } from 'common/fetchWclApi';
import { AnyEvent, DeathEvent } from 'parser/core/Events';
import { WCLDungeonPull, WCLFight } from 'parser/core/Fight';
import { loadBattleResCasts } from './useBattleResEvents';
import { PlayerInfo } from 'parser/core/Player';
import Report from 'parser/core/Report';
import { useEffect, useState } from 'react';
import { isCommonError } from '../handleApiError';
import { shouldShowDungeonPullList } from '../DungeonPullList';

interface EventRange {
  target: WCLFight | WCLDungeonPull;
  start_time: number;
  end_time: number;
}

async function* fetchPlayerEvents(
  report: Report,
  fight: WCLFight,
  player: Pick<PlayerInfo, 'id'>,
): AsyncGenerator<{ target: EventRange['target']; events: AnyEvent[] }> {
  const timeRanges = fightTimeRanges(fight);

  for (const { target, start_time, end_time } of timeRanges) {
    let events: AnyEvent[] = [];
    let nextStartTime: number | undefined = start_time;
    do {
      const page: WCLEventsResponse = await fetchWcl(`report/events/${report.code}`, {
        start: nextStartTime,
        end: end_time,
        actorid: player.id,
        translate: true,
      });

      events = events.concat(page.events);

      nextStartTime = page.nextPageTimestamp;
    } while (Number.isFinite(nextStartTime));

    yield { target, events };
  }
}

function fightTimeRanges(fight: WCLFight): EventRange[] {
  if (!fight.dungeonPulls) {
    return [{ ...fight, target: fight }];
  }

  // sometimes there is an extra junk "pull" at the end when combat drops on completion
  const lastPull = fight.dungeonPulls.at(-1);
  let pulls = fight.dungeonPulls;
  if (lastPull && lastPull.end_time - lastPull.start_time < 100) {
    pulls = fight.dungeonPulls.slice(0, -1);
  }

  return pulls.map((pull, index, pulls) => {
    const previousEndTime = pulls[index - 1]?.end_time ?? fight.start_time;
    return { target: pull, start_time: previousEndTime, end_time: pull.end_time };
  });
}

export interface DungeonPullEvents {
  target: EventRange['target'];
  events: AnyEvent[];
}

const useEvents = ({
  report,
  fight,
  player,
}: {
  report: Report;
  fight: WCLFight;
  player: Pick<PlayerInfo, 'id'>;
}) => {
  // this should probably not live in the react lifecycle like this. the state management is very messy.
  // these values are all expected to be reset by the calling component doing a full re-render when report/fight/player changes.
  const [events, setEvents] = useState<AnyEvent[] | null>(null);
  const [pulls, setPulls] = useState<DungeonPullEvents[]>([]);
  const [currentTime, setCurrentTime] = useState<number>(fight.start_time);
  const [error, setError] = useState<Error | undefined>();
  const [allDeaths, setAllDeaths] = useState<DeathEvent[] | undefined>();

  useEffect(() => {
    // this is only run for M+ because the info isn't shown anywhere in raids.
    // if we want to show it for raids, we can turn it on for raids.
    if (!shouldShowDungeonPullList(fight)) {
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const events = await fetchEvents(
          report.code,
          fight.start_time,
          fight.end_time,
          undefined,
          'type = "death" and (target.disposition = "enemy" or target.type != "Pet") and feign = false',
        );
        if (!cancelled) {
          setAllDeaths(events as DeathEvent[]);
        }
      } catch (err) {
        if (!isCommonError(err)) {
          captureException(err as Error);
        }
        if (!cancelled) {
          setError(err as Error);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [report, fight]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let events: AnyEvent[] = [];
      try {
        for await (const range of fetchPlayerEvents(report, fight, player)) {
          if (cancelled) {
            break;
          }

          setPulls((pulls) => [...pulls, range]);
          setCurrentTime(range.target.end_time);
          events = events.concat(range.events);
        }
        if (!cancelled) {
          events = await loadBattleResCasts(report.code, fight, player.id, events);
        }

        if (!cancelled) {
          setEvents(events);
        }
      } catch (err) {
        if (!isCommonError(err)) {
          captureException(err as Error);
        }
        if (!cancelled) {
          setError(err as Error);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [report, fight, player]);

  return { events, currentTime, error, pulls, allDeaths };
};

export default useEvents;
