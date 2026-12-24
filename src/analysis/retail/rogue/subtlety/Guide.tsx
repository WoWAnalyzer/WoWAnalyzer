import { GuideProps, Section } from 'interface/guide';
import PreparationSection from 'interface/guide/components/Preparation/PreparationSection';
import { HideExplanationsToggle } from 'interface/guide/components/HideExplanationsToggle';
import { SpellLink } from 'interface';
import SPELLS from 'common/SPELLS';
import TALENTS from 'common/TALENTS/rogue';
import CombatLogParser from './CombatLogParser';
import CooldownGraphSubsection from './guide/CooldownGraphSubsection';

export const GUIDE_CORE_EXPLANATION_PERCENT = 50;

export default function Guide({ modules, events, info }: GuideProps<typeof CombatLogParser>) {
  return (
    <>
      <CoreRotationSection modules={modules} events={events} info={info} />
      <CooldownSection modules={modules} events={events} info={info} />
      <PreparationSection />
    </>
  );
}

function CoreRotationSection({ modules, info }: GuideProps<typeof CombatLogParser>) {
  return (
    <Section title="Core Rotation">
      <p>
        Subtlety’s core rotation involves generating combo points with builders and spending them on
        finishers. Cooldowns like <SpellLink spell={TALENTS.SHADOW_BLADES_TALENT} /> and{' '}
        <SpellLink spell={SPELLS.SHADOW_DANCE} /> should be optimized.
      </p>
      <HideExplanationsToggle id="hide-explanations-rotation" />
      {modules.shadowDanceGuide.guideSubsection}
      {modules.secretTechnique.active && modules.secretTechnique.guideSubsection}
      {modules.shadowBlades.guideSubsection}
    </Section>
  );
}

function CooldownSection({ info, modules }: GuideProps<typeof CombatLogParser>) {
  return (
    <Section title="Cooldowns">
      <p>Subtlety Rogue’s cooldowns should be used efficiently to maximize burst damage.</p>
      <HideExplanationsToggle id="hide-explanations-rotation" />
      <CooldownGraphSubsection />
    </Section>
  );
}
