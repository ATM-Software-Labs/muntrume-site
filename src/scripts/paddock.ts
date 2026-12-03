const WS_URL = "wss://api.muntru.me/api/paddock/ws";
const NOTES_KEY = "muntrume_sala_notes_v1";
const MAX_NOTES = 50;
const MAX_SETUPS = 30;

interface PaddockMessage {
  t?: string;
  slug?: string;
  online?: boolean;
  text?: string;
  file?: string;
  car?: string;
  track?: string;
  server?: string;
  telemetry?: string;
  author?: string;
  name?: string;
  ts?: number | string;
  at?: number | string;
  date?: number | string;
  id?: string | number;
}

interface FeedItem {
  id: string;
  text: string;
  slug: string;
  author: string;
  ts: number;
  /** true cuando el servidor no envió fecha y se usa la hora de recepción */
  received: boolean;
}

type LiveMode = "live" | "retry" | "off";
type Pilot = { slug: string; name: string; role: string; dorsal: string };

let socket: WebSocket | null = null;
let delay = 1000;
let timer = 0;
let liveMode: LiveMode = "off";
let signedInRoom = false;
let activeSlug = "";
let pilots: Pilot[] = [];
let notes: FeedItem[] = [];
let setups: FeedItem[] = [];
let seq = 0;

const $ = (id: string): HTMLElement | null => document.getElementById(id);

function text(id: string, value: string): void {
  const el = $(id);
  if (el) el.textContent = value;
}

function pilotName(slug: string): string {
  return pilots.find((p: Pilot) => p.slug === slug)?.name ?? "";
}

function readPilots(): Pilot[] {
  const out: Pilot[] = [];
  document.querySelectorAll<HTMLElement>("[data-pilot]").forEach((el: HTMLElement) => {
    out.push({
      slug: el.dataset.pilot ?? "",
      name: el.dataset.name ?? "",
      role: el.dataset.role ?? "",
      dorsal: el.dataset.dorsal ?? "",
    });
  });
  return out;
}

function toMillis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString("es-ES", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return new Date(ts).toISOString();
  }
}

function buildItem(msg: PaddockMessage, value: string): FeedItem {
  const slug = typeof msg.slug === "string" && pilots.some((p: Pilot) => p.slug === msg.slug) ? msg.slug : "";
  const explicit = [msg.author, msg.name].find((v): v is string => typeof v === "string" && v.trim().length > 0);
  const author = explicit?.trim() ?? (slug ? pilotName(slug) : "");
  const sent = toMillis(msg.ts) ?? toMillis(msg.at) ?? toMillis(msg.date);
  seq += 1;
  return {
    id: msg.id !== undefined ? `s${String(msg.id)}` : `l${Date.now().toString(36)}${seq}`,
    text: value.trim(),
    slug,
    author,
    ts: sent ?? Date.now(),
    received: sent === null,
  };
}

function loadNotes(): FeedItem[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((n: unknown): n is FeedItem => !!n && typeof (n as FeedItem).text === "string" && typeof (n as FeedItem).ts === "number")
      .map((n: FeedItem) => ({
        id: String(n.id ?? ""),
        text: n.text,
        slug: typeof n.slug === "string" ? n.slug : "",
        author: typeof n.author === "string" ? n.author : "",
        ts: n.ts,
        received: n.received !== false,
      }))
      .slice(0, MAX_NOTES);
  } catch {
    return [];
  }
}

function saveNotes(): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes.slice(0, MAX_NOTES)));
  } catch {
    /* almacenamiento no disponible: la lista vive solo en esta página */
  }
}

/* ---------- estado en vivo ---------- */

const LIVE_COPY: Record<LiveMode, { label: string; help: string }> = {
  live: { label: "en vivo", help: "Conectado al canal de la sala: los avisos y las notas llegan al instante." },
  retry: { label: "reconectando", help: "Intentando conectar con el canal de la sala. No hace falta recargar." },
  off: {
    label: "sin conexión en vivo",
    help: "El canal en directo no responde. Reintentamos solos; también puedes pulsar «Reintentar». Las notas ya recibidas siguen aquí.",
  },
};

function setLive(mode: LiveMode, label?: string): void {
  liveMode = mode;
  const el = $("paddockLive");
  if (el) {
    el.dataset.state = mode;
    el.textContent = label ?? LIVE_COPY[mode].label;
  }
  renderStatus();
  renderSetups();
}

function renderStatus(): void {
  const box = $("paddockStatusHelp");
  if (box) box.textContent = LIVE_COPY[liveMode].help;
  const retry = $("paddockRetry");
  if (retry) retry.hidden = liveMode === "live";
  const server = $("paddockServer");
  const tele = $("paddockTelemetry");
  const setDd = (el: HTMLElement | null, fallbackLive: string): void => {
    if (!el || el.dataset.fromServer === "1") return;
    el.textContent = liveMode === "live" ? fallbackLive : liveMode === "retry" ? "reconectando…" : "sin conexión";
    el.dataset.tone = liveMode === "live" ? "wait" : "off";
  };
  setDd(server, "conectado · sin informe del servidor");
  setDd(tele, "conectado · sin datos de telemetría");
  if (liveMode !== "live") {
    [server, tele].forEach((el: HTMLElement | null) => {
      if (el && el.dataset.fromServer === "1") el.dataset.tone = "stale";
    });
  }
}

/* ---------- listas ---------- */

function matches(item: FeedItem): boolean {
  return !activeSlug || item.slug === activeSlug;
}

function emptyBlock(title: string, hint: string): HTMLLIElement {
  const li = document.createElement("li");
  li.dataset.empty = "";
  const strong = document.createElement("strong");
  strong.textContent = title;
  const p = document.createElement("span");
  p.textContent = hint;
  li.append(strong, p);
  return li;
}

function metaLine(item: FeedItem): HTMLElement {
  const meta = document.createElement("p");
  meta.className = "sala-item__meta";
  const who = document.createElement("span");
  who.textContent = item.author || "autor no indicado";
  if (!item.author) who.className = "is-muted";
  const time = document.createElement("time");
  time.dateTime = new Date(item.ts).toISOString();
  time.textContent = formatDate(item.ts) + (item.received ? " · recibida" : "");
  meta.append(who, time);
  return meta;
}

function hiddenNote(total: number, shown: number, noun: string): HTMLLIElement | null {
  if (!activeSlug || total === shown) return null;
  const hidden = total - shown;
  const li = document.createElement("li");
  li.dataset.filterNote = "";
  li.textContent =
    shown === 0
      ? `Sin ${noun} de ${pilotName(activeSlug)}. Hay ${hidden} de otros pilotos o sin piloto asignado: pulsa «Todos».`
      : `${hidden} ${hidden === 1 ? "oculto" : "ocultos"} (de otros pilotos o sin piloto asignado).`;
  return li;
}

function renderSetups(): void {
  const list = $("paddockSetups");
  if (!list) return;
  list.replaceChildren();
  const shown = setups.filter(matches);
  if (setups.length === 0) {
    list.append(
      liveMode === "live"
        ? emptyBlock("Sin avisos de setup todavía", "Estás conectado: cuando alguien comparta un setup aparecerá aquí al momento. Los avisos no se guardan al cerrar la página.")
        : emptyBlock("Sin avisos y sin conexión en vivo", "Los avisos solo llegan mientras hay conexión. Para trabajar ahora, abre el Setup Builder o el Garage."),
    );
    return;
  }
  shown.forEach((item: FeedItem) => {
    const li = document.createElement("li");
    li.className = "sala-item";
    li.dataset.slug = item.slug;
    const body = document.createElement("p");
    body.className = "sala-item__text";
    body.textContent = item.text;
    li.append(body, metaLine(item));
    list.append(li);
  });
  const note = hiddenNote(setups.length, shown.length, "setups");
  if (note) list.append(note);
}

function flashButton(btn: HTMLButtonElement, label: string): void {
  const original = btn.dataset.label ?? btn.textContent ?? "";
  btn.dataset.label = original;
  btn.textContent = label;
  window.setTimeout(() => {
    btn.textContent = original;
  }, 1400);
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function renderNotes(): void {
  const list = $("paddockNotes");
  if (!list) return;
  list.replaceChildren();
  const shown = notes.filter(matches);
  const count = $("paddockNotesCount");
  if (count) count.textContent = notes.length ? String(notes.length) : "";
  if (notes.length === 0) {
    list.append(
      emptyBlock(
        "Todavía no hay notas",
        liveMode === "live"
          ? "Escribe una abajo: se envía a la sala y las que recibas se guardan aquí, en este navegador."
          : "Sin conexión no se pueden enviar notas. Las que recibas con conexión se guardan en este navegador.",
      ),
    );
    return;
  }
  shown.forEach((item: FeedItem) => {
    const li = document.createElement("li");
    li.className = "sala-item";
    li.dataset.slug = item.slug;
    const body = document.createElement("p");
    body.className = "sala-item__text";
    body.textContent = item.text;
    const actions = document.createElement("div");
    actions.className = "sala-item__actions";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "sala__mini focus-ring";
    copy.textContent = "Copiar";
    copy.setAttribute("aria-label", "Copiar nota");
    copy.addEventListener("click", () => {
      void copyText(item.text).then((ok: boolean) => flashButton(copy, ok ? "Copiada" : "No se pudo"));
    });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "sala__mini sala__mini--danger focus-ring";
    del.textContent = "Borrar";
    del.setAttribute("aria-label", "Borrar nota de este navegador");
    del.addEventListener("click", () => {
      if (!window.confirm("¿Borrar esta nota? Solo se quita de este navegador; no existe borrado en el servidor.")) return;
      notes = notes.filter((n: FeedItem) => n.id !== item.id);
      saveNotes();
      renderNotes();
    });
    actions.append(copy, del);
    li.append(body, metaLine(item), actions);
    list.append(li);
  });
  const note = hiddenNote(notes.length, shown.length, "notas");
  if (note) list.append(note);
}

/* ---------- cascos interactivos ---------- */

function renderPilotDetail(): void {
  const out = $("salaPilotDetail");
  const reset = $("salaAll");
  document.querySelectorAll<HTMLElement>("[data-pilot]").forEach((btn: HTMLElement) => {
    btn.setAttribute("aria-pressed", btn.dataset.pilot === activeSlug ? "true" : "false");
  });
  if (reset) reset.setAttribute("aria-pressed", activeSlug ? "false" : "true");
  if (!out) return;
  if (!activeSlug) {
    out.textContent = "Mostrando todo el equipo. Pulsa un casco para filtrar notas y setups por piloto.";
    return;
  }
  const p = pilots.find((x: Pilot) => x.slug === activeSlug);
  if (!p) return;
  out.textContent = `${p.name} · ${p.role || "—"} · ${p.dorsal || "—"} · ${notes.filter(matches).length} notas · ${setups.filter(matches).length} setups`;
}

function setActive(slug: string): void {
  activeSlug = activeSlug === slug ? "" : slug;
  renderPilotDetail();
  renderNotes();
  renderSetups();
}

function bindPilots(): void {
  document.querySelectorAll<HTMLElement>("[data-pilot]").forEach((btn: HTMLElement) => {
    btn.addEventListener("click", () => setActive(btn.dataset.pilot ?? ""));
  });
  $("salaAll")?.addEventListener("click", () => {
    activeSlug = "";
    renderPilotDetail();
    renderNotes();
    renderSetups();
  });
  document.addEventListener("keydown", (ev: KeyboardEvent) => {
    if (ev.key === "Escape" && activeSlug) {
      activeSlug = "";
      renderPilotDetail();
      renderNotes();
      renderSetups();
    }
  });
}

/* ---------- mensajes del canal ---------- */

function applyMessage(raw: string): void {
  let msg: PaddockMessage;
  try {
    msg = JSON.parse(raw) as PaddockMessage;
  } catch {
    return;
  }
  if (!msg || typeof msg.t !== "string") return;
  if (msg.t === "presence" && typeof msg.slug === "string") {
    const node = document.querySelector<HTMLElement>(`[data-presence="${CSS.escape(msg.slug)}"]`);
    if (node) {
      node.dataset.online = msg.online === false ? "0" : "1";
      const label = node.querySelector<HTMLElement>("[data-presence-label]");
      if (label) label.textContent = msg.online === false ? "sin conexión" : "en línea";
    }
    return;
  }
  if (msg.t === "setup") {
    const parts = [msg.car, msg.track, msg.file, msg.text].filter((part): part is string => typeof part === "string" && part.trim().length > 0);
    if (!parts.length) return;
    setups = [buildItem(msg, parts.join(" · ")), ...setups].slice(0, MAX_SETUPS);
    renderSetups();
    renderPilotDetail();
    return;
  }
  if (msg.t === "note" && typeof msg.text === "string" && msg.text.trim()) {
    const item = buildItem(msg, msg.text);
    if (notes.some((n: FeedItem) => n.id === item.id)) return;
    notes = [item, ...notes].slice(0, MAX_NOTES);
    saveNotes();
    renderNotes();
    renderPilotDetail();
    return;
  }
  if (msg.t === "status") {
    const apply = (id: string, value: unknown): void => {
      if (typeof value !== "string") return;
      const el = $(id);
      if (!el) return;
      el.textContent = value;
      el.dataset.fromServer = "1";
      el.dataset.tone = "ok";
    };
    apply("paddockServer", msg.server);
    apply("paddockTelemetry", msg.telemetry);
  }
}

function schedule(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(connect, delay);
  delay = Math.min(15000, delay * 2);
}

function connect(): void {
  window.clearTimeout(timer);
  if (!signedInRoom) return;
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
  setLive("retry");
  try {
    socket = new WebSocket(WS_URL);
  } catch {
    setLive("off");
    schedule();
    return;
  }
  socket.addEventListener("open", () => {
    delay = 1000;
    setLive("live");
  });
  socket.addEventListener("message", (ev: MessageEvent) => {
    if (typeof ev.data === "string") applyMessage(ev.data);
  });
  socket.addEventListener("error", () => {
    setLive("off");
  });
  socket.addEventListener("close", () => {
    setLive("off");
    schedule();
  });
}

async function hasSession(): Promise<boolean> {
  try {
    const token = localStorage.getItem("mrt_vault_token") || sessionStorage.getItem("mrt_vault_token") || "";
    const raw = localStorage.getItem("mrt_vault_user") || sessionStorage.getItem("mrt_vault_user") || "";
    if (token && token !== "guest_token" && token !== "local_session" && raw) {
      const user = JSON.parse(raw) as { email?: string; role?: string };
      if (user?.email && user.role !== "guest") return true;
    }
  } catch {
    /* sigue el intento remoto */
  }
  try {
    const res = await fetch("https://api.muntru.me/api/session", { credentials: "include" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function initPaddock(): Promise<void> {
  const gate = $("paddockGate");
  const room = $("paddockRoom");
  const form = $("paddockNoteForm");
  pilots = readPilots();
  notes = loadNotes();
  bindPilots();
  renderPilotDetail();
  renderNotes();
  renderSetups();
  renderStatus();
  $("paddockRetry")?.addEventListener("click", () => {
    delay = 1000;
    connect();
  });
  form?.addEventListener("submit", (event: Event) => {
    event.preventDefault();
    const input = $("paddockNoteInput");
    if (!(input instanceof HTMLTextAreaElement)) return;
    const note = input.value.trim().slice(0, 280);
    if (!note) return;
    const status = $("paddockNoteStatus");
    const payload = JSON.stringify({ t: "note", text: note });
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(payload);
      input.value = "";
      if (status) status.textContent = "Nota enviada a la sala.";
      return;
    }
    setLive("off");
    if (status) status.textContent = "Sin conexión en vivo: la nota no se ha enviado. Tu texto sigue aquí.";
  });
  const signedIn = await hasSession();
  if (!signedIn) {
    gate?.removeAttribute("hidden");
    room?.setAttribute("hidden", "");
    setLive("off");
    return;
  }
  signedInRoom = true;
  gate?.setAttribute("hidden", "");
  room?.removeAttribute("hidden");
  connect();
}
