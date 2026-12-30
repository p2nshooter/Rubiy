import { META } from './langs.js';

// Every country the print shops send to (Printful and Printify do not serve Belarus, Cuba, Iran, North Korea, Russia, Syria).
const LANDS = 'AD AE AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BZ CA CD CG CH CI CL CM CN CO CR CV CY CZ DE DJ DK DM DO DZ EC EE EG ES ET FI FJ FO FR GA GB GD GE GG GH GI GL GM GN GP GQ GR GT GW GY HK HN HR HT HU ID IE IL IM IN IQ IS IT JE JM JO JP KE KG KH KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MN MO MQ MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NZ OM PA PE PF PG PH PK PL PR PS PT PY QA RE RO RS RW SA SC SE SG SI SK SL SM SN SO SR ST SV SZ TC TD TG TH TJ TL TM TN TO TR TT TW TZ UA UG US UY UZ VA VC VE VG VN VU WS YE ZA ZM ZW'.split(' ');
export function countries(lang) {
  const names = new Intl.DisplayNames([META[lang]?.intl || lang, 'en'], { type: 'region' });
  return LANDS.map((c) => [c, names.of(c) || c]).sort((a, b) => a[1].localeCompare(b[1], META[lang]?.intl || lang));
}
