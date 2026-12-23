// Copy of scrapethissite.com/pages/simple/. Names and capitals are real; population and area are mostly made up.
import { each, esc, html, layout, range, rng } from './util.mjs';

const LIST = `AD Andorra:Andorra la Vella|AE United Arab Emirates:Abu Dhabi|AF Afghanistan:Kabul|AG Antigua and Barbuda:St. John's|AI Anguilla:The Valley|AL Albania:Tirana|AM Armenia:Yerevan|AO Angola:Luanda|AQ Antarctica:None|AR Argentina:Buenos Aires
AS American Samoa:Pago Pago|AT Austria:Vienna|AU Australia:Canberra|AW Aruba:Oranjestad|AX Åland:Mariehamn|AZ Azerbaijan:Baku|BA Bosnia and Herzegovina:Sarajevo|BB Barbados:Bridgetown|BD Bangladesh:Dhaka|BE Belgium:Brussels
BF Burkina Faso:Ouagadougou|BG Bulgaria:Sofia|BH Bahrain:Manama|BI Burundi:Bujumbura|BJ Benin:Porto-Novo|BL Saint Barthélemy:Gustavia|BM Bermuda:Hamilton|BN Brunei:Bandar Seri Begawan|BO Bolivia:Sucre|BQ Bonaire:Kralendijk
BR Brazil:Brasília|BS Bahamas:Nassau|BT Bhutan:Thimphu|BV Bouvet Island:None|BW Botswana:Gaborone|BY Belarus:Minsk|BZ Belize:Belmopan|CA Canada:Ottawa|CC Cocos [Keeling] Islands:West Island|CD Democratic Republic of the Congo:Kinshasa
CF Central African Republic:Bangui|CG Republic of the Congo:Brazzaville|CH Switzerland:Bern|CI Ivory Coast:Yamoussoukro|CK Cook Islands:Avarua|CL Chile:Santiago|CM Cameroon:Yaoundé|CN China:Beijing|CO Colombia:Bogotá|CR Costa Rica:San José
CU Cuba:Havana|CV Cape Verde:Praia|CW Curacao:Willemstad|CX Christmas Island:Flying Fish Cove|CY Cyprus:Nicosia|CZ Czech Republic:Prague|DE Germany:Berlin|DJ Djibouti:Djibouti|DK Denmark:Copenhagen|DM Dominica:Roseau
DO Dominican Republic:Santo Domingo|DZ Algeria:Algiers|EC Ecuador:Quito|EE Estonia:Tallinn|EG Egypt:Cairo|EH Western Sahara:Laâyoune / El Aaiún|ER Eritrea:Asmara|ES Spain:Madrid|ET Ethiopia:Addis Ababa|FI Finland:Helsinki
FJ Fiji:Suva|FK Falkland Islands:Stanley|FM Micronesia:Palikir|FO Faroe Islands:Tórshavn|FR France:Paris|GA Gabon:Libreville|GB United Kingdom:London|GD Grenada:St. George's|GE Georgia:Tbilisi|GF French Guiana:Cayenne
GG Guernsey:St Peter Port|GH Ghana:Accra|GI Gibraltar:Gibraltar|GL Greenland:Nuuk|GM Gambia:Bathurst|GN Guinea:Conakry|GP Guadeloupe:Basse-Terre|GQ Equatorial Guinea:Malabo|GR Greece:Athens|GS South Georgia and the South Sandwich Islands:Grytviken
GT Guatemala:Guatemala City|GU Guam:Hagåtña|GW Guinea-Bissau:Bissau|GY Guyana:Georgetown|HK Hong Kong:Hong Kong|HM Heard Island and McDonald Islands:None|HN Honduras:Tegucigalpa|HR Croatia:Zagreb|HT Haiti:Port-au-Prince|HU Hungary:Budapest
ID Indonesia:Jakarta|IE Ireland:Dublin|IL Israel:Jerusalem|IM Isle of Man:Douglas|IN India:New Delhi|IO British Indian Ocean Territory:None|IQ Iraq:Baghdad|IR Iran:Tehran|IS Iceland:Reykjavik|IT Italy:Rome
JE Jersey:Saint Helier|JM Jamaica:Kingston|JO Jordan:Amman|JP Japan:Tokyo|KE Kenya:Nairobi|KG Kyrgyzstan:Bishkek|KH Cambodia:Phnom Penh|KI Kiribati:Tarawa|KM Comoros:Moroni|KN Saint Kitts and Nevis:Basseterre
KP North Korea:Pyongyang|KR South Korea:Seoul|KW Kuwait:Kuwait City|KY Cayman Islands:George Town|KZ Kazakhstan:Astana|LA Laos:Vientiane|LB Lebanon:Beirut|LC Saint Lucia:Castries|LI Liechtenstein:Vaduz|LK Sri Lanka:Colombo
LR Liberia:Monrovia|LS Lesotho:Maseru|LT Lithuania:Vilnius|LU Luxembourg:Luxembourg|LV Latvia:Riga|LY Libya:Tripoli|MA Morocco:Rabat|MC Monaco:Monaco|MD Moldova:Chişinău|ME Montenegro:Podgorica
MF Saint Martin:Marigot|MG Madagascar:Antananarivo|MH Marshall Islands:Majuro|MK Macedonia:Skopje|ML Mali:Bamako|MM Myanmar [Burma]:Naypyitaw|MN Mongolia:Ulan Bator|MO Macao:Macao|MP Northern Mariana Islands:Saipan|MQ Martinique:Fort-de-France
MR Mauritania:Nouakchott|MS Montserrat:Plymouth|MT Malta:Valletta|MU Mauritius:Port Louis|MV Maldives:Malé|MW Malawi:Lilongwe|MX Mexico:Mexico City|MY Malaysia:Kuala Lumpur|MZ Mozambique:Maputo|NA Namibia:Windhoek
NC New Caledonia:Noumea|NE Niger:Niamey|NF Norfolk Island:Kingston|NG Nigeria:Abuja|NI Nicaragua:Managua|NL Netherlands:Amsterdam|NO Norway:Oslo|NP Nepal:Kathmandu|NR Nauru:Yaren|NU Niue:Alofi
NZ New Zealand:Wellington|OM Oman:Muscat|PA Panama:Panama City|PE Peru:Lima|PF French Polynesia:Papeete|PG Papua New Guinea:Port Moresby|PH Philippines:Manila|PK Pakistan:Islamabad|PL Poland:Warsaw|PM Saint Pierre and Miquelon:Saint-Pierre
PN Pitcairn Islands:Adamstown|PR Puerto Rico:San Juan|PS Palestine:None|PT Portugal:Lisbon|PW Palau:Melekeok|PY Paraguay:Asunción|QA Qatar:Doha|RE Réunion:Saint-Denis|RO Romania:Bucharest|RS Serbia:Belgrade
RU Russia:Moscow|RW Rwanda:Kigali|SA Saudi Arabia:Riyadh|SB Solomon Islands:Honiara|SC Seychelles:Victoria|SD Sudan:Khartoum|SE Sweden:Stockholm|SG Singapore:Singapore|SH Saint Helena:Jamestown|SI Slovenia:Ljubljana
SJ Svalbard and Jan Mayen:Longyearbyen|SK Slovakia:Bratislava|SL Sierra Leone:Freetown|SM San Marino:San Marino|SN Senegal:Dakar|SO Somalia:Mogadishu|SR Suriname:Paramaribo|SS South Sudan:Juba|ST São Tomé and Príncipe:São Tomé|SV El Salvador:San Salvador
SX Sint Maarten:Philipsburg|SY Syria:Damascus|SZ Swaziland:Mbabane|TC Turks and Caicos Islands:Cockburn Town|TD Chad:N'Djamena|TF French Southern Territories:Port-aux-Français|TG Togo:Lomé|TH Thailand:Bangkok|TJ Tajikistan:Dushanbe|TK Tokelau:None
TL East Timor:Dili|TM Turkmenistan:Ashgabat|TN Tunisia:Tunis|TO Tonga:Nuku'alofa|TR Turkey:Ankara|TT Trinidad and Tobago:Port of Spain|TV Tuvalu:Funafuti|TW Taiwan:Taipei|TZ Tanzania:Dodoma|UA Ukraine:Kiev
UG Uganda:Kampala|UM U.S. Minor Outlying Islands:None|US United States:Washington|UY Uruguay:Montevideo|UZ Uzbekistan:Tashkent|VA Vatican City:Vatican City|VC Saint Vincent and the Grenadines:Kingstown|VE Venezuela:Caracas|VG British Virgin Islands:Road Town|VI U.S. Virgin Islands:Charlotte Amalie
VN Vietnam:Hanoi|VU Vanuatu:Port Vila|WF Wallis and Futuna:Mata-Utu|WS Samoa:Apia|XK Kosovo:Pristina|YE Yemen:Sanaa|YT Mayotte:Mamoudzou|ZA South Africa:Pretoria|ZM Zambia:Lusaka|ZW Zimbabwe:Harare`;

// The real page prints areas as Java doubles: 468.0, and 1.4E7 from ten million up.
const javaDouble = (n) => {
  if (n < 1e7) return Number.isInteger(n) ? `${n}.0` : String(n);
  const exp = Math.floor(Math.log10(n));
  const m = String(Number((n / 10 ** exp).toPrecision(6)));
  return `${m.includes('.') ? m : `${m}.0`}E${exp}`;
};
const FIXED = { AD: [84000, 468], AQ: [0, 14000000], RU: [140702000, 17100000], VA: [921, 0.44], BV: [0, 49], HM: [0, 412], CA: [33679000, 9984670], US: [310232863, 9629091] };

const r = rng(55);
export const countries = LIST.split(/[|\n]/).map((entry) => {
  const [, code, name, capital] = entry.match(/^(\w\w) (.+):(.+)$/);
  const [population, area] = FIXED[code] ?? [r.int(1, 999) * 10 ** r.int(2, 5), r.int(10, 9999) * 10 ** r.int(0, 2)];
  return { code: code.toLowerCase(), name, capital, population: String(population), area: javaDouble(area) };
});

const card = (c) => `<div class="col-md-4 country">
  <h3 class="country-name">
    <i class="flag-icon flag-icon-${c.code}"></i>
    ${esc(c.name)}
  </h3>
  <div class="country-info">
    <strong>Capital:</strong> <span class="country-capital">${esc(c.capital)}</span><br>
    <strong>Population:</strong> <span class="country-population">${c.population}</span><br>
    <strong>Area (km<sup>2</sup>):</strong> <span class="country-area">${c.area}</span><br>
  </div>
</div><!--.col-->`;

export function handle({ path }) {
  const m = path.match(/^\/countries\/?(flat\/?)?$/);
  if (!m) return null;
  // Three to a row by default; /countries/flat/ keeps all 250 in one row.
  const size = m[1] ? countries.length : 3;
  const groups = range(Math.ceil(countries.length / size)).map((i) => countries.slice(i * size, (i + 1) * size));
  return html(layout({
    title: 'Countries of the World: A Simple Example',
    body: `<section id="countries"><div class="container">
<div class="row"><div class="col-md-12"><h1>Countries of the World: A Simple Example <small>${countries.length} items</small></h1><hr></div></div>
<div class="row"><div class="col-md-12"><p class="lead">A single page that lists information about all the countries in the world.</p><hr></div></div>
${each(groups, (g) => `<div class="row">\n${each(g, card)}\n</div>`)}
</div></section>`,
  }));
}

export const rows = countries.map(({ name, capital, population, area }) => ({ name, capital, population, area }));
