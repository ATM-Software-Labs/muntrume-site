/**
 * MMT Sync — Mock iRacing SDK Session & Telemetry Generator (Bloque 1)
 * Simulates a realistic multiclass IMSA race (GTP, LMP2, GT3) at Sebring
 * with 16 drivers, dynamic relative wraparound, pit stops, and fuel burn.
 */

import type { IrsdkTelemetryFrame, SessionInfoState } from "./types";
import { parseSessionInfoYaml } from "./yaml-parser";

export const MOCK_SESSION_INFO_YAML = `
WeekendInfo:
  TrackName: "sebring international raceway"
  TrackConfigName: "international"
  TrackID: 95
  Category: "Road"
  TrackLength: "6.02 km"
  TrackPitSpeedLimit: "72.00 kph"
  SessionType: "Race"

DriverInfo:
  DriverCarIdx: 3
  DriverCarEstLapTime: 118.4
  Drivers:
  - CarIdx: 0
    UserName: "Pace Car"
    CarNumber: "0"
    CarPath: "safetycar"
    CarClassShortName: "PACE"
    CarIsPaceCar: 1
    IsSpectator: 0
  - CarIdx: 1
    UserName: "Mathieu Jaminet"
    AbbrevName: "M. Jaminet"
    CarNumber: "6"
    CarPath: "porsche963gtp"
    CarScreenName: "Porsche 963 GTP"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.2
    IRating: 6240
    LicString: "A 4.99"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 2
    UserName: "Felipe Nasr"
    AbbrevName: "F. Nasr"
    CarNumber: "7"
    CarPath: "porsche963gtp"
    CarScreenName: "Porsche 963 GTP"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.5
    IRating: 5890
    LicString: "A 4.85"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 3
    UserName: "Alberto Trujillo"
    AbbrevName: "Alberto"
    CarNumber: "16"
    CarPath: "fordmustanggt3"
    CarScreenName: "Ford Mustang GT3"
    CarScreenNameShort: "Mustang GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.5
    IRating: 3532
    LicString: "A 3.90"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 4
    UserName: "Renger van der Zande"
    AbbrevName: "R. v.d. Zande"
    CarNumber: "01"
    CarPath: "cadillacvseriesrgtp"
    CarScreenName: "Cadillac V-Series.R"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.8
    IRating: 5120
    LicString: "B 3.45"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 5
    UserName: "Ben Keating"
    AbbrevName: "B. Keating"
    CarNumber: "52"
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 113.2
    IRating: 4100
    LicString: "B 3.60"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 6
    UserName: "Eduardo"
    AbbrevName: "Eduardo"
    CarNumber: "22"
    CarPath: "mclaren720sgt3evo"
    CarScreenName: "McLaren 720S GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.5
    IRating: 4650
    LicString: "A 4.60"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 7
    UserName: "Daniel Juncadella"
    AbbrevName: "D. Juncadella"
    CarNumber: "97"
    CarPath: "mercedesamggt3"
    CarScreenName: "Mercedes-AMG GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.8
    IRating: 4950
    LicString: "B 3.85"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 8
    UserName: "Mateo Berbis"
    AbbrevName: "M. Berbis"
    CarNumber: "1"
    CarPath: "porsche992rgt3"
    CarScreenName: "Porsche 911 GT3 R"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.3
    IRating: 6100
    LicString: "A 4.95"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 9
    UserName: "Kevin Estre"
    AbbrevName: "K. Estre"
    CarNumber: "912"
    CarPath: "porsche992rgt3"
    CarScreenName: "Porsche 992 GT3 R"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.4
    IRating: 5800
    LicString: "A 4.88"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 10
    UserName: "Alex Riberas"
    AbbrevName: "A. Riberas"
    CarNumber: "23"
    CarPath: "amvantageevogt3"
    CarScreenName: "Aston Martin Vantage GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 120.1
    IRating: 3450
    LicString: "B 3.80"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 11
    UserName: "Albert Costa"
    AbbrevName: "A. Costa"
    CarNumber: "34"
    CarPath: "ferrari296gt3"
    CarScreenName: "Ferrari 296 GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.6
    IRating: 4890
    LicString: "A 4.65"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 12
    UserName: "Spectator Admin"
    CarNumber: "999"
    CarPath: "camera"
    CarClassShortName: "SPEC"
    CarIsPaceCar: 0
    IsSpectator: 1
  - CarIdx: 13
    UserName: "Dave Cam"
    AbbrevName: "D. Cam"
    CarNumber: "71"
    CarPath: "bmwmhybridv8"
    CarScreenName: "BMW M Hybrid V8"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.9
    IRating: 4320
    LicString: "A 4.42"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 14
    UserName: "Suellio Almeida"
    AbbrevName: "S. Almeida"
    CarNumber: "10"
    CarPath: "cadillacvseriesrgtp"
    CarScreenName: "Cadillac V-Series.R"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.6
    IRating: 5480
    LicString: "A 4.91"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 15
    UserName: "Basic Ollie"
    AbbrevName: "B. Ollie"
    CarNumber: "88"
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 113.6
    IRating: 3920
    LicString: "A 4.18"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 16
    UserName: "Dan Suzuki"
    AbbrevName: "D. Suzuki"
    CarNumber: "32"
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 113.7
    IRating: 4260
    LicString: "A 4.55"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 17
    UserName: "Heikki360"
    AbbrevName: "Heikki360"
    CarNumber: "64"
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 114.0
    IRating: 3680
    LicString: "B 3.74"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 18
    UserName: "Matt Malone"
    AbbrevName: "M. Malone"
    CarNumber: "44"
    CarPath: "ferrari296gt3"
    CarScreenName: "Ferrari 296 GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 120.2
    IRating: 3590
    LicString: "A 4.12"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 19
    UserName: "Quirkitized"
    AbbrevName: "Quirkitized"
    CarNumber: "19"
    CarPath: "porsche992rgt3"
    CarScreenName: "Porsche 992 GT3 R"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 120.5
    IRating: 3210
    LicString: "B 3.58"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 20
    UserName: "Misha Charoudin"
    AbbrevName: "M. Charoudin"
    CarNumber: "77"
    CarPath: "bmwm4gt3"
    CarScreenName: "BMW M4 GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 120.0
    IRating: 3840
    LicString: "A 3.96"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 21
    UserName: "Digoracing"
    AbbrevName: "Digoracing"
    CarNumber: "55"
    CarPath: "mercedesamggt3"
    CarScreenName: "Mercedes-AMG GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 120.3
    IRating: 3390
    LicString: "B 3.91"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 22
    UserName: "Max Verstappen"
    AbbrevName: "M. Verstappen"
    CarNumber: "33"
    CarPath: "acuraarx06gtp"
    CarScreenName: "Acura ARX-06 GTP"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.0
    IRating: 9450
    LicString: "A 4.99"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 23
    UserName: "Josh Rogers"
    AbbrevName: "J. Rogers"
    CarNumber: "92"
    CarPath: "ferrari499p"
    CarScreenName: "Ferrari 499P"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.1
    IRating: 10120
    LicString: "A 4.99"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 24
    UserName: "Sebastian Job"
    AbbrevName: "S. Job"
    CarNumber: "20"
    CarPath: "porsche963gtp"
    CarScreenName: "Porsche 963 GTP"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.3
    IRating: 9880
    LicString: "A 4.99"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 25
    UserName: "Chris Lulham"
    AbbrevName: "C. Lulham"
    CarNumber: "42"
    CarPath: "cadillacvseriesrgtp"
    CarScreenName: "Cadillac V-Series.R"
    CarClassShortName: "GTP"
    CarClassColor: 0xe11d48
    CarClassEstLapTime: 108.4
    IRating: 8760
    LicString: "A 4.92"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 26
    UserName: "Gustavo Ariel"
    AbbrevName: "G. Ariel"
    CarNumber: "14"
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 113.1
    IRating: 8420
    LicString: "A 4.84"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 27
    UserName: "Yohann Harth"
    AbbrevName: "Y. Harth"
    CarNumber: "66"
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 113.3
    IRating: 7910
    LicString: "A 4.71"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 28
    UserName: "Beckham Jacir"
    AbbrevName: "B. Jacir"
    CarNumber: "18"
    CarPath: "mclaren720sgt3evo"
    CarScreenName: "McLaren 720S GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.5
    IRating: 6840
    LicString: "A 4.66"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 29
    UserName: "Mitchell deJong"
    AbbrevName: "M. deJong"
    CarNumber: "27"
    CarPath: "lamborghinievogt3"
    CarScreenName: "Lamborghini Huracán EVO2"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.6
    IRating: 8250
    LicString: "A 4.89"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 30
    UserName: "Casey Kirwan"
    AbbrevName: "C. Kirwan"
    CarNumber: "95"
    CarPath: "chevroletcorvettez06gt3r"
    CarScreenName: "Corvette Z06 GT3.R"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.7
    IRating: 7620
    LicString: "A 4.77"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 31
    UserName: "Kevin Ellis Jr"
    AbbrevName: "K. Ellis Jr"
    CarNumber: "81"
    CarPath: "audir8lmsevo2gt3"
    CarScreenName: "Audi R8 LMS EVO II GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.8
    IRating: 8910
    LicString: "A 4.94"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 32
    UserName: "Jimmy Broadbent"
    AbbrevName: "J. Broadbent"
    CarNumber: "87"
    CarPath: "mercedesamggt3"
    CarScreenName: "Mercedes-AMG GT3 Evo"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 120.4
    IRating: 4480
    LicString: "B 3.88"
    CarIsPaceCar: 0
    IsSpectator: 0
  - CarIdx: 33
    UserName: "Daniel Morad"
    AbbrevName: "D. Morad"
    CarNumber: "57"
    CarPath: "mercedesamggt3"
    CarScreenName: "Mercedes-AMG GT3 Evo"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.4
    IRating: 7340
    LicString: "A 4.82"
    CarIsPaceCar: 0
    IsSpectator: 0

SessionInfo:
  - SessionNum: 1
    SessionType: "Qualify"
    ResultsPositions:
    - Position: 1
      ClassPosition: 4
      CarIdx: 3
      FastestTime: 119.210
    - Position: 2
      ClassPosition: 1
      CarIdx: 29
      FastestTime: 118.880
    - Position: 3
      ClassPosition: 2
      CarIdx: 6
      FastestTime: 119.040
  - SessionNum: 2
    SessionType: "Race"

QualifyResultsInfo:
  Results:
  - Position: 0
    ClassPosition: 3
    CarIdx: 3
    FastestTime: 119.210
  - Position: 1
    ClassPosition: 0
    CarIdx: 29
    FastestTime: 118.880
  - Position: 2
    ClassPosition: 1
    CarIdx: 6
    FastestTime: 119.040
  - Position: 3
    ClassPosition: 2
    CarIdx: 31
    FastestTime: 0.000
`;

export class MockTelemetryProvider {
  private sessionState: SessionInfoState;
  private currentTick: number = 0;
  private fuelRemaining: number = 48.5;
  private completedLaps: number = 3;

  constructor() {
    this.sessionState = parseSessionInfoYaml(MOCK_SESSION_INFO_YAML, 1);
  }

  public getSessionInfo(): SessionInfoState {
    return this.sessionState;
  }

  /**
   * Generates next simulated frame at ~10-15 Hz
   */
  public nextFrame(isReplay: boolean = false, onPit: boolean = false): IrsdkTelemetryFrame {
    this.currentTick += 0.1;
    const t = this.currentTick;

    // Simulate player active car (CarIdx 3 - Alberto)
    const activeCarIdx = 3;
    const playerDistPct = ((t * 0.008) % 1.0);

    // Cars around track with realistic speed offsets
    const carIdxLapDistPct = new Array(64).fill(-1);
    const carIdxPosition = new Array(64).fill(0);
    const carIdxClassPosition = new Array(64).fill(0);
    const carIdxF2Time = new Array(64).fill(0);
    const carIdxEstTime = new Array(64).fill(119.5);
    const carIdxBestLapTime = new Array(64).fill(0);
    const carIdxLastLapTime = new Array(64).fill(0);
    const carIdxLap = new Array(64).fill(this.completedLaps);
    const carIdxOnPitRoad = new Array(64).fill(false);
    const carIdxTrackSurface = new Array(64).fill(3);

    // GTP (9 cars — realistic mixed Elo deltas: P1 Jaminet +, P2 Nasr +, P3 Rogers -)
    const gtpOrder: Array<[number, number, number, number, number]> = [
      [1, 0.35, 108.192, 108.450, 0.00],    // P1 Mathieu Jaminet (6240) -> +iR
      [2, 0.335, 108.310, 108.540, 1.45],   // P2 Felipe Nasr (5890) -> +iR
      [23, 0.320, 108.090, 108.310, 2.90],  // P3 Josh Rogers (10120) -> -iR
      [22, 0.305, 108.010, 108.250, 4.10],  // P4 Max Verstappen (9450)
      [24, 0.290, 108.260, 108.490, 5.80],  // P5 Sebastian Job (9880)
      [25, 0.275, 108.410, 108.660, 7.25],  // P6 Chris Lulham (8760)
      [14, 0.260, 108.640, 108.880, 9.10],  // P7 Suellio Almeida (5480)
      [4, 0.245, 108.750, 109.010, 11.40],  // P8 Renger van der Zande (5120)
      [13, 0.230, 108.920, 109.180, 14.20], // P9 Dave Cam (4320)
    ];
    gtpOrder.forEach(([idx, off, best, last, gap], i) => {
      carIdxLapDistPct[idx] = ((t * 0.010 + off) % 1.0);
      carIdxPosition[idx] = i + 1;
      carIdxClassPosition[idx] = i + 1;
      carIdxBestLapTime[idx] = best;
      carIdxLastLapTime[idx] = last;
      carIdxF2Time[idx] = gap;
    });

    // LMP2 (6 cars — realistic mixed Elo deltas: P1 Dan Suzuki +, P2 Gustavo Ariel -, P3 Yohann Harth -)
    const lmp2Order: Array<[number, number, number, number, number]> = [
      [16, 0.16, 113.210, 113.480, 18.20],  // P1 Dan Suzuki (4260) -> +iR
      [26, 0.14, 113.090, 113.340, 19.65],  // P2 Gustavo Ariel (8420) -> -iR
      [27, 0.12, 113.280, 113.520, 21.40],  // P3 Yohann Harth (7910) -> -iR
      [5, 0.10, 113.420, 113.680, 23.10],   // P4 Ben Keating (4100)
      [15, 0.08, 113.610, 113.840, 25.50],  // P5 Basic Ollie (3920)
      [17, 0.06, 114.050, 114.280, 28.60],  // P6 Heikki360 (3680)
    ];
    lmp2Order.forEach(([idx, off, best, last, gap], i) => {
      carIdxLapDistPct[idx] = ((t * 0.009 + off) % 1.0);
      carIdxPosition[idx] = 10 + i;
      carIdxClassPosition[idx] = i + 1;
      carIdxBestLapTime[idx] = best;
      carIdxLastLapTime[idx] = last;
      carIdxF2Time[idx] = gap;
    });

    // GT3 (17 cars — MMT trio #1 Mateo P1, #16 Alberto P3, #22 Eduardo P4; mixed Elo deltas +/-)
    const gt3Order: Array<[number, number, number, number, number, boolean?]> = [
      [8, 0.035, 119.240, 119.410, 34.10],       // P1 Mateo Berbis #1 (Porsche 911 GT3 R, 6100) -> +iR
      [29, 0.014, 119.390, 119.550, 35.40],      // P2 Mitchell deJong #27 (Huracán EVO2, 8250) -> +iR
      [3, 0.000, 119.510, 119.680, 36.25, onPit],// P3 Alberto Trujillo #16 (Mustang GT3, 3532) -> +iR
      [6, -0.012, 119.560, 119.740, 37.10],      // P4 Eduardo #22 (McLaren 720S GT3, 4650) -> +iR
      [31, -0.024, 119.640, 119.860, 38.45],     // P5 Kevin Ellis Jr #81 (Audi R8 LMS EVO II, 8910) -> -iR
      [30, -0.042, 119.720, 119.990, 40.20],     // P6 Casey Kirwan #95 (Corvette Z06 GT3.R, 7620) -> -iR
      [33, -0.060, 119.440, 119.710, 42.10],     // P7 Daniel Morad #57 (AMG GT3 Evo, 7340)
      [28, -0.078, 119.530, 119.790, 44.00],     // P8 Beckham Jacir #18 (McLaren 720S GT3, 6840)
      [9, -0.096, 119.690, 119.920, 46.15],      // P9 Kevin Estre #912 (Porsche 992 GT3 R, 5800)
      [7, -0.114, 119.780, 119.980, 48.30],      // P10 Daniel Juncadella #97 (AMG GT3, 4950)
      [11, -0.132, 119.620, 119.850, 50.60],     // P11 Albert Costa #34 (Ferrari 296 GT3, 4890)
      [32, -0.150, 120.410, 120.690, 53.20],     // P12 Jimmy Broadbent #87 (AMG GT3 Evo, 4480)
      [20, -0.172, 119.980, 120.210, 56.10],     // P13 Misha Charoudin #77 (BMW M4 GT3, 3840)
      [18, -0.194, 120.240, 120.490, 59.50],     // P14 Matt Malone #44 (Ferrari 296 GT3, 3590)
      [10, -0.216, 120.110, 135.200, 64.40, true], // P15 Alex Riberas #23 (Aston Martin, 3450, PIT)
      [21, -0.240, 120.360, 120.610, 67.90],     // P16 Digoracing #55 (AMG GT3, 3390)
      [19, -0.265, 120.520, 120.780, 71.40],     // P17 Quirkitized #19 (Porsche 992 GT3 R, 3210)
    ];
    gt3Order.forEach(([idx, relOff, best, last, gap, pit], i) => {
      carIdxLapDistPct[idx] = ((playerDistPct + relOff + 1.0) % 1.0);
      carIdxPosition[idx] = 16 + i;
      carIdxClassPosition[idx] = i + 1;
      carIdxBestLapTime[idx] = best;
      carIdxLastLapTime[idx] = last;
      carIdxF2Time[idx] = gap;
      if (pit) carIdxOnPitRoad[idx] = true;
    });

    // Fuel simulation (slow drain of ~3.15 L/lap)
    this.fuelRemaining = Math.max(5.0, this.fuelRemaining - 0.003);

    return {
      sessionTime: 1200 + t,
      sessionTimeRemain: 1800 - t,
      sessionLapsRemainEx: 15,
      sessionState: 4, // Racing
      sessionFlags: 0x00000004, // Green flag
      sessionNum: 2,

      camCarIdx: activeCarIdx,
      playerCarIdx: activeCarIdx,
      isReplayPlaying: isReplay,
      onPitRoad: onPit,

      speedKmh: 165 + Math.sin(t * 1.5) * 60,
      rpm: 7200 + Math.sin(t * 1.5) * 1100,
      gear: 4,
      throttle: Math.max(0, Math.sin(t * 1.5)),
      brake: Math.max(0, -Math.sin(t * 1.5)),
      clutch: 0,
      steering: Math.sin(t * 0.8) * 0.35,
      carLeftRight: 1,

      fuelLevel: this.fuelRemaining,
      fuelLevelPct: this.fuelRemaining / 100.0,
      trackTempC: 31.4,
      airTempC: 22.8,
      windKmh: 11,
      precipitationPct: 0,
      trackWetness: 1,
      displayUnits: 1,
      tireTempsC: [86, 88, 84, 84, 87, 82, 79, 81, 77, 78, 80, 76],
      tireWearPct: [92, 90, 88, 87],

      carIdxLapDistPct,
      carIdxPosition,
      carIdxClassPosition,
      carIdxF2Time,
      carIdxEstTime,
      carIdxBestLapTime,
      carIdxLastLapTime,
      carIdxLap,
      carIdxOnPitRoad,
      carIdxTrackSurface,
    };
  }
}
