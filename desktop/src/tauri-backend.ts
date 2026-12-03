import { inTauri } from "./env";
import { isHudOverlayWindow } from "./env";
import { IrsdkClient, type IrsdkTelemetryFrame } from "./irsdk";
import type { Backend, IbtSessionMeta, IbtSessionReport, IracingPathsStatus, LiveSample, Settings, SettingsPatch, StagedFile, UploadInput } from "./types";

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: call } = await import("@tauri-apps/api/core");
  return call<T>(command, args);
}

export function createTauriBackend(): Backend {
  const refreshers = new Set<() => void>();
  const stagedListeners = new Set<(file: StagedFile) => void>();
  const notices = new Set<(message: string) => void>();
  const updates = new Set<(version: string) => void>();
  const liveListeners = new Set<(sample: LiveSample) => void>();
  const iracingStatusListeners = new Set<(status: string) => void>();
  let wired = false;

  async function wire(): Promise<void> {
    if (wired || !inTauri()) return;
    wired = true;
    const { listen } = await import("@tauri-apps/api/event");
    await listen("mmt-refresh", () => refreshers.forEach((cb) => cb()));
    await listen<StagedFile>("mmt-staged", (event) => stagedListeners.forEach((cb) => cb(event.payload)));
    await listen<string>("mmt-notice", (event) => notices.forEach((cb) => cb(event.payload)));
    await listen<string>("mmt-update", (event) => updates.forEach((cb) => cb(event.payload)));
    await listen<LiveSample>("mmt-live", (event) => liveListeners.forEach((cb) => cb(event.payload)));
    await listen<string>("mmt-iracing-status", (event) => iracingStatusListeners.forEach((cb) => cb(event.payload)));
    await listen<{ update: number; yaml: string }>("mmt-session-info", (event) => {
      IrsdkClient.getInstance().updateSessionInfo(event.payload.yaml, event.payload.update);
    });
    await listen<IrsdkTelemetryFrame>("mmt-irsdk-frame", (event) => {
      IrsdkClient.getInstance().processTelemetryFrame(event.payload);
    });
    if (isHudOverlayWindow()) {
      const pending = (window as Window & { __MMT_OVERLAY_LAYOUT__?: Promise<void> }).__MMT_OVERLAY_LAYOUT__;
      if (pending) await pending.catch(() => {});
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      await invoke("notify_overlay_ready").catch(() => {});
      requestAnimationFrame(() => {
        const root = document.documentElement;
        root.style.transform = "translateZ(0)";
        void root.offsetHeight;
        requestAnimationFrame(() => {
          root.style.transform = "";
        });
      });
    }
  }

  return {
    snapshot: () => invoke("snapshot"),
    authStart: () => invoke("auth_start"),
    authCancel: () => invoke("auth_cancel"),
    authPoll: () => invoke("auth_poll"),
    openVerify: () => invoke("open_verify"),
    logout: () => invoke("logout"),
    syncNow: () => invoke("sync_now"),
    saveSettings: (patch: SettingsPatch) => invoke<Settings>("save_settings", { patch }),
    pickFolder: () => invoke("pick_folder"),
    detectFolder: () => invoke("detect_folder"),
    detectIracingPaths: () => invoke<IracingPathsStatus>("detect_iracing_paths"),
    pickSto: () => invoke("pick_sto"),
    clearStaged: () => invoke("clear_staged"),
    upload: (input: UploadInput) =>
      invoke("upload_staged", {
        carFolder: input.carFolder,
        track: input.track,
        kind: input.kind,
        notes: input.notes,
      }),
    installUpdate: () => invoke("install_update"),
    inspectConfig: () => invoke("inspect_config"),
    detectHardware: () => invoke("detect_hardware"),
    checkIracing: () => invoke<string>("check_iracing_status"),
    toggleOverlay: (show: boolean) => invoke<boolean>("toggle_overlay", { show }),
    recenterOverlay: () => invoke<boolean>("recenter_overlay"),
    setOverlayEdit: (editing: boolean) => invoke("set_overlay_edit", { editing }),
    setMainTelemetry: (enabled: boolean) => invoke("set_main_telemetry", { enabled }),
    sendIracingPitFuel: (liters: number) => invoke("send_iracing_pit_fuel", { liters }),
    sendIracingPitClearTires: () => invoke("send_iracing_pit_clear_tires"),
    readLatestIbt: () => invoke<IbtSessionReport | null>("read_latest_ibt"),
    listIbtSessions: () => invoke<IbtSessionMeta[]>("list_ibt_sessions"),
    readIbtFile: (path: string) => invoke<IbtSessionReport | null>("read_ibt_file", { path }),
    quit: () => invoke("quit"),
    onRefresh(cb) {
      void wire();
      refreshers.add(cb);
      return () => refreshers.delete(cb);
    },
    onStaged(cb) {
      void wire();
      stagedListeners.add(cb);
      return () => stagedListeners.delete(cb);
    },
    onNotice(cb) {
      void wire();
      notices.add(cb);
      return () => notices.delete(cb);
    },
    onUpdate(cb) {
      void wire();
      updates.add(cb);
      return () => updates.delete(cb);
    },
    onLive(cb) {
      void wire();
      liveListeners.add(cb);
      return () => liveListeners.delete(cb);
    },
    onIracingStatus(cb) {
      void wire();
      iracingStatusListeners.add(cb);
      return () => iracingStatusListeners.delete(cb);
    },
  };
}
