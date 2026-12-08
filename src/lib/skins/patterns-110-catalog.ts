/**
 * 116+ Real-World Motorsport Pattern Recipes & Local Continuous Feedback Engine
 * Inspired by official grids & Spotter Guides:
 * - spotterguides.com (IMSA, FIA WEC, 24H Le Mans, GTWC)
 * - gt-world-challenge-europe.com/cars
 * - imsa.com/weathertech/cars/
 * - fiawec.com/en/page/manufacturers
 * - iracing.com/cars/
 *
 * 100% Local-First: favorites, usage telemetry, cloned/mutated season recipes,
 * and .json packs persist in IndexedDB (mmt_skins_patterns_feedback_v1) with 0 server cost.
 */

import type { FinishType, PaletteConfig, PatternStyle, ZoneKey, ZoneRect } from "./types";
import { renderFreeformVectorRecipe, type FreeformVectorRecipe, type FreeformVectorShape } from "./vector-ai-engine";

export type Pattern116Category = "gtwc" | "imsa" | "wec" | "touring" | "formula" | "sim" | "classic" | "custom";

export interface PatternRecipe116 {
  id: string;
  code: string;
  label: string;
  cat: Pattern116Category;
  inspiration: string;
  basePattern: PatternStyle;
  finish: FinishType;
  cutAngle: number; // -65..65 deg
  stripeWidth: number; // 0.02..0.24
  pinstripeCount: 0 | 1 | 2 | 3;
  asymSplit: number; // 0 = symmetric, 0.1..0.8 = factory asymmetric split
  flowCurvature: number; // -0.35..0.35 Bezier bend
  carbonHood: boolean;
  carbonWing: boolean;
  rearContrast: boolean;
  suggestedPalette?: Pick<PaletteConfig, "primary" | "secondary" | "accent" | "detail">;
}

interface RawSpec {
  label: string;
  insp: string;
  base: PatternStyle;
  fin: FinishType;
  ang: number;
  sw: number;
  pin: 0 | 1 | 2 | 3;
  asym: number;
  curv: number;
  cHood?: boolean;
  cWing?: boolean;
  rearC?: boolean;
}

const GTWC_32: RawSpec[] = [
  { label: "WRT M-Blade Sprint", insp: "GTWC Team WRT #32", base: "solid-factory", fin: "satin", ang: 28, sw: 0.09, pin: 2, asym: 0.48, curv: 0.12 },
  { label: "Manthey Grello Dart", insp: "GTWC Manthey EMA #911", base: "iracing-sprint-05", fin: "gloss", ang: -34, sw: 0.12, pin: 2, asym: 0, curv: 0.06, cWing: true },
  { label: "Emil Frey Diagonal", insp: "GTWC Emil Frey Ferrari #14", base: "endurance-split", fin: "gloss", ang: 32, sw: 0.08, pin: 2, asym: 0.54, curv: 0 },
  { label: "Iron Lynx Evo Slash", insp: "GTWC Iron Lynx #63", base: "solid-factory", fin: "satin", ang: 42, sw: 0.07, pin: 1, asym: 0.62, curv: 0.18, cHood: true },
  { label: "Winward Aero Wedge", insp: "GTWC Winward AMG #57", base: "iracing-gt-02", fin: "metallic", ang: 24, sw: 0.1, pin: 2, asym: 0.44, curv: 0.15 },
  { label: "ROWE Twin Spear", insp: "GTWC ROWE Racing #98", base: "racing-stripes", fin: "gloss", ang: 18, sw: 0.07, pin: 2, asym: 0, curv: 0.08 },
  { label: "Akkodis ASP Sunburst", insp: "GTWC Akkodis ASP #88", base: "chevron-works", fin: "gloss", ang: 36, sw: 0.11, pin: 3, asym: 0.52, curv: 0.2 },
  { label: "Rutronik Asym Works", insp: "GTWC Rutronik Porsche #96", base: "iracing-apex-04", fin: "satin", ang: -26, sw: 0.09, pin: 2, asym: 0.58, curv: -0.1 },
  { label: "Boutsen VDS Chevron", insp: "GTWC Boutsen VDS #9", base: "chevron-works", fin: "metallic", ang: 30, sw: 0.1, pin: 2, asym: 0, curv: 0.14 },
  { label: "Garage 59 McLaren Cut", insp: "GTWC Garage 59 #159", base: "iracing-blade-06", fin: "gloss", ang: 22, sw: 0.08, pin: 2, asym: 0.46, curv: 0.24 },
  { label: "Walkenhorst M-Flow", insp: "GTWC Walkenhorst Aston #34", base: "tricolor-works", fin: "metallic", ang: 29, sw: 0.06, pin: 3, asym: 0.5, curv: 0.16 },
  { label: "Tresor Attempto Wing", insp: "GTWC Tresor Audi #99", base: "apex-shards", fin: "satin", ang: 38, sw: 0.09, pin: 1, asym: 0.56, curv: 0, cWing: true },
  { label: "Barwell Huracán V", insp: "GTWC Barwell #78", base: "iracing-works-01", fin: "gloss", ang: -32, sw: 0.11, pin: 2, asym: 0, curv: 0.12 },
  { label: "GetSpeed Performance", insp: "GTWC GetSpeed AMG #2", base: "speed-lines-pro", fin: "metallic", ang: 20, sw: 0.07, pin: 2, asym: 0.42, curv: 0.1 },
  { label: "Saintéloc Dynamic", insp: "GTWC Saintéloc #25", base: "iracing-gt-02", fin: "gloss", ang: 35, sw: 0.09, pin: 2, asym: 0.55, curv: -0.14 },
  { label: "Sky-Tempesta Fade", insp: "GTWC Sky-Tempesta #93", base: "speed-gradient", fin: "metallic", ang: 16, sw: 0.12, pin: 1, asym: 0, curv: 0.22 },
  { label: "Optimum McLaren Rib", insp: "GTWC Optimum #5", base: "solid-factory", fin: "gloss", ang: 27, sw: 0.06, pin: 3, asym: 0.48, curv: 0.26 },
  { label: "Comtoyou Works Block", insp: "GTWC Comtoyou Aston #7", base: "iracing-apex-04", fin: "satin", ang: 40, sw: 0.13, pin: 2, asym: 0.6, curv: 0, rearC: true },
  { label: "Herberth Split Pro", insp: "GTWC Herberth #91", base: "endurance-split", fin: "gloss", ang: -28, sw: 0.1, pin: 2, asym: 0.5, curv: 0.08 },
  { label: "Dinamic GT Curves", insp: "GTWC Dinamic Porsche #54", base: "topo-flow", fin: "gloss", ang: 21, sw: 0.08, pin: 2, asym: 0, curv: 0.3 },
  { label: "Madpanda Cyber Cut", insp: "GTWC Madpanda AMG #90", base: "hex-stealth", fin: "satin", ang: 33, sw: 0.08, pin: 2, asym: 0.52, curv: 0.12, cHood: true },
  { label: "Haupt Racing Blade", insp: "GTWC HRT AMG #4", base: "iracing-blade-06", fin: "matte", ang: 31, sw: 0.09, pin: 2, asym: 0.47, curv: 0.05 },
  { label: "Grasser Nose Spear", insp: "GTWC GRT Lambo #163", base: "iracing-sprint-05", fin: "gloss", ang: -36, sw: 0.1, pin: 2, asym: 0, curv: 0.14 },
  { label: "Car Collection Band", insp: "GTWC Car Collection #12", base: "iracing-rally-07", fin: "gloss", ang: 19, sw: 0.07, pin: 3, asym: 0.4, curv: 0.08 },
  { label: "CSA Racing Slash", insp: "GTWC CSA Audi #111", base: "endurance-split", fin: "satin", ang: 37, sw: 0.11, pin: 1, asym: 0.58, curv: -0.08, rearC: true },
  { label: "Proton GT3 Mustang", insp: "GTWC Proton Ford #64", base: "racing-stripes", fin: "metallic", ang: 14, sw: 0.09, pin: 2, asym: 0, curv: 0.04 },
  { label: "Kessel Rosso Flow", insp: "GTWC Kessel Ferrari #8", base: "tricolor-works", fin: "gloss", ang: 25, sw: 0.07, pin: 2, asym: 0.45, curv: 0.2 },
  { label: "Pure Rxcing Block", insp: "GTWC Pure Rxcing #92", base: "solid-factory", fin: "satin", ang: 44, sw: 0.13, pin: 2, asym: 0.64, curv: 0.1, rearC: true },
  { label: "Triple Eight V-Cut", insp: "GTWC Triple Eight #888", base: "chevron-works", fin: "gloss", ang: -30, sw: 0.1, pin: 2, asym: 0, curv: 0.15, cWing: true },
  { label: "GruppeM Works Line", insp: "GTWC GruppeM AMG #130", base: "iracing-factory-08", fin: "metallic", ang: 22, sw: 0.06, pin: 2, asym: 0.42, curv: 0.12 },
  { label: "SRO Sprint Asymmetric", insp: "GTWC Europe Sprint Grid", base: "iracing-apex-04", fin: "gloss", ang: 34, sw: 0.1, pin: 3, asym: 0.55, curv: 0.16 },
  { label: "Spa 24H Pro Works", insp: "CrowdStrike 24H Spa", base: "night-spec-24h", fin: "carbon", ang: 28, sw: 0.08, pin: 2, asym: 0.5, curv: 0.18, cHood: true, cWing: true },
];

const IMSA_32: RawSpec[] = [
  { label: "Penske GTP Tri-Slash", insp: "IMSA Porsche Penske #6/#7", base: "endurance-split", fin: "gloss", ang: 31, sw: 0.11, pin: 3, asym: 0.52, curv: 0.08, rearC: true },
  { label: "Cadillac V-Series Block", insp: "IMSA Cadillac Racing #01", base: "iracing-apex-04", fin: "metallic", ang: 40, sw: 0.14, pin: 2, asym: 0.6, curv: 0, rearC: true },
  { label: "Wayne Taylor Wedge", insp: "IMSA WTRAndretti #10/#40", base: "chevron-works", fin: "gloss", ang: 26, sw: 0.1, pin: 2, asym: 0.46, curv: 0.16, cWing: true },
  { label: "Action Express Nose", insp: "IMSA Whelen Cadillac #31", base: "iracing-sprint-05", fin: "gloss", ang: -32, sw: 0.12, pin: 2, asym: 0, curv: 0.1 },
  { label: "BMW RLL M-Power Cut", insp: "IMSA BMW M Team RLL #24", base: "tricolor-works", fin: "gloss", ang: 34, sw: 0.09, pin: 3, asym: 0.54, curv: 0.12, cHood: true },
  { label: "Acura ARX-06 Spear", insp: "IMSA Acura GTP Meyer Shank", base: "iracing-blade-06", fin: "metallic", ang: 28, sw: 0.08, pin: 2, asym: 0.48, curv: 0.2 },
  { label: "Pratt Miller Corvette", insp: "IMSA Corvette Z06 GT3.R #3/#4", base: "endurance-split", fin: "gloss", ang: 29, sw: 0.1, pin: 2, asym: 0.5, curv: 0.06, cWing: true },
  { label: "Pfaff Tartan Diagonal", insp: "IMSA Pfaff Motorsports #9", base: "checkered-flag", fin: "gloss", ang: 45, sw: 0.11, pin: 2, asym: 0.52, curv: 0 },
  { label: "AO Racing Fang Split", insp: "IMSA AO Racing GTD Pro #77", base: "iracing-sprint-05", fin: "gloss", ang: -38, sw: 0.12, pin: 2, asym: 0, curv: 0.22 },
  { label: "Heart of Racing Split", insp: "IMSA Heart of Racing #23", base: "endurance-split", fin: "satin", ang: 24, sw: 0.09, pin: 2, asym: 0.48, curv: 0.14 },
  { label: "Paul Miller GTD Block", insp: "IMSA Paul Miller BMW #1", base: "iracing-gt-02", fin: "gloss", ang: 32, sw: 0.1, pin: 2, asym: 0.54, curv: 0.08, rearC: true },
  { label: "Vasser Sullivan V-Flow", insp: "IMSA Vasser Sullivan #14", base: "chevron-works", fin: "satin", ang: -35, sw: 0.11, pin: 2, asym: 0, curv: 0.12, cHood: true },
  { label: "Turner Motorsport Band", insp: "IMSA Turner BMW #96", base: "racing-stripes", fin: "gloss", ang: 20, sw: 0.1, pin: 3, asym: 0.44, curv: 0.06 },
  { label: "Wright Porsche Arch", insp: "IMSA Wright Motorsports #120", base: "solid-factory", fin: "gloss", ang: 27, sw: 0.08, pin: 2, asym: 0.45, curv: 0.24 },
  { label: "Forte Huracán Spear", insp: "IMSA Forte Racing #78", base: "iracing-blade-06", fin: "metallic", ang: 33, sw: 0.09, pin: 2, asym: 0.52, curv: 0.14 },
  { label: "Gradient NSX Ribbon", insp: "IMSA Gradient Acura #66", base: "speed-gradient", fin: "gloss", ang: 22, sw: 0.08, pin: 2, asym: 0, curv: 0.28 },
  { label: "Inception McLaren Cut", insp: "IMSA Inception #70", base: "apex-shards", fin: "satin", ang: 39, sw: 0.1, pin: 2, asym: 0.58, curv: 0.1, cHood: true },
  { label: "Conquest Corsa Flow", insp: "IMSA Conquest Ferrari #34", base: "iracing-works-01", fin: "gloss", ang: 25, sw: 0.07, pin: 2, asym: 0.46, curv: 0.18 },
  { label: "Cetilar Blue Sweep", insp: "IMSA Cetilar Ferrari #47", base: "pearl-shift", fin: "metallic", ang: 19, sw: 0.09, pin: 2, asym: 0, curv: 0.22 },
  { label: "Riley LMP2 Slash", insp: "IMSA Riley Motorsports #74", base: "endurance-split", fin: "gloss", ang: 34, sw: 0.11, pin: 2, asym: 0.55, curv: 0.08 },
  { label: "United Autosports USA", insp: "IMSA United LMP2 #2/#22", base: "tricolor-works", fin: "gloss", ang: 28, sw: 0.08, pin: 3, asym: 0.5, curv: 0.1 },
  { label: "Inter Europol Turbo", insp: "IMSA Inter Europol #52", base: "iracing-sprint-05", fin: "gloss", ang: -30, sw: 0.11, pin: 2, asym: 0.48, curv: 0.16 },
  { label: "Tower Motorsports Cut", insp: "IMSA Tower LMP2 #8", base: "iracing-gt-02", fin: "metallic", ang: 26, sw: 0.09, pin: 2, asym: 0.5, curv: 0.12 },
  { label: "Era Motorsport Geo", insp: "IMSA Era LMP2 #18", base: "neon-vector", fin: "gloss", ang: 37, sw: 0.1, pin: 2, asym: 0.56, curv: 0.22 },
  { label: "Mustang Multimatic Pro", insp: "IMSA Ford Multimatic #64/#65", base: "chevron-works", fin: "metallic", ang: 30, sw: 0.1, pin: 2, asym: 0.52, curv: 0.1, rearC: true },
  { label: "JDC-Miller Banana Nose", insp: "IMSA JDC-Miller 963 #85", base: "solid-factory", fin: "gloss", ang: 18, sw: 0.13, pin: 1, asym: 0.4, curv: 0.08 },
  { label: "Iron Dames Pink Wedge", insp: "IMSA Iron Dames #83", base: "apex-shards", fin: "gloss", ang: 36, sw: 0.1, pin: 2, asym: 0.54, curv: 0.14 },
  { label: "Kellymoss Carrera Band", insp: "IMSA Kellymoss #92", base: "iracing-rally-07", fin: "satin", ang: 21, sw: 0.07, pin: 2, asym: 0, curv: 0.12 },
  { label: "Magnus Racing Arch", insp: "IMSA Magnus Aston #44", base: "iracing-apex-04", fin: "satin", ang: -29, sw: 0.09, pin: 2, asym: 0.5, curv: -0.14 },
  { label: "Triarsi Competizione", insp: "IMSA Triarsi Ferrari #023", base: "tricolor-works", fin: "gloss", ang: 27, sw: 0.08, pin: 2, asym: 0.48, curv: 0.18 },
  { label: "AWA Corvette Spear", insp: "IMSA AWA #13/#17", base: "iracing-blade-06", fin: "gloss", ang: 33, sw: 0.09, pin: 2, asym: 0.52, curv: 0.12 },
  { label: "Daytona 24H Rolex Spec", insp: "IMSA Rolex 24 Daytona", base: "night-spec-24h", fin: "metallic", ang: 30, sw: 0.09, pin: 3, asym: 0.5, curv: 0.16, cHood: true, cWing: true },
];

const WEC_26: RawSpec[] = [
  { label: "AF Corse 499P Hyper-Band", insp: "FIA WEC Ferrari #50/#51", base: "racing-stripes", fin: "gloss", ang: 0, sw: 0.12, pin: 2, asym: 0, curv: 0, cWing: true },
  { label: "Toyota GR010 Gazoo Cut", insp: "FIA WEC Toyota Gazoo #7/#8", base: "endurance-split", fin: "matte", ang: 36, sw: 0.12, pin: 2, asym: 0.58, curv: 0.08, cHood: true, rearC: true },
  { label: "Hertz Team JOTA Gold", insp: "FIA WEC JOTA 963 #12/#38", base: "iracing-factory-08", fin: "metallic", ang: 18, sw: 0.06, pin: 2, asym: 0, curv: 0.1, cWing: true },
  { label: "Peugeot 9X8 Claw Slash", insp: "FIA WEC Peugeot Total #93/#94", base: "speed-lines-pro", fin: "satin", ang: 42, sw: 0.08, pin: 3, asym: 0.56, curv: 0.14, rearC: true },
  { label: "Alpine A424 Blue Arrow", insp: "FIA WEC Alpine Endurance #35/#36", base: "chevron-works", fin: "metallic", ang: 29, sw: 0.09, pin: 2, asym: 0, curv: 0.16 },
  { label: "BMW M Hybrid V8 Stealth", insp: "FIA WEC BMW M Team WRT #15/#20", base: "carbon-hood-roof", fin: "carbon", ang: 33, sw: 0.1, pin: 3, asym: 0.54, curv: 0.12, cHood: true, cWing: true },
  { label: "Lamborghini SC63 Verde", insp: "FIA WEC Lamborghini Iron Lynx #63", base: "iracing-sprint-05", fin: "gloss", ang: -31, sw: 0.1, pin: 2, asym: 0.5, curv: 0.1, rearC: true },
  { label: "Isotta Tricolore Line", insp: "FIA WEC Isotta Fraschini #11", base: "tricolor-works", fin: "gloss", ang: 22, sw: 0.07, pin: 3, asym: 0, curv: 0.08 },
  { label: "Valkyrie AMR Le Mans", insp: "FIA WEC Aston Martin Heart #007/#009", base: "iracing-enduro-03", fin: "metallic", ang: 25, sw: 0.08, pin: 2, asym: 0.45, curv: 0.18, cWing: true },
  { label: "Proton 963 Heritage", insp: "FIA WEC Proton Competition #99", base: "rothmans-classic", fin: "gloss", ang: 16, sw: 0.09, pin: 2, asym: 0, curv: 0.12 },
  { label: "TF Sport Corvette WEC", insp: "FIA WEC TF Sport #81/#82", base: "iracing-gt-02", fin: "gloss", ang: 28, sw: 0.09, pin: 2, asym: 0.48, curv: 0.1, cHood: true },
  { label: "Vista AF Corse Silver", insp: "FIA WEC Vista AF Corse #54/#55", base: "brushed-metal", fin: "metallic", ang: 24, sw: 0.08, pin: 2, asym: 0.44, curv: 0.15 },
  { label: "Manthey PureRxcing WEC", insp: "FIA WEC Manthey #91/#92", base: "endurance-split", fin: "satin", ang: 32, sw: 0.1, pin: 2, asym: 0.52, curv: 0.08 },
  { label: "Akkodis Lexus LMGT3", insp: "FIA WEC Akkodis ASP #78/#87", base: "apex-shards", fin: "gloss", ang: 35, sw: 0.1, pin: 2, asym: 0.55, curv: 0.12, rearC: true },
  { label: "United McLaren LMGT3", insp: "FIA WEC United Autosports #59/#95", base: "iracing-apex-04", fin: "gloss", ang: -27, sw: 0.11, pin: 2, asym: 0.5, curv: 0.1 },
  { label: "D'Station Aston Split", insp: "FIA WEC D'Station #777", base: "iracing-blade-06", fin: "metallic", ang: 30, sw: 0.09, pin: 2, asym: 0.48, curv: 0.14, cHood: true },
  { label: "Heart of Racing LMGT3", insp: "FIA WEC Heart of Racing #27", base: "endurance-split", fin: "satin", ang: 26, sw: 0.09, pin: 2, asym: 0.46, curv: 0.12 },
  { label: "Iron Lynx LMGT3 Flow", insp: "FIA WEC Iron Lynx #60", base: "solid-factory", fin: "gloss", ang: 38, sw: 0.08, pin: 2, asym: 0.56, curv: 0.2 },
  { label: "WRT LMGT3 M-Ribbon", insp: "FIA WEC Team WRT #31/#46", base: "iracing-rally-07", fin: "satin", ang: 29, sw: 0.09, pin: 3, asym: 0.52, curv: 0.16 },
  { label: "Signatech Endurance", insp: "ELMS / Le Mans Signatech", base: "iracing-enduro-03", fin: "metallic", ang: 20, sw: 0.08, pin: 2, asym: 0, curv: 0.14 },
  { label: "Algarve Pro Sweep", insp: "Le Mans 24H Algarve Pro #25", base: "speed-gradient", fin: "gloss", ang: 23, sw: 0.1, pin: 2, asym: 0.45, curv: 0.24 },
  { label: "COOL Racing Diagonal", insp: "ELMS / Le Mans COOL #37", base: "endurance-split", fin: "gloss", ang: -33, sw: 0.1, pin: 2, asym: 0.5, curv: -0.08 },
  { label: "Vector Sport Ribbon", insp: "Le Mans Vector Sport #10", base: "neon-vector", fin: "satin", ang: 27, sw: 0.07, pin: 2, asym: 0.48, curv: 0.2 },
  { label: "Sarthe 24H Night Carbon", insp: "24H Le Mans Night Stint", base: "carbon-exposed", fin: "carbon", ang: 31, sw: 0.07, pin: 2, asym: 0.5, curv: 0.12, cHood: true, cWing: true },
  { label: "Mulsanne Straight Aero", insp: "Le Mans Low-Drag Spec", base: "solid-factory", fin: "metallic", ang: 12, sw: 0.05, pin: 2, asym: 0, curv: 0.06 },
  { label: "Centenary Hyper-Crown", insp: "Le Mans Centenary Edition", base: "jps-pinstripe", fin: "gloss", ang: 24, sw: 0.08, pin: 3, asym: 0.46, curv: 0.14, cWing: true },
];

const CLASSIC_26: RawSpec[] = [
  { label: "Twin Le Mans Stripe", insp: "Clásico Shelby / Ford GT", base: "racing-stripes", fin: "gloss", ang: 0, sw: 0.1, pin: 2, asym: 0, curv: 0 },
  { label: "Triple Martini Ribbon", insp: "Clásico Martini Racing", base: "martini-heritage", fin: "gloss", ang: 0, sw: 0.08, pin: 3, asym: 0, curv: 0.14 },
  { label: "Gulf Center Heritage", insp: "Clásico Gulf Wyer #20", base: "gulf-classic", fin: "gloss", ang: 0, sw: 0.13, pin: 2, asym: 0, curv: 0 },
  { label: "JPS Twin Gold Line", insp: "Clásico Lotus JPS", base: "jps-pinstripe", fin: "gloss", ang: 0, sw: 0.03, pin: 2, asym: 0, curv: 0.04 },
  { label: "Rothmans Sweep Pro", insp: "Clásico Porsche 956/962", base: "rothmans-classic", fin: "gloss", ang: 18, sw: 0.09, pin: 3, asym: 0, curv: 0.12 },
  { label: "Renown 787B Diagonal", insp: "Clásico Le Mans 1991 #55", base: "apex-shards", fin: "gloss", ang: 42, sw: 0.12, pin: 2, asym: 0.55, curv: 0, rearC: true },
  { label: "Silk Cut Nose Wedge", insp: "Clásico Jaguar XJR-9", base: "iracing-sprint-05", fin: "gloss", ang: -28, sw: 0.12, pin: 2, asym: 0, curv: 0.06 },
  { label: "McLaren MP4 Chevron", insp: "Clásico Chevron Bicolor", base: "marlboro-chevron", fin: "gloss", ang: 45, sw: 0.14, pin: 1, asym: 0, curv: 0 },
  { label: "Williams FW Split", insp: "Clásico Tricolor 90s", base: "iracing-gt-02", fin: "gloss", ang: 20, sw: 0.09, pin: 2, asym: 0.48, curv: 0.08 },
  { label: "Brawn BGP Pinstripe", insp: "Clásico Minimal Flúor", base: "iracing-factory-08", fin: "gloss", ang: 14, sw: 0.04, pin: 2, asym: 0, curv: 0.08 },
  { label: "Falken Scallop Cut", insp: "Clásico Nürburgring 24H", base: "endurance-split", fin: "gloss", ang: 38, sw: 0.11, pin: 3, asym: 0.52, curv: 0, rearC: true },
  { label: "Castrol Twin Swoop", insp: "Clásico Supra / Celica GT", base: "castrol-wave", fin: "gloss", ang: 24, sw: 0.08, pin: 2, asym: 0, curv: 0.3 },
  { label: "Brumos Double Band", insp: "Clásico Brumos #59", base: "racing-stripes", fin: "gloss", ang: 0, sw: 0.07, pin: 3, asym: 0, curv: 0 },
  { label: "Newman Half-Split", insp: "Clásico Porsche 956 #7", base: "iracing-apex-04", fin: "gloss", ang: 30, sw: 0.11, pin: 2, asym: 0.5, curv: 0 },
  { label: "Kremer K3 Aero Flow", insp: "Clásico DRM / Le Mans", base: "topo-flow", fin: "gloss", ang: 22, sw: 0.09, pin: 2, asym: 0, curv: 0.24 },
  { label: "Advan Black/Red Split", insp: "Clásico Yokohama Advan", base: "endurance-split", fin: "satin", ang: -40, sw: 0.13, pin: 2, asym: 0.56, curv: 0, rearC: true },
  { label: "Calsonic Clean Works", insp: "Clásico JGTC GT500", base: "solid-factory", fin: "gloss", ang: 16, sw: 0.05, pin: 1, asym: 0, curv: 0.05 },
  { label: "Nismo Z-Tune Stripe", insp: "Clásico Nismo Omori", base: "iracing-blade-06", fin: "metallic", ang: 26, sw: 0.07, pin: 2, asym: 0.44, curv: 0.1 },
  { label: "Spoon Nose Contrast", insp: "Clásico Endurance Tsukuba", base: "carbon-hood-roof", fin: "satin", ang: 0, sw: 0.06, pin: 1, asym: 0, curv: 0, cHood: true },
  { label: "Mugen Twin Cut", insp: "Clásico Super GT", base: "tricolor-works", fin: "metallic", ang: 31, sw: 0.08, pin: 3, asym: 0.5, curv: 0.12 },
  { label: "Split-Livery 50/50", insp: "Clásico BAR / Bicolor longitudinal", base: "iracing-apex-04", fin: "gloss", ang: 0, sw: 0.04, pin: 2, asym: 0.5, curv: 0 },
  { label: "Offset Nose Pinstripe", insp: "Clásico Cunningham / NART", base: "racing-stripes", fin: "gloss", ang: 0, sw: 0.05, pin: 2, asym: 0.32, curv: 0 },
  { label: "Forged Stealth Pro", insp: "Variante Técnica Carbono Forjado", base: "forged-carbon", fin: "carbon", ang: 28, sw: 0.06, pin: 2, asym: 0.48, curv: 0.1, cHood: true, cWing: true },
  { label: "Brushed Titanium GT", insp: "Variante Técnica Metal Cepillado", base: "brushed-metal", fin: "metallic", ang: 20, sw: 0.05, pin: 2, asym: 0.42, curv: 0.08 },
  { label: "Circuit Halftone Pro", insp: "Variante Técnica Micro-Trama", base: "halftone-pro", fin: "satin", ang: 32, sw: 0.08, pin: 2, asym: 0.5, curv: 0.14 },
  { label: "Factory Zero Minimal", insp: "Fábrica Pura Sin Adornos", base: "solid-factory", fin: "gloss", ang: 0, sw: 0.02, pin: 0, asym: 0, curv: 0 },
  { label: "Spa 24H Night Reflex", insp: "GTWC Endurance Spa Nocturno", base: "iracing-apex-04", fin: "metallic", ang: 29, sw: 0.08, pin: 3, asym: 0.44, curv: 0.15, cWing: true },
  { label: "Monza Slipstream Cut", insp: "GTWC Monza Alta Velocidad", base: "carbon-hood-roof", fin: "gloss", ang: 16, sw: 0.07, pin: 2, asym: 0.36, curv: 0.11, cHood: true },
  { label: "Daytona 24H Banking", insp: "IMSA Rolex 24H GTP/GTD Pro", base: "tricolor-works", fin: "satin", ang: 34, sw: 0.09, pin: 2, asym: 0.52, curv: 0.12, rearC: true },
  { label: "Sebring Bump Aero", insp: "IMSA 12H Sebring Works", base: "forged-carbon", fin: "matte", ang: 24, sw: 0.08, pin: 3, asym: 0.40, curv: 0.09, cHood: true, cWing: true },
  { label: "Le Mans Mulsanne Line", insp: "FIA WEC 24H Le Mans Hypercar", base: "racing-stripes", fin: "metallic", ang: 14, sw: 0.07, pin: 3, asym: 0.34, curv: 0.18 },
  { label: "Fuji Dawn Works", insp: "FIA WEC 6H Fuji Oficial", base: "tricolor-works", fin: "gloss", ang: 22, sw: 0.07, pin: 2, asym: 0.48, curv: 0.14, rearC: true },
  { label: "Nürburgring Karussell", insp: "Clásico 24H Nordschleife", base: "brushed-metal", fin: "satin", ang: 27, sw: 0.08, pin: 2, asym: 0.45, curv: 0.10, cHood: true },
  { label: "Bathurst Mountain Chevron", insp: "Clásico 12H Mount Panorama", base: "halftone-pro", fin: "gloss", ang: 38, sw: 0.09, pin: 2, asym: 0.50, curv: 0.08, cWing: true },
];

const TOURING_12: RawSpec[] = [
  { label: "BRC Hyundai N Slash", insp: "TCR World Tour Hyundai #129", base: "iracing-rally-07", fin: "gloss", ang: 32, sw: 0.10, pin: 2, asym: 0.52, curv: 0.14 },
  { label: "Comtoyou Audi TCR Cut", insp: "TCR Europe Audi RS 3 LMS", base: "endurance-split", fin: "satin", ang: 38, sw: 0.11, pin: 2, asym: 0.56, curv: 0.06, rearC: true },
  { label: "JAS Honda HRC Ribbon", insp: "TCR Civic Type R #18", base: "tricolor-works", fin: "gloss", ang: 24, sw: 0.08, pin: 3, asym: 0.46, curv: 0.18 },
  { label: "Cyan Racing Lynk Aero", insp: "WTCR Cyan Racing #111", base: "solid-factory", fin: "satin", ang: 20, sw: 0.07, pin: 2, asym: 0.42, curv: 0.10 },
  { label: "Triple Eight Ampol Gen3", insp: "Supercars Triple Eight #88", base: "chevron-works", fin: "gloss", ang: 35, sw: 0.12, pin: 2, asym: 0.54, curv: 0.12, cWing: true },
  { label: "Tickford Mustang Arrow", insp: "Supercars Tickford #55", base: "iracing-sprint-05", fin: "metallic", ang: -28, sw: 0.10, pin: 2, asym: 0, curv: 0.10 },
  { label: "WSR BMW BTCC Blade", insp: "BTCC West Surrey #1", base: "iracing-blade-06", fin: "gloss", ang: 29, sw: 0.09, pin: 2, asym: 0.48, curv: 0.16 },
  { label: "NAPA Ford Focus Stripe", insp: "BTCC Alliance Racing #27", base: "racing-stripes", fin: "gloss", ang: 12, sw: 0.11, pin: 3, asym: 0, curv: 0.04 },
  { label: "Clio Cup Dual Arch", insp: "Renault Clio Cup Europe", base: "topo-flow", fin: "gloss", ang: 22, sw: 0.08, pin: 2, asym: 0.40, curv: 0.24 },
  { label: "MX-5 Global Cup Spear", insp: "Global Mazda MX-5 Cup", base: "iracing-gt-02", fin: "gloss", ang: -25, sw: 0.09, pin: 2, asym: 0, curv: 0.12 },
  { label: "GR86 Gazoo Cup Split", insp: "Toyota GR86 Cup", base: "endurance-split", fin: "satin", ang: 34, sw: 0.10, pin: 2, asym: 0.50, curv: 0.08, cHood: true },
  { label: "V8 Touring Heritage", insp: "Touring Car Heritage Pack", base: "rothmans-classic", fin: "gloss", ang: 16, sw: 0.09, pin: 2, asym: 0, curv: 0.10 },
];

const FORMULA_12: RawSpec[] = [
  { label: "SF23 Honda Mugen Nose", insp: "Super Formula #16 Team Mugen", base: "iracing-works-01", fin: "matte", ang: 18, sw: 0.08, pin: 2, asym: 0, curv: 0.12 },
  { label: "SF23 Tom's Blade", insp: "Super Formula #37 TOM'S", base: "iracing-blade-06", fin: "gloss", ang: 26, sw: 0.09, pin: 2, asym: 0.45, curv: 0.14 },
  { label: "SFL Motopark Arrow", insp: "Super Formula Lights", base: "chevron-works", fin: "gloss", ang: 22, sw: 0.07, pin: 2, asym: 0, curv: 0.18 },
  { label: "IndyCar Penske Wedge", insp: "IndyCar IR18 #2/#12", base: "endurance-split", fin: "metallic", ang: 30, sw: 0.10, pin: 2, asym: 0.50, curv: 0.06 },
  { label: "IndyCar McLaren Papaya", insp: "Arrow McLaren #5/#7", base: "iracing-apex-04", fin: "satin", ang: 34, sw: 0.11, pin: 2, asym: 0.52, curv: 0.10, cWing: true },
  { label: "FIA F4 Prema Tricolore", insp: "FIA F4 Prema Racing", base: "tricolor-works", fin: "gloss", ang: 15, sw: 0.07, pin: 3, asym: 0, curv: 0.10 },
  { label: "F1 Silver Arrow Halo", insp: "Formula Works Silver/Teal", base: "brushed-metal", fin: "metallic", ang: 14, sw: 0.05, pin: 2, asym: 0, curv: 0.16, cHood: true },
  { label: "F1 Papaya Carbon Cut", insp: "Formula Works Papaya/Carbon", base: "carbon-hood-roof", fin: "matte", ang: 28, sw: 0.09, pin: 2, asym: 0.48, curv: 0.12, cWing: true },
  { label: "F1 Rosso Monza Stripe", insp: "Formula Scuderia Works", base: "solid-factory", fin: "gloss", ang: 0, sw: 0.06, pin: 2, asym: 0, curv: 0, cWing: true },
  { label: "F1 Bulls Matte Spear", insp: "Formula Midnight Matte", base: "iracing-sprint-05", fin: "matte", ang: -24, sw: 0.10, pin: 2, asym: 0, curv: 0.10 },
  { label: "FF1600 Club Twin", insp: "Ray FF1600 Festival", base: "racing-stripes", fin: "gloss", ang: 0, sw: 0.09, pin: 2, asym: 0, curv: 0 },
  { label: "Formula Vee Retro Line", insp: "Formula Vee Classic", base: "jps-pinstripe", fin: "gloss", ang: 0, sw: 0.04, pin: 2, asym: 0, curv: 0.06 },
];

const SIM_12: RawSpec[] = [
  { label: "iRacing Default #01 Works", insp: "Esquema Oficial Simulador (Placas Libres)", base: "iracing-works-01", fin: "gloss", ang: 22, sw: 0.08, pin: 2, asym: 0.42, curv: 0.10 },
  { label: "iRacing Default #02 GT", insp: "Esquema Simulador GT3/GT4", base: "iracing-gt-02", fin: "gloss", ang: 28, sw: 0.09, pin: 2, asym: 0.46, curv: 0.12 },
  { label: "iRacing Default #03 Enduro", insp: "Esquema Simulador Resistencia", base: "iracing-enduro-03", fin: "satin", ang: 32, sw: 0.10, pin: 2, asym: 0.50, curv: 0.08, rearC: true },
  { label: "iRacing Default #04 Apex", insp: "Esquema Simulador Apex Split", base: "iracing-apex-04", fin: "gloss", ang: 36, sw: 0.10, pin: 2, asym: 0.54, curv: 0.10 },
  { label: "iRacing Default #05 Sprint", insp: "Esquema Simulador Sprint", base: "iracing-sprint-05", fin: "gloss", ang: -30, sw: 0.11, pin: 2, asym: 0, curv: 0.12 },
  { label: "iRacing Default #06 Blade", insp: "Esquema Simulador Blade", base: "iracing-blade-06", fin: "metallic", ang: 26, sw: 0.08, pin: 2, asym: 0.48, curv: 0.16 },
  { label: "iRacing Default #07 Rally", insp: "Esquema Simulador Turismos/TCR", base: "iracing-rally-07", fin: "gloss", ang: 20, sw: 0.08, pin: 3, asym: 0.44, curv: 0.10 },
  { label: "iRacing Default #08 Factory", insp: "Esquema Simulador Fábrica Limpia", base: "iracing-factory-08", fin: "gloss", ang: 14, sw: 0.05, pin: 2, asym: 0, curv: 0.08 },
  { label: "iRacing Cup Dual Stripe", insp: "Esquema Predeterminado Porsche Cup", base: "racing-stripes", fin: "gloss", ang: 0, sw: 0.09, pin: 2, asym: 0, curv: 0 },
  { label: "iRacing Prototype Nose", insp: "Esquema Predeterminado GTP/LMP2", base: "carbon-hood-roof", fin: "satin", ang: 24, sw: 0.08, pin: 2, asym: 0.46, curv: 0.12, cHood: true },
  { label: "iRacing Formula Nose", insp: "Esquema Predeterminado Open Wheel", base: "chevron-works", fin: "gloss", ang: 18, sw: 0.07, pin: 2, asym: 0, curv: 0.14 },
  { label: "iRacing Dazzle Test", insp: "Camuflaje de Pruebas Pre-Temporada", base: "dazzle-test", fin: "matte", ang: 40, sw: 0.10, pin: 1, asym: 0.50, curv: 0.06 },
];

function buildCatalog(): PatternRecipe116[] {
  const out: PatternRecipe116[] = [];
  let idx = 1;
  const pushGroup = (list: RawSpec[], cat: Pattern116Category, prefix: string) => {
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const code = `#${String(idx).padStart(3, "0")}`;
      out.push({
        id: `p116-${prefix}-${String(i + 1).padStart(2, "0")}`,
        code,
        label: `${code} · ${r.label}`,
        cat,
        inspiration: r.insp,
        basePattern: r.base,
        finish: r.fin,
        cutAngle: r.ang,
        stripeWidth: r.sw,
        pinstripeCount: r.pin,
        asymSplit: r.asym,
        flowCurvature: r.curv,
        carbonHood: Boolean(r.cHood),
        carbonWing: Boolean(r.cWing),
        rearContrast: Boolean(r.rearC),
      });
      idx++;
    }
  };
  pushGroup(GTWC_32, "gtwc", "gtwc");
  pushGroup(IMSA_32, "imsa", "imsa");
  pushGroup(WEC_26, "wec", "wec");
  pushGroup(TOURING_12, "touring", "tcr");
  pushGroup(FORMULA_12, "formula", "frm");
  pushGroup(SIM_12, "sim", "sim");
  pushGroup(CLASSIC_26, "classic", "clas");
  return out;
}

export const PATTERNS_116_CATALOG: PatternRecipe116[] = buildCatalog();

/**
 * Compiles a PatternRecipe116 + live PaletteConfig into a crisp FreeformVectorRecipe
 * so every pattern adapts dynamically when the user changes Primary/Secondary/Accent/Detail colors!
 */
export function compilePattern116ToVectorRecipe(pat: PatternRecipe116, palette: PaletteConfig): FreeformVectorRecipe {
  const shapes: FreeformVectorShape[] = [];
  const rad = (pat.cutAngle * Math.PI) / 180;
  const dy = Math.tan(rad) * 0.36;

  // 1. Asymmetric factory block or rear contrast block
  if (pat.asymSplit > 0.05) {
    const sx = pat.asymSplit;
    shapes.push({
      type: "factoryAsymBlock",
      target: "full",
      color: palette.secondary,
      color2: palette.accent,
      opacity: 0.97,
      points: [
        [Math.max(0, sx - dy * 0.5), 0],
        [1, 0],
        [1, pat.rearContrast ? 1 : 0.62],
        [Math.max(0, Math.min(1, sx + dy * 0.5)), pat.rearContrast ? 1 : 0.48],
      ],
    });
  } else if (pat.rearContrast) {
    shapes.push({
      type: "aeroPolygon",
      target: "full",
      color: palette.secondary,
      color2: palette.accent,
      opacity: 0.97,
      points: [
        [0, 0.58],
        [1, Math.max(0.25, 0.58 - dy)],
        [1, 1],
        [0, 1],
      ],
    });
  }

  // 2. Center classic stripe OR flowing aero cuts on left/right doors
  if (Math.abs(pat.cutAngle) <= 4 && pat.asymSplit === 0 && pat.stripeWidth >= 0.04) {
    shapes.push({
      type: "classicStripe",
      target: "full",
      color: palette.accent,
      color2: pat.pinstripeCount >= 2 ? palette.detail : undefined,
      opacity: 1,
      strokeWidth: pat.stripeWidth,
      points: [
        [0.5, 0],
        [0.5, 1],
      ],
    });
  } else if (pat.stripeWidth > 0.025) {
    const bend = pat.flowCurvature;
    shapes.push({
      type: "aeroFlowCut",
      target: "leftSide",
      color: palette.accent,
      color2: palette.detail,
      opacity: 1,
      strokeWidth: pat.stripeWidth,
      points: [
        [0.03, Math.max(0.12, Math.min(0.88, 0.68 + dy * 0.35))],
        [0.5, Math.max(0.1, Math.min(0.9, 0.48 - bend))],
        [0.97, Math.max(0.12, Math.min(0.88, 0.32 - dy * 0.35))],
      ],
    });
    shapes.push({
      type: "aeroFlowCut",
      target: "rightSide",
      color: palette.accent,
      color2: palette.detail,
      opacity: 1,
      strokeWidth: pat.stripeWidth,
      points: [
        [0.03, Math.max(0.12, Math.min(0.88, 0.32 - dy * 0.35))],
        [0.5, Math.max(0.1, Math.min(0.9, 0.52 + bend))],
        [0.97, Math.max(0.12, Math.min(0.88, 0.68 + dy * 0.35))],
      ],
    });
  }

  // 3. Precision pinstripes (double/triple) on hood, roof, and rear wing
  if (pat.pinstripeCount >= 1) {
    shapes.push({
      type: "chevronSweep",
      target: "hood",
      color: palette.accent,
      color2: palette.detail,
      opacity: 0.98,
      strokeWidth: Math.max(0.028, pat.stripeWidth * 0.46),
    });
  }
  if (pat.pinstripeCount >= 2) {
    shapes.push({
      type: "precisionPinstripePair",
      target: "roof",
      color: palette.detail,
      color2: palette.accent,
      opacity: 0.92,
      strokeWidth: 0.022,
      points: [
        [0.06, 0.16],
        [0.94, 0.16],
      ],
    });
    shapes.push({
      type: "precisionPinstripePair",
      target: "rearWing",
      color: palette.accent,
      color2: palette.detail,
      opacity: 0.95,
      strokeWidth: 0.045,
      points: [
        [0.05, 0.2],
        [0.95, 0.2],
      ],
    });
  }
  if (pat.pinstripeCount >= 3) {
    shapes.push({
      type: "bezierRibbon",
      target: "full",
      color: palette.detail,
      color2: palette.accent,
      opacity: 0.78,
      strokeWidth: 0.018,
      points: [
        [0, 0.28],
        [0.35, Math.max(0.06, 0.28 - pat.flowCurvature)],
        [0.65, Math.min(0.94, 0.62 + pat.flowCurvature)],
        [1, 0.62],
      ],
    });
  }

  // 4. Carbon aero zones
  if (pat.carbonHood) {
    shapes.push({ type: "carbonWeave", target: "hood", color: "#121722", color2: "#242e40", opacity: 0.84, density: 20 });
  }
  if (pat.carbonWing) {
    shapes.push({ type: "carbonWeave", target: "rearWing", color: "#0f141d", color2: "#222b3b", opacity: 0.88, density: 22 });
  }

  return {
    id: pat.id,
    title: pat.label,
    prompt: `${pat.label} (${pat.inspiration})`,
    seed: 116,
    source: "local-vector",
    palette: { ...palette },
    finish: pat.finish,
    shapes,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Local Continuous Feedback Store in IndexedDB (favorites, usage, custom recipes)
// ─────────────────────────────────────────────────────────────────────────────
const PAT_IDB_NAME = "mmt_skins_patterns_feedback_v1";
const PAT_IDB_STORE = "state";
const PAT_IDB_KEY = "feedback_v1";

export type PatternSortMode = "all" | "best" | "popular" | "recent";

export interface PatternFeedbackState {
  favorites: string[];
  usageCounts: Record<string, number>;
  exportCounts?: Record<string, number>;
  lastUsedAt?: Record<string, number>;
  customRecipes: PatternRecipe116[];
}

const DEFAULT_FEEDBACK: PatternFeedbackState = {
  favorites: [],
  usageCounts: {},
  exportCounts: {},
  lastUsedAt: {},
  customRecipes: [],
};

/**
 * 100% Local-First Quality Score (0..100) for automatic "Mejores / Top" detection:
 * evaluates aero cut sharpness, pinstripe definition, carbon/contrast depth,
 * active car category coherence, and manual ★ Top/favorite boost.
 */
export function computePatternQualityScore(
  pat: PatternRecipe116,
  activeCarCategory = "",
  isFavorite = false,
): number {
  let score = 58;
  // Balanced motorsport aero cut angle (12–38 deg)
  const ang = Math.abs(pat.cutAngle || 0);
  if (ang >= 12 && ang <= 38) score += 9;
  else if (ang === 0 && pat.stripeWidth >= 0.05) score += 6;
  // Crisp stripe weight & precision pinstripes
  if (pat.stripeWidth >= 0.05 && pat.stripeWidth <= 0.11) score += 7;
  if (pat.pinstripeCount >= 2) score += 7;
  if (pat.pinstripeCount >= 3) score += 3;
  // Aero depth accents (carbon hood/wing, rear contrast, asymmetric works split)
  if (pat.carbonHood) score += 4;
  if (pat.carbonWing) score += 3;
  if (pat.rearContrast) score += 4;
  if (pat.asymSplit > 0.25) score += 3;
  // Active car series coherence boost
  const catLow = activeCarCategory.toLowerCase();
  if (
    (catLow.includes("gt3") && (pat.cat === "gtwc" || pat.cat === "imsa")) ||
    ((catLow.includes("gtp") || catLow.includes("lmp")) && (pat.cat === "wec" || pat.cat === "imsa")) ||
    ((catLow.includes("fórmula") || catLow.includes("formula")) && pat.cat === "formula") ||
    ((catLow.includes("tcr") || catLow.includes("producción") || catLow.includes("tour")) && pat.cat === "touring")
  ) {
    score += 7;
  }
  if (isFavorite) score += 18;
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * 100% Local-First Popularity Pattern Score based on IndexedDB usage frequency,
 * .TGA exports, manual ★ favorites, cloned/mutated recipes, and style recurrence
 * in the user's historical Megacarpeta.
 */
export function computePatternPopularityScore(
  pat: PatternRecipe116,
  feedback: PatternFeedbackState,
  megaStyleCounts: Record<string, number> = {},
): number {
  const uses = feedback.usageCounts?.[pat.id] || 0;
  const exports = feedback.exportCounts?.[pat.id] || 0;
  const isFav = feedback.favorites.includes(pat.id);
  const styleHits = (megaStyleCounts[pat.basePattern] || 0) + (megaStyleCounts[pat.finish] || 0) * 0.5;
  const customBonus = pat.cat === "custom" ? 10 : 0;
  return Math.round(uses * 14 + exports * 22 + (isFav ? 24 : 0) + styleHits * 3 + customBonus);
}

function openPatIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = indexedDB.open(PAT_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PAT_IDB_STORE)) {
        db.createObjectStore(PAT_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Error abriendo IndexedDB de patrones"));
  });
}

export async function loadPatternFeedbackState(): Promise<PatternFeedbackState> {
  try {
    const db = await openPatIdb();
    return await new Promise<PatternFeedbackState>((resolve) => {
      const tx = db.transaction(PAT_IDB_STORE, "readonly");
      const getReq = tx.objectStore(PAT_IDB_STORE).get(PAT_IDB_KEY);
      getReq.onsuccess = () => {
        const v = getReq.result as Partial<PatternFeedbackState> | undefined;
        resolve({
          favorites: Array.isArray(v?.favorites) ? v.favorites : [],
          usageCounts: v?.usageCounts && typeof v.usageCounts === "object" ? v.usageCounts : {},
          customRecipes: Array.isArray(v?.customRecipes) ? v.customRecipes : [],
        });
      };
      getReq.onerror = () => resolve({ ...DEFAULT_FEEDBACK });
    });
  } catch {
    return { ...DEFAULT_FEEDBACK };
  }
}

export async function savePatternFeedbackState(state: PatternFeedbackState): Promise<void> {
  try {
    const db = await openPatIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PAT_IDB_STORE, "readwrite");
      tx.objectStore(PAT_IDB_STORE).put(state, PAT_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal IndexedDB write error
  }
}

export function cloneOrMutatePatternRecipe(
  source: PatternRecipe116,
  mutate: boolean,
  customCount: number,
): PatternRecipe116 {
  const num = customCount + 1;
  const code = `#C${String(num).padStart(2, "0")}`;
  const jitter = (range: number) => (Math.random() - 0.5) * 2 * range;
  const cleanBaseName = source.label.replace(/^#[A-Z0-9]+\s*·\s*/, "");
  if (!mutate) {
    return {
      ...source,
      id: `p116-cust-${Date.now().toString(36)}`,
      code,
      label: `${code} · Clon ${cleanBaseName}`,
      cat: "custom",
    };
  }
  const finishes: FinishType[] = ["gloss", "satin", "metallic", "matte", "carbon"];
  return {
    ...source,
    id: `p116-mut-${Date.now().toString(36)}`,
    code,
    label: `${code} · Evo ${cleanBaseName}`,
    cat: "custom",
    finish: Math.random() > 0.6 ? finishes[Math.floor(Math.random() * finishes.length)] : source.finish,
    cutAngle: Math.max(-55, Math.min(55, Math.round(source.cutAngle + jitter(22)))),
    stripeWidth: Math.max(0.03, Math.min(0.18, Number((source.stripeWidth + jitter(0.04)).toFixed(3)))),
    pinstripeCount: (Math.min(3, Math.max(1, source.pinstripeCount + (Math.random() > 0.5 ? 1 : -1))) as 0 | 1 | 2 | 3),
    asymSplit: source.asymSplit > 0 ? Math.max(0.25, Math.min(0.72, Number((source.asymSplit + jitter(0.14)).toFixed(2)))) : Math.random() > 0.5 ? 0.5 : 0,
    flowCurvature: Math.max(-0.3, Math.min(0.3, Number((source.flowCurvature + jitter(0.15)).toFixed(2)))),
    carbonHood: Math.random() > 0.65 ? !source.carbonHood : source.carbonHood,
    rearContrast: Math.random() > 0.6 ? !source.rearContrast : source.rearContrast,
  };
}

// Fast lazy thumbnail renderer with memory cache
const thumbDataUrlCache = new Map<string, string>();
const MINI_ZONES: Record<ZoneKey, ZoneRect> = {
  hood: { key: "hood", label: "Hood", x: 0.1, y: 0.1, w: 0.35, h: 0.8 },
  roof: { key: "roof", label: "Roof", x: 0.45, y: 0.2, w: 0.25, h: 0.6 },
  leftSide: { key: "leftSide", label: "Left", x: 0.05, y: 0.15, w: 0.9, h: 0.7 },
  rightSide: { key: "rightSide", label: "Right", x: 0.05, y: 0.15, w: 0.9, h: 0.7 },
  rearWing: { key: "rearWing", label: "Wing", x: 0.75, y: 0.1, w: 0.2, h: 0.8 },
  mirrors: { key: "mirrors", label: "Mirrors", x: 0.3, y: 0.05, w: 0.1, h: 0.1 },
  frontBumper: { key: "frontBumper", label: "Front", x: 0.02, y: 0.2, w: 0.12, h: 0.6 },
  rearBumper: { key: "rearBumper", label: "Rear", x: 0.86, y: 0.2, w: 0.12, h: 0.6 },
  numberPlateLeft: { key: "numberPlateLeft", label: "Plate L", x: 0.4, y: 0.35, w: 0.15, h: 0.3 },
  numberPlateRight: { key: "numberPlateRight", label: "Plate R", x: 0.4, y: 0.35, w: 0.15, h: 0.3 },
};

export function renderPattern116Thumbnail(canvas: HTMLCanvasElement, pat: PatternRecipe116, palette: PaletteConfig): void {
  const key = `${pat.id}::${palette.primary}_${palette.secondary}_${palette.accent}_${palette.detail}`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width || 84;
  const h = canvas.height || 44;

  const cached = thumbDataUrlCache.get(key);
  if (cached) {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    };
    img.src = cached;
    return;
  }

  const sq = document.createElement("canvas");
  sq.width = 96;
  sq.height = 96;
  const sctx = sq.getContext("2d");
  if (!sctx) return;
  sctx.fillStyle = palette.primary;
  sctx.fillRect(0, 0, 96, 96);
  const vec = compilePattern116ToVectorRecipe(pat, palette);
  renderFreeformVectorRecipe(sctx, vec, 96, MINI_ZONES);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(sq, 0, 20, 96, 56, 0, 0, w, h);
  try {
    if (thumbDataUrlCache.size > 450) thumbDataUrlCache.clear();
    thumbDataUrlCache.set(key, canvas.toDataURL("image/webp", 0.8));
  } catch {
    // Ignore DataURL cache error
  }
}
