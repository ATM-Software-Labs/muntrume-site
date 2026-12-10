/**
 * Cross-browser vector SVG country flags (18x12) for iRacing circuits.
 * Never relies on OS flag emojis (which render as 2-letter codes on Windows/Brave).
 */

export interface CountryFlagInfo {
  code: string;
  name: string;
  svgInner: string;
}

const FLAGS: Record<string, { name: string; svgInner: string }> = {
  IT: { name: "Italia", svgInner: `<rect width="6" height="12" fill="#009246"/><rect x="6" width="6" height="12" fill="#ffffff"/><rect x="12" width="6" height="12" fill="#ce2b37"/>` },
  FR: { name: "Francia", svgInner: `<rect width="6" height="12" fill="#0055a4"/><rect x="6" width="6" height="12" fill="#ffffff"/><rect x="12" width="6" height="12" fill="#ef4135"/>` },
  BE: { name: "Bélgica", svgInner: `<rect width="6" height="12" fill="#111111"/><rect x="6" width="6" height="12" fill="#fae042"/><rect x="12" width="6" height="12" fill="#ed2939"/>` },
  DE: { name: "Alemania", svgInner: `<rect width="18" height="4" fill="#111111"/><rect y="4" width="18" height="4" fill="#dd0000"/><rect y="8" width="18" height="4" fill="#ffce00"/>` },
  AT: { name: "Austria", svgInner: `<rect width="18" height="4" fill="#ed2939"/><rect y="4" width="18" height="4" fill="#ffffff"/><rect y="8" width="18" height="4" fill="#ed2939"/>` },
  ES: { name: "España", svgInner: `<rect width="18" height="3" fill="#aa151b"/><rect y="3" width="18" height="6" fill="#f1bf00"/><rect y="9" width="18" height="3" fill="#aa151b"/>` },
  NL: { name: "Países Bajos", svgInner: `<rect width="18" height="4" fill="#ae1c28"/><rect y="4" width="18" height="4" fill="#ffffff"/><rect y="8" width="18" height="4" fill="#21468b"/>` },
  PT: { name: "Portugal", svgInner: `<rect width="7" height="12" fill="#006600"/><rect x="7" width="11" height="12" fill="#ff0000"/><circle cx="7" cy="6" r="2.2" fill="#ffcc00"/>` },
  HU: { name: "Hungría", svgInner: `<rect width="18" height="4" fill="#cd2a3e"/><rect y="4" width="18" height="4" fill="#ffffff"/><rect y="8" width="18" height="4" fill="#436f4d"/>` },
  NO: { name: "Noruega", svgInner: `<rect width="18" height="12" fill="#ba0c2f"/><rect x="5" width="3.2" height="12" fill="#ffffff"/><rect y="4.4" width="18" height="3.2" fill="#ffffff"/><rect x="5.8" width="1.6" height="12" fill="#00205b"/><rect y="5.2" width="18" height="1.6" fill="#00205b"/>` },
  GB: { name: "Reino Unido", svgInner: `<rect width="18" height="12" fill="#012169"/><path d="M0 0L18 12M18 0L0 12" stroke="#ffffff" stroke-width="2.2"/><path d="M0 0L18 12M18 0L0 12" stroke="#c8102e" stroke-width="1"/><path d="M9 0V12M0 6H18" stroke="#ffffff" stroke-width="3.2"/><path d="M9 0V12M0 6H18" stroke="#c8102e" stroke-width="1.8"/>` },
  US: { name: "Estados Unidos", svgInner: `<rect width="18" height="12" fill="#ffffff"/><rect y="0" width="18" height="1.7" fill="#b22234"/><rect y="3.4" width="18" height="1.7" fill="#b22234"/><rect y="6.8" width="18" height="1.7" fill="#b22234"/><rect y="10.2" width="18" height="1.8" fill="#b22234"/><rect width="8" height="6.8" fill="#3c3b6e"/>` },
  CA: { name: "Canadá", svgInner: `<rect width="4.5" height="12" fill="#ff0000"/><rect x="4.5" width="9" height="12" fill="#ffffff"/><rect x="13.5" width="4.5" height="12" fill="#ff0000"/><polygon points="9,3 10.5,6.5 9,8.8 7.5,6.5" fill="#ff0000"/>` },
  MX: { name: "México", svgInner: `<rect width="6" height="12" fill="#006847"/><rect x="6" width="6" height="12" fill="#ffffff"/><rect x="12" width="6" height="12" fill="#ce1126"/><circle cx="9" cy="6" r="1.5" fill="#8b5a2b"/>` },
  BR: { name: "Brasil", svgInner: `<rect width="18" height="12" fill="#009c3b"/><polygon points="9,1.8 15.8,6 9,10.2 2.2,6" fill="#ffdf00"/><circle cx="9" cy="6" r="2.2" fill="#002776"/>` },
  JP: { name: "Japón", svgInner: `<rect width="18" height="12" fill="#ffffff"/><circle cx="9" cy="6" r="3.4" fill="#bc002d"/>` },
  AU: { name: "Australia", svgInner: `<rect width="18" height="12" fill="#00008b"/><rect width="8" height="5.5" fill="#012169"/><path d="M4 0V5.5M0 2.75H8" stroke="#ffffff" stroke-width="1.4"/><path d="M4 0V5.5M0 2.75H8" stroke="#c8102e" stroke-width="0.8"/><circle cx="13.5" cy="3.2" r="0.8" fill="#ffffff"/><circle cx="15" cy="6" r="0.8" fill="#ffffff"/><circle cx="13.5" cy="9" r="0.8" fill="#ffffff"/><circle cx="11.5" cy="6.2" r="0.7" fill="#ffffff"/>` },
  NZ: { name: "Nueva Zelanda", svgInner: `<rect width="18" height="12" fill="#00247d"/><rect width="8" height="5.5" fill="#012169"/><path d="M4 0V5.5M0 2.75H8" stroke="#ffffff" stroke-width="1.4"/><path d="M4 0V5.5M0 2.75H8" stroke="#cc142b" stroke-width="0.8"/><circle cx="13.5" cy="3.2" r="0.8" fill="#cc142b"/><circle cx="15" cy="6" r="0.8" fill="#cc142b"/><circle cx="13.5" cy="9" r="0.8" fill="#cc142b"/>` },
  KR: { name: "Corea del Sur", svgInner: `<rect width="18" height="12" fill="#ffffff"/><circle cx="9" cy="6" r="3" fill="#cd2e3a"/><path d="M6 6a3 3 0 0 0 6 0z" fill="#0047a0"/>` },
  CN: { name: "China", svgInner: `<rect width="18" height="12" fill="#de2910"/><circle cx="4.5" cy="4" r="1.8" fill="#ffde00"/>` },
  AE: { name: "Emiratos Árabes", svgInner: `<rect x="4.5" width="13.5" height="4" fill="#00732f"/><rect x="4.5" y="4" width="13.5" height="4" fill="#ffffff"/><rect x="4.5" y="8" width="13.5" height="4" fill="#111111"/><rect width="4.5" height="12" fill="#ff0000"/>` },
  BH: { name: "Baréin", svgInner: `<rect width="18" height="12" fill="#ce1126"/><rect width="5.5" height="12" fill="#ffffff"/>` },
  QA: { name: "Catar", svgInner: `<rect width="18" height="12" fill="#8d1b3d"/><rect width="5.5" height="12" fill="#ffffff"/>` },
  SA: { name: "Arabia Saudí", svgInner: `<rect width="18" height="12" fill="#006c35"/><rect x="4" y="5.5" width="10" height="1.2" fill="#ffffff"/>` },
  SG: { name: "Singapur", svgInner: `<rect width="18" height="6" fill="#ef3340"/><rect y="6" width="18" height="6" fill="#ffffff"/><circle cx="4.5" cy="3" r="1.6" fill="#ffffff"/>` },
  ZA: { name: "Sudáfrica", svgInner: `<rect width="18" height="6" fill="#e03c31"/><rect y="6" width="18" height="6" fill="#001489"/><path d="M0 0L7 6L0 12M7 6H18" stroke="#007749" stroke-width="3"/>` },
  CZ: { name: "República Checa", svgInner: `<rect width="18" height="6" fill="#ffffff"/><rect y="6" width="18" height="6" fill="#d7141a"/><polygon points="0,0 8.5,6 0,12" fill="#11457e"/>` },
};

const TRACK_COUNTRY_RULES: Array<[RegExp, string]> = [
  [/monza|imola|enzo e dino|mugello|misano/i, "IT"],
  [/paul ricard|le mans|24 heures|magny-cours|l[eé]denon/i, "FR"],
  [/spa-?francorchamps|zolder/i, "BE"],
  [/silverstone|brands hatch|donington|oulton|snetterton|thruxton|knockhill|cadwell/i, "GB"],
  [/n[uü]rburgring|nordschleife|hockenheim|oschersleben|sachsenring/i, "DE"],
  [/red bull ring|spielberg/i, "AT"],
  [/barcelona|catalunya|arag[oó]n|jerez|navarra/i, "ES"],
  [/zandvoort|assen/i, "NL"],
  [/algarve|portim/i, "PT"],
  [/hungaroring/i, "HU"],
  [/rudskogen|l[aå]nkebanen|hell rx/i, "NO"],
  [/most\b|brno/i, "CZ"],
  [/mount panorama|bathurst|phillip island|winton|oran park|sandown|the bend|adelaide|sydney|eastern creek/i, "AU"],
  [/pukekohe/i, "NZ"],
  [/suzuka|fuji|motegi|okayama|tsukuba/i, "JP"],
  [/interlagos|jos[eé] carlos pace/i, "BR"],
  [/mosport|canadian tire|gilles villeneuve|montreal/i, "CA"],
  [/hermanos rodr[ií]guez|mexico/i, "MX"],
  [/shanghai/i, "CN"],
  [/inje|korea/i, "KR"],
  [/yas marina|abu dhabi/i, "AE"],
  [/bahrain|sakhir/i, "BH"],
  [/losail|lusail|qatar/i, "QA"],
  [/jeddah/i, "SA"],
  [/singapore|marina bay/i, "SG"],
  [/kyalami/i, "ZA"],
  [/watkins glen|road america|daytona|sebring|road atlanta|laguna seca|lime rock|summit point|virginia|vir\b|mid-ohio|barber|sonoma|indianapolis|long beach|st\.?\s*petersburg|cota|americas|charlotte|miami|homestead|detroit|chicago|belle isle|new hampshire|phoenix|pocono|texas|michigan|talladega|bristol|martinsville|darlington|richmond|iowa|kansas|dover|nashville|atlanta|echopark|las vegas|gateway|kern|crandon|bark river|eldora|knoxville|volusia|lernerville|cedar lake|fairbury|huset|williams grove|port royal|chili bowl|lanier|usa international|limaland|thompson|langley|south boston|southern national|concord|oxford plains|wild west|centripetal|five flags|lucas oil|oswego|north wilkesboro|federated auto|irwindale|new smyrna|stafford|milwaukee|kentucky/i, "US"],
];

export function resolveTrackCountry(trackName: string): CountryFlagInfo | null {
  const clean = (trackName || "").trim();
  if (!clean) return null;
  for (const [rx, code] of TRACK_COUNTRY_RULES) {
    if (rx.test(clean) && FLAGS[code]) {
      return { code, name: FLAGS[code].name, svgInner: FLAGS[code].svgInner };
    }
  }
  return null;
}

export function renderTrackFlagSvg(trackName: string): string {
  const info = resolveTrackCountry(trackName);
  if (!info) return "";
  return `<svg class="cal-flag" viewBox="0 0 18 12" width="18" height="12" role="img" aria-label="${info.name}" title="${info.name}" style="display:inline-block;width:18px;height:12px;border-radius:2px;border:1px solid rgba(148,163,184,0.35);flex-shrink:0;vertical-align:middle;">${info.svgInner}</svg>`;
}
