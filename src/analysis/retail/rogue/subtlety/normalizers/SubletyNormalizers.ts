import { createEventLinks, link } from 'analysis/retail/mage/shared/helpers/castLinkHelpers';
import { Options } from 'parser/core/Module';
import { EventType, GetRelatedEvent } from 'parser/core/Events';
import EventLinkNormalizer from 'parser/core/EventLinkNormalizer';
import SPELLS from 'common/SPELLS/rogue';
import TALENTS from 'common/TALENTS/rogue';
import { CustomType } from './CustomType';

const EVENT_LINKS = createEventLinks({
  spell: TALENTS.SHADOW_BLADES_TALENT.id,
  parentType: EventType.Cast,
  links: [
    link(EventType.RemoveBuff, { forwardBuffer: 21000, maxLinks: 1, anyTarget: true }),
    {
      relation: CustomType.SHADOW_DANCE_CASTS,
      type: EventType.Cast,
      id: SPELLS.SHADOW_DANCE.id,
      forwardBuffer: 21000,
      // Casting Blades a bit late because of human error is fine,
      // macro'ing it would lead to more issues than solve,
      // so adding a buffer for human error.
      backwardBuffer: 1500,
      condition: (linkingEvent, referencedEvent) => {
        const debuffEnd = GetRelatedEvent(linkingEvent, EventType.RemoveBuff);
        return debuffEnd ? referencedEvent.timestamp < debuffEnd.timestamp : false;
      },
    },
    {
      relation: CustomType.SECRET_TECHNIQUE_CASTS,
      type: EventType.Cast,
      id: SPELLS.SECRET_TECHNIQUE.id,
      anyTarget: true,
      forwardBuffer: 21000,
      // Same buffer as Shadow Dance: a Secret Technique macroed into a Dance pressed just before
      // Shadow Blades still belongs to this Shadow Blades.
      backwardBuffer: 1500,
      condition: (linkingEvent, referencedEvent) => {
        const debuffEnd = GetRelatedEvent(linkingEvent, EventType.RemoveBuff);
        return debuffEnd ? referencedEvent.timestamp < debuffEnd.timestamp : false;
      },
    },
  ],
});

/**
 * Links the damage events for spells to their cast event. This allows for more
 * easily accessing the related events in spec modules instead of looking at the
 * events separately.
 */
class SubletyNormalizer extends EventLinkNormalizer {
  combatant = this.owner.selectedCombatant;
  constructor(options: Options) {
    super(options, EVENT_LINKS);
  }
}

export default SubletyNormalizer;
