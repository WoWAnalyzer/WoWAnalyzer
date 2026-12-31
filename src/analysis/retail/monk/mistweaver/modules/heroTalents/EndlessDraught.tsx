import { formatNumber, formatPercentage } from 'common/format';
import SPELLS from 'common/SPELLS';
import Spell from 'common/SPELLS/Spell';
import { Talent } from 'common/TALENTS/types';
import { TALENTS_MONK } from 'common/TALENTS';
import { SpellLink } from 'interface';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, {
  ApplyBuffEvent,
  CastEvent,
  HasRelatedEvent,
  HealEvent,
  RefreshBuffEvent,
} from 'parser/core/Events';
import { calculateEffectiveHealing } from 'parser/core/EventCalculateLib';
import Statistic from 'parser/ui/Statistic';
import TalentSpellText from 'parser/ui/TalentSpellText';
import ItemHealingDone from 'parser/ui/ItemHealingDone';
import STATISTIC_CATEGORY from 'parser/ui/STATISTIC_CATEGORY';
import STATISTIC_ORDER from 'parser/ui/STATISTIC_ORDER';
import HotTrackerMW from '../core/HotTrackerMW';
import { PANDEMIC_EXTRA, Tracker } from 'parser/shared/modules/HotTracker';
import {
  ENDLESS_DRAUGHT_AT_MULTIPLIER,
  ENDLESS_DRAUGHT_ENV_INSTANT_INCREASE,
  ENDLESS_DRAUGHT_REM_EXTRA_DURATION,
  getCurrentRSKTalent,
  getTftRemExtraDuration,
  LOTUS_INFUSION_DURATION,
  REM_BASE_DURATION,
} from '../../constants';
import {
  CAST_BUFFER_MS,
  ENDLESS_DRAUGHT_AT,
} from '../../normalizers/EventLinks/EventLinkConstants';

interface TftRemCast {
  timestamp: number;
  targetID: number;
  // pandemic duration carried over from a rem already on the target
  carry: number;
}

class EndlessDraught extends Analyzer.withDependencies({
  hotTracker: HotTrackerMW,
}) {
  talent = TALENTS_MONK.ENDLESS_DRAUGHT_TALENT;
  envHealing = 0;
  remHealing = 0;
  rskHealing = 0;
  tftRemDuration: number;
  private lastTftRemoval = Number.MIN_SAFE_INTEGER;
  private pendingTftRem: TftRemCast | null = null;
  // end of endless draught's 10s on each thunder focus tea rem, follows the hot when it bounces
  private extraWindowEnds = new WeakMap<Tracker, number>();

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(this.talent);
    this.tftRemDuration =
      REM_BASE_DURATION +
      (this.selectedCombatant.hasTalent(TALENTS_MONK.LOTUS_INFUSION_TALENT)
        ? LOTUS_INFUSION_DURATION
        : 0) +
      getTftRemExtraDuration(this.selectedCombatant);

    this.addEventListener(
      Events.removebuff.to(SELECTED_PLAYER).spell(TALENTS_MONK.THUNDER_FOCUS_TEA_TALENT),
      this.onTftRemoval,
    );
    this.addEventListener(
      Events.removebuffstack.to(SELECTED_PLAYER).spell(TALENTS_MONK.THUNDER_FOCUS_TEA_TALENT),
      this.onTftRemoval,
    );
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(SPELLS.RENEWING_MIST_CAST),
      this.onRemCast,
    );
    this.addEventListener(
      Events.applybuff.by(SELECTED_PLAYER).spell(SPELLS.RENEWING_MIST_HEAL),
      this.onRemApply,
    );
    this.addEventListener(
      Events.refreshbuff.by(SELECTED_PLAYER).spell(SPELLS.RENEWING_MIST_HEAL),
      this.onRemApply,
    );

    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.ENVELOPING_MIST_TFT),
      this.onEnvInstant,
    );
    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell(SPELLS.RENEWING_MIST_HEAL),
      this.onRemHeal,
    );
    this.addEventListener(
      Events.heal.by(SELECTED_PLAYER).spell([SPELLS.AT_HEAL, SPELLS.AT_CRIT_HEAL]),
      this.onAncientTeachings,
    );
  }

  private onEnvInstant(event: HealEvent) {
    this.envHealing += calculateEffectiveHealing(event, ENDLESS_DRAUGHT_ENV_INSTANT_INCREASE);
  }

  private onTftRemoval(event: { timestamp: number }) {
    this.lastTftRemoval = event.timestamp;
  }

  // a rem cast consumes thunder focus tea, which can drop just before or after the cast
  private onRemCast(event: CastEvent) {
    const empowered =
      this.selectedCombatant.hasBuff(TALENTS_MONK.THUNDER_FOCUS_TEA_TALENT.id) ||
      event.timestamp - this.lastTftRemoval <= CAST_BUFFER_MS;
    if (!empowered || event.targetID === undefined) {
      this.pendingTftRem = null;
      return;
    }

    const existing = this.deps.hotTracker.hots[event.targetID]?.[SPELLS.RENEWING_MIST_HEAL.id];
    const remaining = existing ? Math.max(0, existing.end - event.timestamp) : 0;
    this.pendingTftRem = {
      timestamp: event.timestamp,
      targetID: event.targetID,
      carry: Math.min(remaining, this.tftRemDuration * PANDEMIC_EXTRA),
    };
  }

  private onRemApply(event: ApplyBuffEvent | RefreshBuffEvent) {
    const cast = this.pendingTftRem;
    if (
      !cast ||
      event.targetID !== cast.targetID ||
      event.timestamp - cast.timestamp > CAST_BUFFER_MS
    ) {
      return;
    }

    const hot = this.deps.hotTracker.hots[event.targetID]?.[SPELLS.RENEWING_MIST_HEAL.id];
    if (hot) {
      this.extraWindowEnds.set(hot, cast.timestamp + cast.carry + this.tftRemDuration);
    }
    this.pendingTftRem = null;
  }

  // endless draught's 10s is the end of the thunder focus tea rem, before any rising mist extensions
  private onRemHeal(event: HealEvent) {
    const hot = this.deps.hotTracker.hots[event.targetID]?.[event.ability.guid];
    const windowEnd = hot && this.extraWindowEnds.get(hot);
    if (windowEnd === undefined) return;

    const windowStart = windowEnd - ENDLESS_DRAUGHT_REM_EXTRA_DURATION;
    if (event.timestamp > windowStart && event.timestamp <= windowEnd) {
      this.remHealing += event.amount + (event.absorbed || 0);
    }
  }

  private onAncientTeachings(event: HealEvent) {
    if (!HasRelatedEvent(event, ENDLESS_DRAUGHT_AT)) return;

    this.rskHealing += calculateEffectiveHealing(event, ENDLESS_DRAUGHT_AT_MULTIPLIER - 1);
  }

  get healing() {
    return this.envHealing + this.remHealing + this.rskHealing;
  }

  private breakdownLine(spell: Spell | Talent, amount: number) {
    return (
      <li>
        <SpellLink spell={spell} />: {formatNumber(amount)} (
        {formatPercentage(this.owner.getPercentageOfTotalHealingDone(amount))}%)
      </li>
    );
  }

  statistic() {
    return (
      <Statistic
        position={STATISTIC_ORDER.CORE(1)}
        size="flexible"
        category={STATISTIC_CATEGORY.HERO_TALENTS}
        tooltip={
          <>
            Additional healing from empowered{' '}
            <SpellLink spell={TALENTS_MONK.THUNDER_FOCUS_TEA_TALENT} /> spells:
            <ul>
              {this.breakdownLine(TALENTS_MONK.ENVELOPING_MIST_TALENT, this.envHealing)}
              {this.breakdownLine(SPELLS.RENEWING_MIST_CAST, this.remHealing)}
              {this.breakdownLine(getCurrentRSKTalent(this.selectedCombatant), this.rskHealing)}
            </ul>
          </>
        }
      >
        <TalentSpellText talent={this.talent}>
          <ItemHealingDone amount={this.healing} />
        </TalentSpellText>
      </Statistic>
    );
  }
}

export default EndlessDraught;
