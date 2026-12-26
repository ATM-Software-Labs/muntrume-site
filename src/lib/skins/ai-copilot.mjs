const ALLOWED_COMMANDS = new Set([
  "setPalette",
  "applyPreset",
  "assignLogoSlot",
  "setNumber",
  "toggleLayer",
  "undoLastAiAction",
]);

const HEX_RE = /^#[0-9a-f]{6}$/i;
const FORBIDDEN_RE = /<script|javascript:|https?:\/\//i;

export function validateAiCommand(cmd) {
  if (!cmd || typeof cmd !== "object") {
    return { ok: false, error: "Invalid command payload" };
  }
  if (!ALLOWED_COMMANDS.has(cmd.type)) {
    return { ok: false, error: `Command not allowed: ${String(cmd.type)}` };
  }
  const serialized = JSON.stringify(cmd);
  if (FORBIDDEN_RE.test(serialized)) {
    return { ok: false, error: "Forbidden HTML/JS/external URL in command" };
  }
  if (cmd.type === "setPalette") {
    for (const k of ["base", "accent", "detail"]) {
      if (cmd[k] !== undefined && !HEX_RE.test(cmd[k])) {
        return { ok: false, error: `Invalid hex color for ${k}` };
      }
    }
  }
  if (cmd.type === "setNumber") {
    if (!Number.isInteger(cmd.number) || cmd.number < 1 || cmd.number > 999) {
      return { ok: false, error: "Number must be an integer between 1 and 999" };
    }
  }
  return { ok: true, command: cmd };
}

export function createAiEditorState(initial) {
  let state = {
    palette: { base: "#111827", accent: "#ef4444", detail: "#f8fafc" },
    preset: "endurance",
    number: 16,
    slots: {},
    layers: {},
    ...initial,
  };
  const history = [];

  return {
    getState: () => structuredClone(state),
    dispatch(rawCmd) {
      const check = validateAiCommand(rawCmd);
      if (!check.ok) return { ok: false, error: check.error, state: structuredClone(state) };
      const cmd = check.command;
      if (cmd.type === "undoLastAiAction") {
        if (history.length > 0) state = history.pop();
        return { ok: true, state: structuredClone(state) };
      }
      history.push(structuredClone(state));
      if (cmd.type === "setPalette") {
        state = {
          ...state,
          palette: {
            base: cmd.base ?? state.palette.base,
            accent: cmd.accent ?? state.palette.accent,
            detail: cmd.detail ?? state.palette.detail,
          },
        };
      } else if (cmd.type === "applyPreset") {
        state = { ...state, preset: String(cmd.presetId || state.preset) };
      } else if (cmd.type === "assignLogoSlot") {
        state = {
          ...state,
          slots: {
            ...state.slots,
            [cmd.slotId]: { logoHash: cmd.logoHash, tone: cmd.tone || "original" },
          },
        };
      } else if (cmd.type === "setNumber") {
        state = { ...state, number: cmd.number };
      } else if (cmd.type === "toggleLayer") {
        state = {
          ...state,
          layers: { ...state.layers, [cmd.layerId]: Boolean(cmd.visible) },
        };
      }
      return { ok: true, state: structuredClone(state) };
    },
  };
}
