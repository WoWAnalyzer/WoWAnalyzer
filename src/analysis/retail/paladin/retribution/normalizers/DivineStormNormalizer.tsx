import SPELLS from 'common/SPELLS';
import { TALENTS_PALADIN } from 'common/TALENTS';
import { Options } from 'parser/core/Analyzer';
import EventLinkNormalizer, { EventLink } from 'parser/core/EventLinkNormalizer';
import { CastEvent, DamageEvent, EventType, GetRelatedEvents } from 'parser/core/Events';
import { encodeEventTargetString } from 'parser/shared/modules/Enemies';
const DIVINE_STORM_DAMAGE_BUFFER = 500;

const DIVINE_STORM_DAMAGE = 'DivineStormDamage';

const EVENT_LINKS: EventLink[] = [
  {
    linkRelation: DIVINE_STORM_DAMAGE,
    referencedEventId: [SPELLS.DIVINE_STORM_DAMAGE.id],
    referencedEventType: EventType.Damage,
    linkingEventId: TALENTS_PALADIN.DIVINE_STORM_TALENT.id,
    linkingEventType: EventType.Cast,
    forwardBufferMs: DIVINE_STORM_DAMAGE_BUFFER,
    anyTarget: true,
  },
];

class DivineStormNormalizer extends EventLinkNormalizer {
  constructor(options: Options) {
    super(options, EVENT_LINKS);
  }
}

// Links Divine Storm casts with Divine Storm Damage events which are likely from this cast.
export function getDivineStormDamage(event: CastEvent): DamageEvent[] {
  return GetRelatedEvents<DamageEvent>(
    event,
    DIVINE_STORM_DAMAGE,
    (e): e is DamageEvent => e.type === EventType.Damage,
  );
}

// Counts the number of targts the Divine Storm cast hit.
export function getDivineStormHitCount(event: CastEvent): number {
  const damageEvents: DamageEvent[] = getDivineStormDamage(event);
  // Counts Unique Targets
  const uniqueDamageEventTargets: number = new Set(
    damageEvents.map((e) => encodeEventTargetString(e)),
  ).size;
  return uniqueDamageEventTargets;
}

export default DivineStormNormalizer;
