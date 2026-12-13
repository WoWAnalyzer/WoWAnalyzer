import SPELLS from 'common/SPELLS';
import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { ApplyBuffEvent, CastEvent, RefreshBuffEvent } from 'parser/core/Events';
import { TALENTS_PALADIN } from 'common/TALENTS';
import { TIERS } from 'game/TIERS';
import { HolyPowerTracker } from 'analysis/retail/paladin/shared';
import { getDivineStormHitCount } from 'analysis/retail/paladin/retribution/normalizers/DivineStormNormalizer';
import { addInefficientCastReason } from 'parser/core/EventMetaLib';
import Enemies from 'parser/shared/modules/Enemies';
import SpellUsable from 'parser/shared/modules/SpellUsable';

// 20-second window to cast Hammer of Light after Wake of Ashes
const WAKE_OF_ASHES_HOL_WINDOW_MS = 20000;

// Light's Deliverance Time Remaining is low threshold
const LIGHTS_DELIVERANCE_LOW_TIME_LEFT_MS = 3000;

// Undisputed Ruling Buff last for 6-seconds
//const UNDISPUTED_RULING_DURATION = 6000;

// Execution Sentence Duration
const EXECUTION_SENTENCE_DURATION_MS = 10000;

// Avenging Wrath Duration parameters
const AVENGING_WRATH_BASE_DURATION_MS = 20000;
const RADIANT_GLORY_BASE_DURATION_MS = 8000;
const INSTRUMENT_OF_RETRIBUTION_DURATION_MS = 9000;
const DIVINE_WRATH_EXTENSION_MS = [0, 3000, 4000];
const avengingWrathBuffs = [TALENTS_PALADIN.AVENGING_WRATH_TALENT, SPELLS.AVENGING_WRATH_BUFF];

class SpenderUsage extends Analyzer {
  static dependencies = {
    holyPowerTracker: HolyPowerTracker,
    enemies: Enemies,
    spellUsable: SpellUsable,
  };
  protected holyPowerTracker!: HolyPowerTracker;
  protected enemies!: Enemies;
  protected spellUsable!: SpellUsable;

  // Current ending time stamp for any Avenging Wrath buff, 0 when no buff is present
  private wingsEndTimestamp = 0;

  // Trackers for Good vs. Bad Casts of Divine Storm
  goodDivineStorm = 0;
  badDivineStorm = 0;
  // Reasons a Divine Storm cast was rated as bad
  badDivineStorm_SingleTarget = 0;
  badDivineStorm_ZeroHits = 0;
  badDivineStorm_HammerOfLightAvail = 0;
  badDivineStorm_FinalVerdict4pBuff = 0;

  // TODO: Future fields for Final Verdict casts
  goodFinalVerdict = 0;
  badFinalVerdict = 0;
  // TODO: Add reasons for a bad Final Verdict cast

  // Window Tracker for HoL casts
  hammerOfLightWindowEnd = 0;

  // Duration Tracker for Undisputed Ruling Buff
  undisputedRulingBuffEnd = 0;

  hasMid2FourPiece: boolean = this.selectedCombatant.has4PieceByTier(TIERS.MID2);
  isTemplar: boolean = this.selectedCombatant.hasTalent(TALENTS_PALADIN.LIGHTS_GUIDANCE_TALENT);

  hasRadiantGlory = this.selectedCombatant.hasTalent(TALENTS_PALADIN.RADIANT_GLORY_TALENT);
  wingsCooldownSpellId = this.hasRadiantGlory
    ? TALENTS_PALADIN.WAKE_OF_ASHES_TALENT.id
    : TALENTS_PALADIN.AVENGING_WRATH_TALENT.id;

  // Base Avenging Wrath duration
  divineWrathRank = this.selectedCombatant.getTalentRank(TALENTS_PALADIN.DIVINE_WRATH_TALENT);
  avengingWrathDuration =
    (this.hasRadiantGlory ? RADIANT_GLORY_BASE_DURATION_MS : AVENGING_WRATH_BASE_DURATION_MS) +
    DIVINE_WRATH_EXTENSION_MS[this.divineWrathRank];

  constructor(options: Options) {
    super(options);
    this.active = this.selectedCombatant.hasTalent(TALENTS_PALADIN.DIVINE_STORM_TALENT);

    if (!this.active) {
      return;
    }

    // Avenging Wrath Listeners
    if (this.selectedCombatant.hasTalent(TALENTS_PALADIN.AVENGING_WRATH_TALENT)) {
      if (!this.hasRadiantGlory) {
        // Avenging Wrath Cast
        this.addEventListener(
          Events.cast.by(SELECTED_PLAYER).spell(TALENTS_PALADIN.AVENGING_WRATH_TALENT),
          this.onAvengingWrathCast,
        );
      }
      // Wake of Ashes Cast
      this.addEventListener(
        Events.applybuff.by(SELECTED_PLAYER).spell(avengingWrathBuffs),
        this.onAvengingWrathBuff,
      );
      // Refresh Via Instrument of Retribution
      this.addEventListener(
        Events.refreshbuff.to(SELECTED_PLAYER).spell(avengingWrathBuffs),
        this.onAvengingWrathBuff,
      );
      // Removal
      this.addEventListener(
        Events.removebuff.by(SELECTED_PLAYER).spell(avengingWrathBuffs),
        this.onAvengingWrathRemove,
      );
    }

    // Listener for all DivineStorm casts by the player
    this.addEventListener(
      Events.cast.by(SELECTED_PLAYER).spell(TALENTS_PALADIN.DIVINE_STORM_TALENT),
      this.onDivineStormCast,
    );

    // Create Windows for Wake of Ashes cast to determine if the player had a Hammer of Light cast
    // avaialbe.
    if (this.isTemplar) {
      // Starts 20-second windows for HoL cast when Wake of Ashes is Cast
      this.addEventListener(
        Events.cast.by(SELECTED_PLAYER).spell(TALENTS_PALADIN.WAKE_OF_ASHES_TALENT),
        this.onWakeOfAshesCast,
      );
      this.addEventListener(
        Events.cast.by(SELECTED_PLAYER).spell(SPELLS.HAMMER_OF_LIGHT),
        this.onHammerOfLightCast,
      );
    }
  }

  // Gets remaining duration on Execution Sentence
  private getExecutionSentenceRemainingMs(timestamp: number): number | null {
    for (const enemy of Object.values(this.enemies.getEntities())) {
      const debuff = enemy.getOwnBuff(TALENTS_PALADIN.EXECUTION_SENTENCE_TALENT);
      if (debuff) {
        const lastApplied = debuff.refreshHistory.at(-1) ?? debuff.start;
        return lastApplied + EXECUTION_SENTENCE_DURATION_MS - timestamp;
      }
    }
    return null;
  }

  private getAvengingWrathBuff(timestamp: number) {
    return (
      this.selectedCombatant.getBuff(TALENTS_PALADIN.AVENGING_WRATH_TALENT, timestamp, 100) ??
      this.selectedCombatant.getBuff(SPELLS.AVENGING_WRATH_BUFF, timestamp, 100)
    );
  }

  // Logic for Determinng if the player could have cast Hammer of Light instead and if that was the right decision
  private shouldCastHammerOfLight(event: CastEvent): boolean {
    // TODO: Add logic for determining if target or available targets will all die soon.
    if (!this.isTemplar) {
      return false;
    }
    // Guides generally recommend not waiting to cast a Hammer of Light after Wake of Ashes, I think this can probably be optimized further as I believe
    // it is to avoid wasting Divine Arbiter buff stacks. But going with guide logic for now.
    if (event.timestamp <= this.hammerOfLightWindowEnd) {
      // In Wake of Ashes HoL window, does player have holy power or a divine purpose proc
      if (
        (this.holyPowerTracker.getResource(event)?.amount ?? 0) >= 3 ||
        this.selectedCombatant.hasBuff(SPELLS.DIVINE_PURPOSE_BUFF_RET.id, event.timestamp, 100)
      ) {
        return true;
      } else {
        return false;
      }
    }
    // Free cast via consuming the Divine Arbiter stacks
    // This version of the buff should be casts in the following conditions according to current guides
    // 1. Avenging Wrather and Executioner's Sentence is up and either will soon expire
    // 2. Undisputed Ruling Buff not present and Avenging Wraht will not be up in the next 5-seconds
    // 3. Proc will expire soon
    // Below logic currently has a few assumptions to make things simpler.
    // - Player didn't cast Execution Sentence outside of a Avenging Wrath Buff
    if (
      this.selectedCombatant.hasBuff(
        SPELLS.LIGHTS_DELIVERANCE_FREE_CAST_BUFF.id,
        event.timestamp,
        100,
      )
    ) {
      const lightsDeliveranceBuff = this.selectedCombatant.getBuff(
        SPELLS.LIGHTS_DELIVERANCE_FREE_CAST_BUFF.id,
      );
      // Figure out how much time is left on the current Lights Deliverance proc
      if (lightsDeliveranceBuff) {
        const lastAppliedLD =
          lightsDeliveranceBuff.refreshHistory.at(-1) ?? lightsDeliveranceBuff.start;
        const lightsDeliveranceDurationLeft =
          lastAppliedLD + WAKE_OF_ASHES_HOL_WINDOW_MS - event.timestamp;
        // Should cast it regardless if the Light's Deliverance buff is about to expire.
        if (lightsDeliveranceDurationLeft < LIGHTS_DELIVERANCE_LOW_TIME_LEFT_MS) {
          return true;
        } else {
          // If the player has enough time left to cast Hammer of Light via Light's Deliverance we enter the next step of logic.
          const executionSentenceRemainingMs = this.getExecutionSentenceRemainingMs(
            event.timestamp,
          );
          const isExecutionSentenceEndindSoon =
            executionSentenceRemainingMs !== null && executionSentenceRemainingMs <= 3000;
          // Should cast if Execution Sentence is about to expire in the next 3-seconds
          if (isExecutionSentenceEndindSoon) {
            return true;
          }
          // Should cast if Avenging Wrath buff is present, but ending soon.
          const avengingWrathBuff = this.getAvengingWrathBuff(event.timestamp);
          const avengingWrathCooldownRemaining = this.spellUsable.cooldownRemaining(
            this.wingsCooldownSpellId,
            event.timestamp,
          );
          const undisputed_ruling_buff = this.selectedCombatant.getBuff(
            SPELLS.UNDISPUTED_RULING_BUFF.id,
          );
          // Avenging Wrath is present via either Radiant Glory or normal wings
          if (avengingWrathBuff) {
            const wingsRemainingMs = this.wingsEndTimestamp - event.timestamp;
            if (wingsRemainingMs <= 3000) {
              return true;
            } else if (undisputed_ruling_buff) {
              return false;
            }
          } else {
            if (this.hasRadiantGlory) {
              if (undisputed_ruling_buff) {
                // Send HoL based on remaining cooldown on Wake of Ashes
                const wakeOfAshesCooldownRemaining = this.spellUsable.cooldownRemaining(
                  TALENTS_PALADIN.WAKE_OF_ASHES_TALENT.id,
                  event.timestamp,
                );
                // 5-second grace period between HoL and next Wake of Ashes
                if (wakeOfAshesCooldownRemaining <= 5000) {
                  return true;
                } else {
                  return false;
                }
              } else {
                return true;
              }
            } else {
              if (undisputed_ruling_buff) {
                return false;
              } else if (avengingWrathCooldownRemaining >= lightsDeliveranceDurationLeft + 1000) {
                // Avenging Wrath not up soon, use HoL
                return true;
              } else {
                // Save for upcoming Avenging Wrath CD
                return false;
              }
            }
          }
        }
      }
    }
    return false;
  }

  onDivineStormCast(event: CastEvent) {
    const targetsHit = getDivineStormHitCount(event);
    if (this.shouldCastHammerOfLight(event)) {
      this.badDivineStorm_HammerOfLightAvail++;
      this.badDivineStorm++;
      addInefficientCastReason(
        event,
        'Cast Divine Storm when player should have cast Hammer of Light.',
      );
    } else if (targetsHit >= 1) {
      if (
        this.hasMid2FourPiece &&
        this.selectedCombatant.hasBuff(
          SPELLS.DIVINE_ARBITER_FINAL_VERDICT_BUFF.id,
          event.timestamp,
          100,
        )
      ) {
        // Bad Cast due to Midnight S2 Tier 4p Final Verdict Divine Arbiter Buf
        this.badDivineStorm_FinalVerdict4pBuff++;
        this.badDivineStorm++;
        addInefficientCastReason(
          event,
          'Cast Divine Storm when Midnight S2 4P buff was active for Final Verdict',
        );
      } else if (
        targetsHit >= 2 ||
        this.selectedCombatant.hasBuff(
          SPELLS.DIVINE_ARBITER_DIVINE_STORM_BUFF.id,
          event.timestamp,
          100,
        )
      ) {
        // Hit at least 2 targets OR 1+ targets with Midnight S2 4p Divine Storm Buff
        this.goodDivineStorm++;
      } else {
        // Divine Storm cast with no tier buff and only hit 1 target
        this.badDivineStorm_SingleTarget++;
        this.badDivineStorm++;
        addInefficientCastReason(event, 'Cast Divine Storm in single target without buff.');
      }
    } else {
      // Divine Storm that hit Zero targets
      this.badDivineStorm_ZeroHits++;
      this.badDivineStorm++;
      addInefficientCastReason(event, 'Cast Divine Storm and hit zero targets.');
    }
  }

  onWakeOfAshesCast(event: CastEvent) {
    this.hammerOfLightWindowEnd = event.timestamp + WAKE_OF_ASHES_HOL_WINDOW_MS;
  }

  onHammerOfLightCast(event: CastEvent) {
    // Check if this Hammer of Light cast was from a Wake of Ashes window
    if (this.hammerOfLightWindowEnd >= event.timestamp) {
      this.hammerOfLightWindowEnd = 0; // Reset Window to 0
    }
  }

  onAvengingWrathCast(event: CastEvent) {
    this.wingsEndTimestamp = Math.max(
      this.wingsEndTimestamp,
      event.timestamp + this.avengingWrathDuration,
    );
  }

  onAvengingWrathBuff(event: ApplyBuffEvent | RefreshBuffEvent) {
    this.wingsEndTimestamp = Math.max(
      this.wingsEndTimestamp,
      event.timestamp + INSTRUMENT_OF_RETRIBUTION_DURATION_MS,
    );
  }

  onAvengingWrathRemove() {
    this.wingsEndTimestamp = 0;
  }
}

export default SpenderUsage;
