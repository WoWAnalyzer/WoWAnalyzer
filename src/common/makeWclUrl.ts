import { QueryParams } from 'common/makeApiUrl';
import makeQueryString from 'common/makeQueryString';
import Expansion, { CLASSIC_EXPANSION } from 'game/Expansion';

const WARCRAFT_LOGS_DOMAIN = 'https://www.warcraftlogs.com/';
const WARCRAFT_LOGS_CLASSIC_DOMAIN = 'https://classic.warcraftlogs.com/';
const WARCRAFT_LOGS_FOREVER_DOMAIN = 'https://forever.warcraftlogs.com/';

const getWclDomain = (expansion?: Expansion): string => {
  switch (expansion) {
    case CLASSIC_EXPANSION:
      return WARCRAFT_LOGS_CLASSIC_DOMAIN;
    case Expansion.Forever:
      return WARCRAFT_LOGS_FOREVER_DOMAIN;
    default:
      return WARCRAFT_LOGS_DOMAIN;
  }
};

export default function makeWclUrl(
  reportCode: string,
  queryParams: QueryParams,
  expansion?: Expansion,
) {
  return `${getWclDomain(expansion)}reports/${reportCode}/#${makeQueryString(queryParams)}`;
}
