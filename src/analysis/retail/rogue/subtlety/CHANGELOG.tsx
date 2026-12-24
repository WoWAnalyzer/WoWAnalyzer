import { change, date } from 'common/changelog';
import { Earosselot, Lassitude } from 'CONTRIBUTORS';
import SHARED_CHANGELOG from 'analysis/retail/rogue/shared/CHANGELOG';
import TALENTS from 'common/TALENTS/rogue';
import { SpellLink } from 'interface';

export default [
  change(date(2026, 12, 16), <>Shadow Dance: GCDs used no longer counts a GCD that would start in the last 0.4 seconds of the Dance.</>, Lassitude),
  change(date(2026, 12, 16), <>Coup de Grace now has its 1.2 second GCD.</>, Lassitude),
  change(date(2026, 12, 16), <>Updated for 12.1.7.</>, Lassitude),
  change(date(2026, 12, 16), <>Shadow Blades: the Secret Technique check now passes if Secret Technique was cast during Shadow Blades, instead of relying on a simulated cooldown.</>, Lassitude),
  change(date(2026, 12, 16), <>Removed the Resource Use section.</>, Lassitude),
  change(date(2026, 12, 16), <>Shadow Dance: pressing Dance again before the previous one ends now counts as a new Dance, and a Dance with no end in the log closes when the next one starts.</>, Lassitude),
  change(date(2026, 12, 16), <>Shadow Dance: pre-pull Dances are no longer graded, and Dances with no finishers are listed as downtime Dances instead of being graded.</>, Lassitude),
  change(date(2026, 12, 11), <>Trickster: Shadow Dance cooldown alignment now checks whether Secret Technique was cast in the Dance; the second Dance in Shadow Blades is exempt.</>, Lassitude),
  change(date(2026, 12, 11), <>Trickster: removed the combo points on entry check for Shadow Dance.</>, Lassitude),
  change(date(2026, 12, 11), <>Shadow Blades now counts a Shadow Dance cast just before it toward its two Dances.</>, Lassitude),
  change(date(2026, 12, 5), <>Added <SpellLink spell={TALENTS.ANCIENT_ARTS_3_SUBTLETY_TALENT} /> check for Secret Technique and supercharged finishers (Trickster).</>, Lassitude),
  change(date(2026, 8, 23), <>Updating Shadow Dance analysis for Deathstalker and Trickster 12.1</>, Earosselot),
  change(date(2026, 8, 23), <>Added support for Deathstalker 12.1</>, Earosselot),
  change(date(2026, 8, 17), <>Add <SpellLink spell={TALENTS.GOREMAWS_BITE_TALENT} /> to the ability list</>, Earosselot),
  change(date(2026, 3, 23), <>Fix Shadow Blades Module</>, Earosselot),
  change(date(2026, 3, 23), <>Adding Shadow Dance Module</>, Earosselot),
  change(date(2026, 3, 20), <>Enable Sublety for midnight</>, Earosselot),
  ...SHARED_CHANGELOG,
];
