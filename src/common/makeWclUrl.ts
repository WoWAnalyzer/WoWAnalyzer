import { QueryParams } from 'common/makeApiUrl';
import makeQueryString from 'common/makeQueryString';
import Expansion, { CLASSIC_EXPANSION } from 'game/Expansion';

const WARCRAFT_LOGS_DOMAIN = 'https://www.warcraftlogs.com/';
const WARCRAFT_LOGS_CLASSIC_DOMAIN = 'https://classic.warcraftlogs.com/';
const WARCRAFT_LOGS_FOREVER_DOMAIN = 'https://forever.warcraftlogs.com/';

export default function makeWclUrl(
  reportCode: string,
  queryParams: QueryParams,
  expansion?: Expansion,
) {
  let domain = WARCRAFT_LOGS_DOMAIN;
  if (expansion === CLASSIC_EXPANSION) {
    domain = WARCRAFT_LOGS_CLASSIC_DOMAIN;
  } else if (expansion === Expansion.Forever) {
    domain = WARCRAFT_LOGS_FOREVER_DOMAIN;
  }

  return `${domain}reports/${reportCode}/#${makeQueryString(queryParams)}`;
}
