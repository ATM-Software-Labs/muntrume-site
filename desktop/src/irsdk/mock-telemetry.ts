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
    LicString: "P 4.99"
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
    IRating: 2840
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
    CarPath: "dallarap217"
    CarScreenName: "Dallara P217 LMP2"
    CarClassShortName: "LMP2"
    CarClassColor: 0x10b981
    CarClassEstLapTime: 113.5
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
    CarPath: "bmwm4gt3"
    CarScreenName: "BMW M4 GT3"
    CarClassShortName: "GT3"
    CarClassColor: 0x38bdf8
    CarClassEstLapTime: 119.3
    IRating: 6100
    LicString: "P 4.95"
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
    LicString: "P 4.91"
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
    CarNumber: "33"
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
    LicString: "P 4.99"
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
    LicString: "P 4.99"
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
    LicString: "P 4.99"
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
    LicString: "P 4.89"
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
    LicString: "P 4.94"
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
  SessionType: "Race"
  SessionNum: 2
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

    // GTPs (Cars 1, 2, 4)
    carIdxLapDistPct[1] = ((t * 0.010 + 0.35) % 1.0);
    carIdxPosition[1] = 1;
    carIdxClassPosition[1] = 1;
    carIdxBestLapTime[1] = 108.192;
    carIdxLastLapTime[1] = 108.450;
    carIdxF2Time[1] = 0;

    carIdxLapDistPct[2] = ((t * 0.010 + 0.33) % 1.0);
    carIdxPosition[2] = 2;
    carIdxClassPosition[2] = 2;
    carIdxBestLapTime[2] = 108.410;
    carIdxLastLapTime[2] = 108.620;
    carIdxF2Time[2] = 2.15;

    carIdxLapDistPct[4] = ((t * 0.010 + 0.30) % 1.0);
    carIdxPosition[4] = 3;
    carIdxClassPosition[4] = 3;
    carIdxBestLapTime[4] = 108.750;
    carIdxLastLapTime[4] = 109.010;
    carIdxF2Time[4] = 5.40;

    // LMP2s (Cars 5, 6)
    carIdxLapDistPct[5] = ((t * 0.009 + 0.15) % 1.0);
    carIdxPosition[5] = 4;
    carIdxClassPosition[5] = 1;
    carIdxBestLapTime[5] = 113.120;
    carIdxF2Time[5] = 14.20;

    carIdxLapDistPct[6] = ((t * 0.009 + 0.12) % 1.0);
    carIdxPosition[6] = 5;
    carIdxClassPosition[6] = 2;
    carIdxBestLapTime[6] = 113.480;
    carIdxF2Time[6] = 17.80;

    // GT3s (Cars 8, 9, 3-Alberto, 7, 11, 10)
    // Car 8 (P1 GT3)
    carIdxLapDistPct[8] = ((playerDistPct + 0.035) % 1.0);
    carIdxPosition[8] = 6;
    carIdxClassPosition[8] = 1;
    carIdxBestLapTime[8] = 119.240;
    carIdxLastLapTime[8] = 119.410;
    carIdxF2Time[8] = 32.10;

    // Car 9 (P2 GT3, immediately ahead of Alberto)
    carIdxLapDistPct[9] = ((playerDistPct + 0.012) % 1.0);
    carIdxPosition[9] = 7;
    carIdxClassPosition[9] = 2;
    carIdxBestLapTime[9] = 119.390;
    carIdxLastLapTime[9] = 119.550;
    carIdxF2Time[9] = 34.60;

    // Car 3 (Alberto - P3 GT3)
    carIdxLapDistPct[3] = playerDistPct;
    carIdxPosition[3] = 8;
    carIdxClassPosition[3] = 3;
    carIdxBestLapTime[3] = 119.510;
    carIdxLastLapTime[3] = 119.680;
    carIdxF2Time[3] = 35.85;
    carIdxOnPitRoad[3] = onPit;

    // Car 7 (P4 GT3, immediately behind Alberto)
    carIdxLapDistPct[7] = ((playerDistPct - 0.015 + 1.0) % 1.0);
    carIdxPosition[7] = 9;
    carIdxClassPosition[7] = 4;
    carIdxBestLapTime[7] = 119.780;
    carIdxLastLapTime[7] = 119.920;
    carIdxF2Time[7] = 37.10;

    // Car 11 (P5 GT3)
    carIdxLapDistPct[11] = ((playerDistPct - 0.038 + 1.0) % 1.0);
    carIdxPosition[11] = 10;
    carIdxClassPosition[11] = 5;
    carIdxBestLapTime[11] = 119.620;
    carIdxLastLapTime[11] = 119.850;
    carIdxF2Time[11] = 39.95;

    // Car 10 (P6 GT3, in pit)
    carIdxLapDistPct[10] = ((playerDistPct - 0.080 + 1.0) % 1.0);
    carIdxPosition[10] = 11;
    carIdxClassPosition[10] = 6;
    carIdxBestLapTime[10] = 120.110;
    carIdxLastLapTime[10] = 135.200;
    carIdxF2Time[10] = 55.40;
    carIdxOnPitRoad[10] = true;

    // Streamers — GTP (14: Suellio, 13: Dave Cam)
    carIdxLapDistPct[14] = ((t * 0.010 + 0.28) % 1.0);
    carIdxPosition[14] = 12;
    carIdxClassPosition[14] = 4;
    carIdxBestLapTime[14] = 108.640;
    carIdxLastLapTime[14] = 108.880;
    carIdxF2Time[14] = 7.90;

    carIdxLapDistPct[13] = ((t * 0.010 + 0.25) % 1.0);
    carIdxPosition[13] = 13;
    carIdxClassPosition[13] = 5;
    carIdxBestLapTime[13] = 108.920;
    carIdxLastLapTime[13] = 109.180;
    carIdxF2Time[13] = 11.40;

    // Streamers — LMP2 (15: Basic Ollie, 16: Dan Suzuki, 17: Heikki360)
    carIdxLapDistPct[15] = ((t * 0.009 + 0.09) % 1.0);
    carIdxPosition[15] = 14;
    carIdxClassPosition[15] = 3;
    carIdxBestLapTime[15] = 113.610;
    carIdxLastLapTime[15] = 113.840;
    carIdxF2Time[15] = 21.10;

    carIdxLapDistPct[16] = ((t * 0.009 + 0.06) % 1.0);
    carIdxPosition[16] = 15;
    carIdxClassPosition[16] = 4;
    carIdxBestLapTime[16] = 113.740;
    carIdxLastLapTime[16] = 113.990;
    carIdxF2Time[16] = 24.30;

    carIdxLapDistPct[17] = ((t * 0.009 + 0.03) % 1.0);
    carIdxPosition[17] = 16;
    carIdxClassPosition[17] = 5;
    carIdxBestLapTime[17] = 114.050;
    carIdxLastLapTime[17] = 114.280;
    carIdxF2Time[17] = 28.60;

    // Streamers — GT3 (20: Misha, 18: Matt Malone, 21: Digoracing, 19: Quirkitized)
    carIdxLapDistPct[20] = ((playerDistPct - 0.110 + 1.0) % 1.0);
    carIdxPosition[20] = 17;
    carIdxClassPosition[20] = 7;
    carIdxBestLapTime[20] = 119.980;
    carIdxLastLapTime[20] = 120.210;
    carIdxF2Time[20] = 58.10;

    carIdxLapDistPct[18] = ((playerDistPct - 0.135 + 1.0) % 1.0);
    carIdxPosition[18] = 18;
    carIdxClassPosition[18] = 8;
    carIdxBestLapTime[18] = 120.240;
    carIdxLastLapTime[18] = 120.490;
    carIdxF2Time[18] = 61.50;

    carIdxLapDistPct[21] = ((playerDistPct - 0.160 + 1.0) % 1.0);
    carIdxPosition[21] = 19;
    carIdxClassPosition[21] = 9;
    carIdxBestLapTime[21] = 120.360;
    carIdxLastLapTime[21] = 120.610;
    carIdxF2Time[21] = 64.90;

    carIdxLapDistPct[19] = ((playerDistPct - 0.185 + 1.0) % 1.0);
    carIdxPosition[19] = 20;
    carIdxClassPosition[19] = 10;
    carIdxBestLapTime[19] = 120.520;
    carIdxLastLapTime[19] = 120.780;
    carIdxF2Time[19] = 68.40;

    // Extra GTP (22..25)
    carIdxLapDistPct[22] = ((t * 0.010 + 0.42) % 1.0);
    carIdxPosition[22] = 21;
    carIdxClassPosition[22] = 6;
    carIdxBestLapTime[22] = 108.010;
    carIdxLastLapTime[22] = 108.250;
    carIdxF2Time[22] = 12.10;

    carIdxLapDistPct[23] = ((t * 0.010 + 0.40) % 1.0);
    carIdxPosition[23] = 22;
    carIdxClassPosition[23] = 7;
    carIdxBestLapTime[23] = 108.090;
    carIdxLastLapTime[23] = 108.310;
    carIdxF2Time[23] = 12.80;

    carIdxLapDistPct[24] = ((t * 0.010 + 0.38) % 1.0);
    carIdxPosition[24] = 23;
    carIdxClassPosition[24] = 8;
    carIdxBestLapTime[24] = 108.260;
    carIdxLastLapTime[24] = 108.490;
    carIdxF2Time[24] = 13.40;

    carIdxLapDistPct[25] = ((t * 0.010 + 0.36) % 1.0);
    carIdxPosition[25] = 24;
    carIdxClassPosition[25] = 9;
    carIdxBestLapTime[25] = 108.410;
    carIdxLastLapTime[25] = 108.660;
    carIdxF2Time[25] = 14.00;

    // Extra LMP2 (26..27)
    carIdxLapDistPct[26] = ((t * 0.009 + 0.19) % 1.0);
    carIdxPosition[26] = 25;
    carIdxClassPosition[26] = 6;
    carIdxBestLapTime[26] = 113.090;
    carIdxLastLapTime[26] = 113.340;
    carIdxF2Time[26] = 29.80;

    carIdxLapDistPct[27] = ((t * 0.009 + 0.17) % 1.0);
    carIdxPosition[27] = 26;
    carIdxClassPosition[27] = 7;
    carIdxBestLapTime[27] = 113.280;
    carIdxLastLapTime[27] = 113.520;
    carIdxF2Time[27] = 30.90;

    // Extra GT3 (28..33)
    carIdxLapDistPct[28] = ((playerDistPct - 0.210 + 1.0) % 1.0);
    carIdxPosition[28] = 27;
    carIdxClassPosition[28] = 11;
    carIdxBestLapTime[28] = 119.530;
    carIdxLastLapTime[28] = 119.790;
    carIdxF2Time[28] = 70.20;

    carIdxLapDistPct[29] = ((playerDistPct - 0.235 + 1.0) % 1.0);
    carIdxPosition[29] = 28;
    carIdxClassPosition[29] = 12;
    carIdxBestLapTime[29] = 119.610;
    carIdxLastLapTime[29] = 119.860;
    carIdxF2Time[29] = 72.10;

    carIdxLapDistPct[30] = ((playerDistPct - 0.260 + 1.0) % 1.0);
    carIdxPosition[30] = 29;
    carIdxClassPosition[30] = 13;
    carIdxBestLapTime[30] = 119.720;
    carIdxLastLapTime[30] = 119.990;
    carIdxF2Time[30] = 74.00;

    carIdxLapDistPct[31] = ((playerDistPct - 0.285 + 1.0) % 1.0);
    carIdxPosition[31] = 30;
    carIdxClassPosition[31] = 14;
    carIdxBestLapTime[31] = 119.840;
    carIdxLastLapTime[31] = 120.110;
    carIdxF2Time[31] = 76.30;

    carIdxLapDistPct[32] = ((playerDistPct - 0.310 + 1.0) % 1.0);
    carIdxPosition[32] = 31;
    carIdxClassPosition[32] = 15;
    carIdxBestLapTime[32] = 120.410;
    carIdxLastLapTime[32] = 120.690;
    carIdxF2Time[32] = 79.10;

    carIdxLapDistPct[33] = ((playerDistPct - 0.335 + 1.0) % 1.0);
    carIdxPosition[33] = 32;
    carIdxClassPosition[33] = 16;
    carIdxBestLapTime[33] = 119.440;
    carIdxLastLapTime[33] = 119.710;
    carIdxF2Time[33] = 81.40;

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
