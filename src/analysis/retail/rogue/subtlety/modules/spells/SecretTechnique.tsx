import Analyzer, { Options, SELECTED_PLAYER } from 'parser/core/Analyzer';
import Events, { CastEvent } from 'parser/core/Events';
import SPELLS from 'common/SPELLS/rogue';
import { QualitativePerformance } from 'parser/ui/QualitativePerformance';
import SpellLink from 'interface/SpellLink';
import { HideGoodCastsSpellUsageSubSection } from 'parser/core/SpellUsage/HideGoodCastsSpellUsageSubSection';
import { formatPercentage } from 'common/format';
import { createSpellUse } from 'parser/core/MajorCooldowns/MajorCooldown';
import { SpellUse } from 'parser/core/SpellUsage/core';
import TALENTS from 'common/TALENTS/rogue';
import { getHeroTree, hasAncientArts3, HeroTree } from '../../constants';
import { FINISHER_SPELL_IDS } from './ShadowDance';

export default class SecretTechnique extends Analyzer {
  private cooldownUses: SpellUse[] = [];
  private ancientArtsTalented = hasAncientArts3(this.selectedCombatant);
  /** How many finishers have been cast since the current Shadow Dance started. */
  private finishersThisDance = 0;

  constructor(options: Options) {
    super(options);
    this.active = getHeroTree(this.selectedCombatant) === HeroTree.Trickster;
    this.addEventListener(
      Events.applybuff.by(SELECTED_PLAYER).spell(SPELLS.SHADOW_DANCE_BUFF),
      this.onDanceStart,
    );
    // A refreshed Dance is a new Dance, with its own supercharged finishers.
    this.addEventListener(
      Events.refreshbuff.by(SELECTED_PLAYER).spell(SPELLS.SHADOW_DANCE_BUFF),
      this.onDanceStart,
    );
    this.addEventListener(Events.cast.by(SELECTED_PLAYER), this.onCast);
  }

  get guideSubsection() {
    const explanation = (
      <p>
        Your biggest hits should never go out without <SpellLink spell={SPELLS.ANCIENT_ARTS_BUFF} />
        . That means all <SpellLink spell={SPELLS.SECRET_TECHNIQUE} /> and all supercharged combo
        points. Ancient Arts rank 4 is linked to the damage gain from Ancient Arts rank 1,
        amplifying the damage of your finisher by 50%. We seek to increase the damage of our
        supercharged combo points, which are the first two finishers in Dance, by stacking them with
        the <SpellLink spell={SPELLS.ANCIENT_ARTS_BUFF} /> buff.
      </p>
    );

    if (!this.ancientArtsTalented) {
      return (
        <p>
          You do not have <SpellLink spell={TALENTS.ANCIENT_ARTS_3_SUBTLETY_TALENT} /> talented.
          Please talent it.
        </p>
      );
    }

    const goodCasts = this.cooldownUses.filter(
      (it) => it.performance === QualitativePerformance.Good,
    ).length;
    const totalCasts = this.cooldownUses.length;

    return (
      <HideGoodCastsSpellUsageSubSection
        hideGoodCasts={false}
        wideExplanation={true}
        explanation={explanation}
        uses={this.cooldownUses}
        castBreakdownSmallText={<> - Red is a bad cast.</>}
        abovePerformanceDetails={
          <div style={{ marginBottom: 10 }}>
            <p>
              <strong>{formatPercentage(goodCasts / totalCasts, 1)}%</strong> of your supercharged
              finishers and Secret Techniques were apexed.
            </p>
          </div>
        }
        noCastsTexts={{
          noCastsOverride: 'All of your casts of this spell were good!',
        }}
      />
    );
  }

  // Shadow Dance must be logged before Secret Technique for it to count as inside the Dance.
  // Checked against logs: there is no margin. When macroed together, a Secret Technique logged
  // first does not count as inside the Dance, even in the same millisecond.
  private onDanceStart() {
    this.finishersThisDance = 0;
  }

  private onCast(event: CastEvent) {
    const spellId = event.ability.guid;
    if (!FINISHER_SPELL_IDS.includes(spellId)) {
      return;
    }

    const isSecretTechnique = spellId === SPELLS.SECRET_TECHNIQUE.id;

    const inDance = this.selectedCombatant.hasBuff(SPELLS.SHADOW_DANCE_BUFF.id, event.timestamp);
    if (inDance) {
      this.finishersThisDance += 1;
    }
    const supercharged = inDance && this.finishersThisDance <= 2;

    if (!isSecretTechnique && !supercharged) {
      return;
    }

    const apexed = this.selectedCombatant.hasBuff(SPELLS.ANCIENT_ARTS_BUFF.id, event.timestamp);
    const reason = supercharged
      ? `finisher #${this.finishersThisDance} in Shadow Dance`
      : 'Secret Technique outside Shadow Dance';

    this.cooldownUses.push(
      createSpellUse({ event }, [
        {
          check: 'ancient-arts',
          timestamp: event.timestamp,
          performance: apexed ? QualitativePerformance.Good : QualitativePerformance.Fail,
          summary: apexed ? 'Ancient Arts was up' : 'Ancient Arts was NOT up',
          details: (
            <div>
              <SpellLink spell={spellId} /> ({reason}):{' '}
              <SpellLink spell={SPELLS.ANCIENT_ARTS_BUFF} /> was{apexed ? '' : ' not'} active.
            </div>
          ),
        },
      ]),
    );
  }
}
