import assert from "node:assert/strict";
import { MockTelemetryProvider, MOCK_SESSION_INFO_YAML } from "../src/irsdk/mock-telemetry.ts";
import { IrsdkClient } from "../src/irsdk/irsdk-client.ts";
import { computeDynamicIRatingTable } from "../src/irsdk/irating-calc.ts";
import {
  buildSpectatorOverlayModel,
  detectSpectatorFocus,
  estimateFocusedIRatingDelta,
} from "../src/irsdk/spectator-overlay.ts";

console.log("➡️  Spectator overlay + Elo iRating...");

const table = computeDynamicIRatingTable(
  [
    { carIdx: 1, classKey: "GT3", position: 1, iRating: 4000 },
    { carIdx: 2, classKey: "GT3", position: 2, iRating: 2000 },
    { carIdx: 3, classKey: "GT3", position: 3, iRating: 1500 },
  ],
  { sessionType: "Race" },
);
const leader = table.get(1);
const last = table.get(3);
assert.ok(leader && leader.delta !== null);
assert.ok(last && last.delta !== null);
assert.ok((leader?.delta ?? 0) > 0, "El líder con iRating alto aún puede ganar poco o positivo según SOF");
assert.ok((last?.delta ?? 0) < (leader?.delta ?? 0) || (last?.delta ?? 0) <= 0);

const practice = computeDynamicIRatingTable(
  [
    { carIdx: 1, classKey: "GT3", position: 1, iRating: 4000 },
    { carIdx: 2, classKey: "GT3", position: 2, iRating: 2000 },
  ],
  { sessionType: "Practice" },
);
assert.equal(practice.get(1)?.delta, null);

const provider = new MockTelemetryProvider();
const client = new IrsdkClient();
client.updateSessionInfo(MOCK_SESSION_INFO_YAML, 1);
const frame = provider.nextFrame();
const own = client.processTelemetryFrame(frame);
const ownFocus = detectSpectatorFocus(own);
assert.equal(ownFocus.spectating, false);

const spectatingState = {
  ...own,
  camCarIdx: 29,
  playerCarIdx: 3,
};
const focus = detectSpectatorFocus(spectatingState);
assert.equal(focus.spectating, true);
assert.equal(focus.focusedCarIdx, 29);

const delta = estimateFocusedIRatingDelta(spectatingState);
assert.ok(delta === null || Number.isFinite(delta));

const model = buildSpectatorOverlayModel(spectatingState, "Grid");
assert.ok(model);
assert.equal(model?.spectating, true);
assert.ok(model?.iRatingDeltaText);
assert.ok(!/NaN|undefined/i.test(JSON.stringify(model)));

console.log("   ✅ Espectador: custId/cámara, Elo y modelo sin NaN.");
