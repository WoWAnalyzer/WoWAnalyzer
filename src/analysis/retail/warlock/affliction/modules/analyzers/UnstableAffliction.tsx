import SPELLS from 'common/SPELLS';
import Analyzer from 'parser/core/Analyzer';
import Enemies from 'parser/shared/modules/Enemies';
import { TrackedBuffEvent } from 'src/parser/core/Entity';
import { isMythicPlus } from 'src/common/isMythicPlus';

function clipHistory(history: TrackedBuffEvent[], start: number, end: number): TrackedBuffEvent[] {
  return history
    .filter((debuff) => debuff.start < end && (debuff.end ?? end) > start)
    .map((debuff) => {
      const before = debuff.stackHistory.filter((e) => e.timestamp <= start).at(-1);
      const during = debuff.stackHistory.filter((e) => e.timestamp > start && e.timestamp < end);

      return {
        ...debuff,
        start: Math.max(debuff.start, start),
        end: Math.min(debuff.end ?? end, end),
        stackHistory: before ? [{ ...before, timestamp: start }, ...during] : during,
      };
    });
}

class UnstableAffliction extends Analyzer {
  static dependencies = {
    enemies: Enemies,
  };

  protected enemies!: Enemies;

  get primaryTargetHistory(): TrackedBuffEvent[] {
    let bestEnemy = null;
    let bestUptime = 0;

    for (const enemy of Object.values(this.enemies.getEntities())) {
      const uptime = enemy.getBuffUptime(SPELLS.UNSTABLE_AFFLICTION.id, this.owner.playerId);
      if (uptime > bestUptime) {
        bestUptime = uptime;
        bestEnemy = enemy;
      }
    }

    if (!bestEnemy) {
      return [];
    }
    return bestEnemy.getBuffHistory(SPELLS.UNSTABLE_AFFLICTION.id, this.owner.playerId);
  }

  private bossHistoryDuring(start: number, end: number): TrackedBuffEvent[] {
    let bestHistory: TrackedBuffEvent[] = [];
    let bestUptime = 0;

    for (const enemy of Object.values(this.enemies.getEntities())) {
      if (enemy.subType !== 'Boss') {
        continue;
      }
      const history = clipHistory(
        enemy.getBuffHistory(SPELLS.UNSTABLE_AFFLICTION.id, this.owner.playerId),
        start,
        end,
      );
      const uptime = history.reduce((sum, debuff) => sum + ((debuff.end ?? end) - debuff.start), 0);
      if (uptime > bestUptime) {
        bestUptime = uptime;
        bestHistory = history;
      }
    }

    return bestHistory;
  }

  get bossHistories(): {
    name: string;
    history: TrackedBuffEvent[];
    start: number;
    end: number;
  }[] {
    const { start_time: fightStart, end_time: fightEnd, dungeonPulls } = this.owner.fight;

    if (isMythicPlus(this.owner.fight)) {
      return (dungeonPulls ?? [])
        .filter((pull) => pull.boss > 0)
        .filter((pull) => pull.start_time < fightEnd && pull.end_time > fightStart)
        .map((pull) => ({
          name: pull.name,
          history: this.bossHistoryDuring(pull.start_time, pull.end_time),
          start: pull.start_time,
          end: pull.end_time,
        }));
    }

    return Object.values(this.enemies.getEntities())
      .filter((enemy) => enemy.subType === 'Boss')
      .map((enemy) => ({
        name: enemy.name,
        history: enemy.getBuffHistory(SPELLS.UNSTABLE_AFFLICTION.id, this.owner.playerId),
        start: fightStart,
        end: fightEnd,
      }))
      .filter(({ history }) => history.length > 0);
  }

  maxObservedStacks(history: TrackedBuffEvent[]): number {
    const stacks = history.flatMap((debuff) => debuff.stackHistory.map((e) => e.stacks));
    return Math.max(1, ...stacks);
  }
}

export default UnstableAffliction;
