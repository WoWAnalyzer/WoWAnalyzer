import BaseHotJS, {
  HEART_BUFFS,
} from 'analysis/retail/monk/shared/hero/ConduitOfTheCelestials/talents/HeartOfTheJadeSerpent';
import { MISTWEAVER_HEART_SPELLS } from 'analysis/retail/monk/shared/hero/ConduitOfTheCelestials/constants';
import SPELLS from 'common/SPELLS';
import { TALENTS_MONK } from 'common/TALENTS';
import { formatDuration, formatPercentage } from 'common/format';
import { maybeGetTalentOrSpell } from 'common/maybeGetTalentOrSpell';
import { SpellLink } from 'interface';
import { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, {
  ApplyBuffEvent,
  CastEvent,
  FightEndEvent,
  RemoveBuffEvent,
  UpdateSpellUsableEvent,
  UpdateSpellUsableType,
} from 'parser/core/Events';
import Abilities from 'parser/core/modules/Abilities';
import SpellUsable from 'parser/shared/modules/SpellUsable';
import TalentAggregateBars, { TalentAggregateBarSpec } from 'parser/ui/TalentAggregateStatistic';
import TalentAggregateStatisticContainer from 'parser/ui/TalentAggregateStatisticContainer';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import {
  HEART_OF_THE_JADE_SERPENT_AVATAR_DURATION,
  HEART_OF_THE_JADE_SERPENT_DURATION,
  HEART_OF_THE_JADE_SERPENT_UNITY_DURATION,
  ID_TO_SPELL_COLOR,
} from '../../constants';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import { CAST_BUFFER_MS } from '../../normalizers/EventLinks/EventLinkConstants';

// the heart buff lands on the same timestamp as the unity within fade, in either order
const UNITY_MATCH_MS = 500;

type HeartSource = 'tft' | 'unity' | 'avatar';

const HEART_SOURCE_DURATION: Record<HeartSource, number> = {
  tft: HEART_OF_THE_JADE_SERPENT_DURATION,
  unity: HEART_OF_THE_JADE_SERPENT_UNITY_DURATION,
  avatar: HEART_OF_THE_JADE_SERPENT_AVATAR_DURATION,
};

interface HeartExtension {
  timestamp: number;
  source: HeartSource;
  // only the first application is logged, extensions have no refresh event
  logged: boolean;
}

interface CooldownSegment {
  spellId: number;
  start: number;
  end: number;
}

class HeartOfTheJadeSerpent extends BaseHotJS {
  static override dependencies = {
    ...BaseHotJS.dependencies,
    abilities: Abilities,
  };

  declare protected abilities: Abilities;
  declare protected spellUsable: SpellUsable;

  talent = TALENTS_MONK.HEART_OF_THE_JADE_SERPENT_TALENT;
  private inWindow = false;
  private windowStart = 0;
  private windowExtraCdrMs = new Map<number, number>();
  private activeSegments = new Map<number, number>();
  private totalExtraCdrMs = new Map<number, number>();
  private totalWastedCdrMs = new Map<number, number>();
  private totalWindowUptimeMs = 0;
  private readonly heartSpellIds: number[];
  // each source appends its duration to the buff, so unity owns the time it added at the end
  private windowExtensions: HeartExtension[] = [];
  private windowSegments: CooldownSegment[] = [];
  private unityExtraCdrMs = new Map<number, number>();
  private lastTftCast = Number.MIN_SAFE_INTEGER;
  private lastUnity = Number.MIN_SAFE_INTEGER;
  // vivify and sheilun's gift casts during the buff, any of which may have procced yu'lon's avatar
  private windowAvatarCandidates: number[] = [];

  constructor(options: Options) {
    super(options);

    this.heartSpellIds = MISTWEAVER_HEART_SPELLS(
      this.selectedCombatant.hasTalent(TALENTS_MONK.RUSHING_WIND_KICK_MISTWEAVER_TALENT),
    );

    this.addEventListener(
      Events.applybuff.by(SELECTED_PLAYER).spell(HEART_BUFFS),
      this.onWindowApply,
    );
    this.addEventListener(
      Events.removebuff.by(SELECTED_PLAYER).spell(HEART_BUFFS),
      this.onWindowRemove,
    );
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(TALENTS_MONK.THUNDER_FOCUS_TEA_TALENT),
      this.onTftCast,
    );
    this.addEventListener(
      Events.removebuff.to(SELECTED_PLAYER).spell(SPELLS.UNITY_WITHIN_BUFF),
      this.onUnity,
    );
    if (this.selectedCombatant.hasTalent(TALENTS_MONK.YULONS_AVATAR_TALENT)) {
      this.addEventListener(
        Events.cast.by(SELECTED_PLAYER).spell([SPELLS.VIVIFY, TALENTS_MONK.SHEILUNS_GIFT_TALENT]),
        this.onAvatarCandidate,
      );
    }
    this.addEventListener(Events.cast.by(SELECTED_PLAYER), this.onCast);
    this.addEventListener(Events.UpdateSpellUsable, this.onUpdateSpellUsable);
    this.addEventListener(Events.fightend, this.onFightEnd);
  }

  // an application with no unity or thunder focus tea next to it is yu'lon's avatar
  private onWindowApply(event: ApplyBuffEvent) {
    let source: HeartSource = 'avatar';
    if (event.timestamp - this.lastUnity <= UNITY_MATCH_MS) {
      source = 'unity';
    } else if (event.timestamp - this.lastTftCast <= CAST_BUFFER_MS) {
      source = 'tft';
    }
    this.startWindow(event.timestamp);
    this.windowExtensions.push({ timestamp: event.timestamp, source, logged: true });
  }

  private onTftCast(event: CastEvent) {
    this.lastTftCast = event.timestamp;
    this.addSourceEvent(event.timestamp, 'tft', CAST_BUFFER_MS);
  }

  private onUnity(event: RemoveBuffEvent) {
    this.lastUnity = event.timestamp;
    this.addSourceEvent(event.timestamp, 'unity', UNITY_MATCH_MS);
  }

  // extensions have no refresh event, so a source firing while the buff is up extends it.
  // if the application it caused was logged just before, label that instead
  private addSourceEvent(timestamp: number, source: HeartSource, matchMs: number) {
    const last = this.windowExtensions.at(-1);
    if (last?.logged && timestamp - last.timestamp <= matchMs) {
      last.source = source;
      return;
    }
    if (this.inWindow) {
      this.windowExtensions.push({ timestamp, source, logged: false });
    }
  }

  // the cast that applied the buff is already its first extension
  private onAvatarCandidate(event: CastEvent) {
    if (!this.inWindow || event.timestamp - this.windowStart <= CAST_BUFFER_MS) return;

    this.windowAvatarCandidates.push(event.timestamp);
  }

  // the buff is still up at fight end, so its full duration is unknown
  private onFightEnd(event: FightEndEvent) {
    if (!this.inWindow) return;

    this.flushSegments(event.timestamp, false);
    this.inWindow = false;
  }

  private onWindowRemove(event: RemoveBuffEvent) {
    if (!this.inWindow) return;

    this.flushSegments(event.timestamp, true);
    this.inWindow = false;
  }

  private startWindow(timestamp: number) {
    this.windowStart = timestamp;
    this.inWindow = true;
    this.windowExtensions = [];
    this.windowSegments = [];
    this.windowAvatarCandidates = [];

    for (const spellId of this.heartSpellIds) {
      if (this.spellUsable.isOnCooldown(spellId)) {
        this.activeSegments.set(spellId, timestamp);
      }
    }
  }

  private onCast(event: CastEvent) {
    if (!this.inWindow || !this.heartSpellIds.includes(event.ability.guid)) return;

    if (this.activeSegments.has(event.ability.guid)) return;

    this.activeSegments.set(event.ability.guid, event.timestamp);
  }

  private onUpdateSpellUsable(event: UpdateSpellUsableEvent) {
    if (!this.inWindow || event.updateType !== UpdateSpellUsableType.EndCooldown) return;

    const spellId = event.ability.guid;
    const segStart = this.activeSegments.get(spellId);
    if (segStart !== undefined) {
      this.accumulate(spellId, segStart, event.timestamp);
      this.activeSegments.delete(spellId);
    }
  }

  private flushSegments(now: number, buffRemoved: boolean) {
    const windowDuration = now - this.windowStart;
    this.totalWindowUptimeMs += windowDuration;
    const possibleCdr = windowDuration * this.rateChange();

    for (const spellId of this.heartSpellIds) {
      const segStart = this.activeSegments.get(spellId);
      if (segStart !== undefined) {
        this.accumulate(spellId, segStart, now);
      }

      const windowCdr = this.windowExtraCdrMs.get(spellId) ?? 0;
      this.totalWastedCdrMs.set(
        spellId,
        (this.totalWastedCdrMs.get(spellId) ?? 0) + Math.max(0, possibleCdr - windowCdr),
      );
    }
    this.creditUnity(now, buffRemoved);
    this.activeSegments.clear();
    this.windowExtraCdrMs.clear();
  }

  private accumulate(spellId: number, start: number, end: number) {
    const extra = (end - start) * this.rateChange();
    this.totalExtraCdrMs.set(spellId, (this.totalExtraCdrMs.get(spellId) ?? 0) + extra);
    this.windowExtraCdrMs.set(spellId, (this.windowExtraCdrMs.get(spellId) ?? 0) + extra);
    this.windowSegments.push({ spellId, start, end });
  }

  private replayExtensions(extensions: HeartExtension[]): number {
    let expectedEnd = this.windowStart;
    for (const extension of extensions) {
      expectedEnd =
        Math.max(expectedEnd, extension.timestamp) + HEART_SOURCE_DURATION[extension.source];
    }
    return expectedEnd;
  }

  // any time the buff lasted past the known sources is yu'lon's avatar, in 4s steps.
  // it procs about once a minute, so place it on the earliest candidate casts
  private inferAvatarExtensions(windowEnd: number): HeartExtension[] {
    const shortfall = windowEnd - this.replayExtensions(this.windowExtensions);
    const procs = Math.min(
      Math.max(0, Math.round(shortfall / HEART_OF_THE_JADE_SERPENT_AVATAR_DURATION)),
      this.windowAvatarCandidates.length,
    );
    return this.windowAvatarCandidates
      .slice(0, procs)
      .map((timestamp) => ({ timestamp, source: 'avatar' as const, logged: false }));
  }

  // replay the extensions to find the stretch unity added, then credit cooldowns ticking in it
  private creditUnity(windowEnd: number, buffRemoved: boolean) {
    const extensions = [
      ...this.windowExtensions,
      ...(buffRemoved ? this.inferAvatarExtensions(windowEnd) : []),
    ].sort((a, b) => a.timestamp - b.timestamp);

    let expectedEnd = this.windowStart;
    const unityRanges: Array<[number, number]> = [];
    for (const extension of extensions) {
      const from = Math.max(expectedEnd, extension.timestamp);
      expectedEnd = from + HEART_SOURCE_DURATION[extension.source];
      if (extension.source === 'unity') {
        unityRanges.push([from, Math.min(expectedEnd, windowEnd)]);
      }
    }

    for (const segment of this.windowSegments) {
      for (const [start, end] of unityRanges) {
        const overlap = Math.min(segment.end, end) - Math.max(segment.start, start);
        if (overlap <= 0) continue;
        this.unityExtraCdrMs.set(
          segment.spellId,
          (this.unityExtraCdrMs.get(segment.spellId) ?? 0) + overlap * this.rateChange(),
        );
      }
    }
  }

  get uptime() {
    return this.totalWindowUptimeMs;
  }

  get unityExtraCasts(): number {
    return this.heartSpellIds.reduce(
      (sum, id) => sum + this.extraCasts(id, this.unityExtraCdrMs),
      0,
    );
  }

  private extraCasts(spellId: number, cdrMap = this.totalExtraCdrMs): number {
    const cdr = cdrMap.get(spellId) ?? 0;
    const baseCd = this.abilities.getExpectedCooldownDuration(spellId);
    if (!baseCd) {
      const ability = this.abilities.getAbility(spellId);
      throw new Error(`${ability?.name} ${spellId} has no cooldown, cannot calculate extra casts`);
    }
    return cdr / baseCd;
  }

  private get totalExtraCasts(): number {
    return this.heartSpellIds.reduce((sum, id) => sum + this.extraCasts(id), 0);
  }

  private get cdrTotals() {
    return this.heartSpellIds.flatMap((spellId) => {
      const spell = maybeGetTalentOrSpell(spellId);
      if (!spell) {
        return [];
      }
      return [
        {
          spellId,
          spell,
          extraCasts: this.extraCasts(spellId),
          cdrMs: this.totalExtraCdrMs.get(spellId) ?? 0,
          wastedMs: this.totalWastedCdrMs.get(spellId) ?? 0,
        },
      ];
    });
  }

  private buildBars(): TalentAggregateBarSpec[] {
    return this.cdrTotals.map(({ spellId, spell, extraCasts, cdrMs, wastedMs }) => {
      return {
        spell,
        amount: extraCasts,
        color: ID_TO_SPELL_COLOR[spellId],
        tooltip: (
          <>
            <div>
              <strong>{formatDuration(cdrMs)}</strong> of cooldown reduction on{' '}
              <SpellLink spell={spell} /> ≈ <strong>{extraCasts.toFixed(1)}</strong> extra casts
            </div>
            <div>
              <small>
                <SpellLink spell={spell} /> was available during{' '}
                <strong>{formatDuration(wastedMs)}</strong> of cooldown reduction
              </small>
            </div>
          </>
        ),
      } satisfies TalentAggregateBarSpec;
    });
  }

  statistic() {
    const uptimePct = formatPercentage(this.totalWindowUptimeMs / this.owner.fightDuration);
    const uptimeSec = (this.totalWindowUptimeMs / 1000).toFixed(1);
    return (
      <TalentAggregateStatisticContainer
        title={
          <>
            <SpellLink spell={TALENTS_MONK.HEART_OF_THE_JADE_SERPENT_TALENT} /> -{' '}
            <strong>{Math.floor(this.totalExtraCasts)}</strong> <small>extra casts</small>
          </>
        }
        footer={<>Estimated via cumulative cooldown reduction gained during the buff</>}
        smallFooter
        tooltip={
          <ul>
            <li>
              <SpellLink spell={TALENTS_MONK.HEART_OF_THE_JADE_SERPENT_TALENT} /> uptime:{' '}
              {uptimeSec}s ({uptimePct}%)
            </li>
            {this.cdrTotals.map(({ spellId, spell, extraCasts, cdrMs, wastedMs }) => (
              <li key={spellId}>
                <SpellLink spell={spell} />: {formatDuration(cdrMs)} of cooldown reduction,{' '}
                {formatDuration(wastedMs)} wasted, {extraCasts.toFixed(1)} extra casts
              </li>
            ))}
          </ul>
        }
        category={STATISTIC_CATEGORY.HERO_TALENTS}
        position={STATISTIC_ORDER.CORE(1)}
        wide
      >
        <TalentAggregateBars bars={this.buildBars()} wide />
      </TalentAggregateStatisticContainer>
    );
  }
}

export default HeartOfTheJadeSerpent;
