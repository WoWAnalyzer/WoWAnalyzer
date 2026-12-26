import { change, date } from 'common/changelog';
import {Katorri} from 'CONTRIBUTORS';
import SpellLink from 'interface/SpellLink';
import SPELLS from 'common/SPELLS';
import TALENTS from 'common/TALENTS/warlock';

export default [
  change(date(2026, 12, 26), <>Show <SpellLink spell={SPELLS.UNSTABLE_AFFLICTION} /> uptime for each boss in Mythic+, measured over that boss's pull.</>, Katorri),
  change(date(2026, 11, 10), <>Replace uptime stats on the <SpellLink spell={SPELLS.SHARD_INSTABILITY_BUFF} /> timeline with procs, overcapped, and expired counts.</>, Katorri),
  change(date(2026, 11, 10), <>Switch <SpellLink spell={SPELLS.UNSTABLE_AFFLICTION} /> uptime bar to a stack timeline with average and max stacks.</>, Katorri),
  change(date(2026, 10, 28), <>Add <SpellLink spell={SPELLS.SHARD_INSTABILITY_BUFF} /> guide section and statistic tracking overcapped and expired procs.</>, Katorri),
  change(date(2026, 10, 28), <>Add <SpellLink spell={SPELLS.MALEVOLENCE} /> to cooldown usage.</>, Katorri),
  change(date(2026, 8, 15), <>Create <SpellLink spell={TALENTS.DARK_HARVEST_TALENT} /> guide section tracking per-cast DoT coverage across every target it hits and <SpellLink spell={TALENTS.CULL_THE_WEAK_TALENT} /> CDR efficiency.</>, Katorri),
  change(date(2026, 8, 15), "Update Haunt baseline percent increase, update Compatibility for 12.1.0", Katorri),
  change(date(2026, 5, 31), "Add Always Be Casting guide section; adjust DoT Uptimes guide section; add contextual tip to UA uptime section for cleave/AoE fights; register SiphonLife analyzer and correct damage bonus from 20% to 30%; remove outdated Darkglare dot extension tracking.", Katorri),
  change(date(2026, 4, 21), "Spec compatibility updated for 12.0.5", Katorri),
  change(date(2026, 3, 22), <>Created an analyzer for the cooldown reduction on <SpellLink spell={TALENTS.DARK_HARVEST_TALENT} /> based on <SpellLink spell={TALENTS.CULL_THE_WEAK_TALENT} />.</>, Katorri),
  change(date(2026, 3, 20), "Add Demonic Healthstone Tracker.", Katorri),
  change(date(2026, 3, 9), <>Created new analyzers for <SpellLink spell={SPELLS.CORRUPTION_DEBUFF} /> / <SpellLink spell={TALENTS.WITHER_TALENT} />, <SpellLink spell={SPELLS.AGONY} />, and <SpellLink spell={TALENTS.HAUNT_TALENT} />. </>, Katorri),
  change(date(2026, 2, 21), "Initial Midnight update to activate Affliction", Katorri),
];
