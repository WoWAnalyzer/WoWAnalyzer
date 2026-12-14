import SharedHolyPowerDetails from 'analysis/retail/paladin/shared/HolyPowerDetails';
import SpenderUsage from './SpenderUsage';
import Statistic from 'parser/ui/Statistic';
import { STATISTIC_ORDER } from 'parser/ui/StatisticBox';
import { formatNumber, formatPercentage } from 'common/format';
import BoringResourceValue from 'parser/ui/BoringResourceValue';
import RESOURCE_TYPES from 'game/RESOURCE_TYPES';
import Panel from 'parser/ui/Panel';
import ResourceBreakdown from 'parser/shared/modules/resources/resourcetracker/ResourceBreakdown';
import { SpellLink, TooltipElement } from 'interface';
import { TALENTS_PALADIN } from 'common/TALENTS';

class RetributionHolyPowerDetails extends SharedHolyPowerDetails {
  static dependencies = {
    ...SharedHolyPowerDetails.dependencies,
    spenderUsage: SpenderUsage,
  };

  protected spenderUsage!: SpenderUsage;

  private renderSpenderQualityTable() {
    if (!this.spenderUsage.active) {
      return null;
    }

    const goodCasts = this.spenderUsage.goodDivineStormCount;
    const badCasts = this.spenderUsage.badDivineStormCount;
    const totalCasts = goodCasts + badCasts;
    if (totalCasts === 0) {
      return null;
    }

    const numberColumnStyle = { width: 50, paddingRight: 5, textAlign: 'center' } as const;

    const badTooltip = (
      <ul>
        {this.spenderUsage.isTemplar && (
          <li>
            Hammer of Light available:{' '}
            {this.spenderUsage.badDivineStormReasons.hammerOfLightAvailable}
          </li>
        )}
        <li>Zero targets hit: {this.spenderUsage.badDivineStormReasons.zeroHits}</li>
        {this.spenderUsage.hasMid2FourPiece && (
          <li>
            Final Verdict Midnight S2 4pc buff active:{' '}
            {this.spenderUsage.badDivineStormReasons.finalVerdict4pBuff}
          </li>
        )}
        <li>Single target buffs: {this.spenderUsage.badDivineStormReasons.singleTarget}</li>
      </ul>
    );

    return (
      <table className="data-table">
        <thead>
          <tr>
            <th>Ability</th>
            <th colSpan={2}>Good casts</th>
            <th colSpan={2}>Bad casts</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style={{ width: '30%' }}>
              <SpellLink spell={TALENTS_PALADIN.DIVINE_STORM_TALENT} />
            </td>
            <td style={numberColumnStyle}>
              <TooltipElement content={`${formatPercentage(goodCasts / totalCasts)} %`}>
                {goodCasts}
              </TooltipElement>
            </td>
            <td style={{ width: '40%' }}>
              <div
                className="performance-bar"
                style={{ width: `${(goodCasts / totalCasts) * 100}%` }}
              />
            </td>
            <td style={numberColumnStyle}>
              <TooltipElement content={badTooltip}>{badCasts}</TooltipElement>
            </td>
            <td style={{ width: '30%' }}>
              <div
                className="performance-bar"
                style={{ width: `${(badCasts / totalCasts) * 100}%` }}
              />
            </td>
          </tr>
        </tbody>
      </table>
    );
  }

  statistic() {
    return [
      <Statistic
        key="Statistic"
        size="small"
        position={STATISTIC_ORDER.CORE(20)}
        tooltip={`${formatPercentage(this.wastedHolyPowerPercent)}% wasted`}
      >
        <BoringResourceValue
          resource={RESOURCE_TYPES.HOLY_POWER}
          value={formatNumber(this.holyPowerTracker.wasted)}
          label="Holy Power Wasted"
        />
      </Statistic>,
      <Panel key="Panel" title="Holy power usage" pad={false} position={120}>
        <ResourceBreakdown tracker={this.holyPowerTracker} showSpenders />
        {this.renderSpenderQualityTable()}
      </Panel>,
    ];
  }
}
export default RetributionHolyPowerDetails;
