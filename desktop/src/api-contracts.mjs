/**
 * MMT Ecosystem — Paridad de contratos entre App (MMT Sync), API (muntrume-api / bot) y Web (muntru.me).
 * Modulo puro sin dependencias externas: rechaza null, NaN, Infinity o nombres de campo inconsistentes
 * y normaliza codigos HTTP (401/403/404/405/429/5xx, incluido 503 d1_quota_exceeded) en mensajes de UI claros.
 */

export function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function fail(errors) {
  return { ok: false, errors };
}

function pass(kind, details = {}) {
  return { ok: true, kind, errors: [], ...details };
}

/**
 * Valida un registro de vuelta (BoP / telemetria / Muntru Bot /laps).
 */
export function validateLapRecord(row) {
  const errors = [];
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return fail(["lapRecord debe ser un objeto valido"]);
  }
  const track = row.track ?? row.trackName;
  const car = row.car ?? row.model ?? row.carName;
  if (!isNonEmptyString(track)) errors.push("track requerido y no vacio");
  if (!isNonEmptyString(car)) errors.push("car/model requerido y no vacio");

  const lapMs = row.lapMs ?? row.lap_ms;
  if (!isFiniteNumber(lapMs) || lapMs <= 0 || lapMs >= 3600000) {
    errors.push("lapMs debe ser un numero finito > 0 y < 3600000");
  }
  if (row.lapFormatted !== undefined && row.lapFormatted !== null && !isNonEmptyString(row.lapFormatted)) {
    errors.push("lapFormatted debe ser texto no vacio cuando esta presente");
  }
  if (row.deltaMs !== undefined && row.deltaMs !== null && !isFiniteNumber(row.deltaMs)) {
    errors.push("deltaMs no puede ser NaN ni infinito");
  }
  if (row.timestampMs !== undefined && row.timestampMs !== null && (!isFiniteNumber(row.timestampMs) || row.timestampMs <= 0)) {
    errors.push("timestampMs debe ser un timestamp numerico finito > 0");
  }
  return errors.length === 0 ? pass("lap_record") : fail(errors);
}

/**
 * Valida un payload de record de equipo (Garage 61 / relay / Discord embed).
 */
export function validateTeamRecord(rec) {
  const errors = [];
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
    return fail(["teamRecord debe ser un objeto valido"]);
  }
  if (!isNonEmptyString(rec.track)) errors.push("track requerido");
  if (!isNonEmptyString(rec.car ?? rec.model)) errors.push("car/model requerido");
  if (!isNonEmptyString(rec.team ?? rec.driver)) errors.push("team/driver requerido");

  const newMs = rec.newLapMs ?? rec.lapMs;
  if (!isFiniteNumber(newMs) || newMs <= 0) {
    errors.push("newLapMs/lapMs debe ser finito y > 0");
  }
  if (rec.oldLapMs !== undefined && rec.oldLapMs !== null && (!isFiniteNumber(rec.oldLapMs) || rec.oldLapMs <= 0)) {
    errors.push("oldLapMs debe ser finito y > 0 cuando se informa");
  }
  if (rec.thumbnailUrl !== undefined && rec.thumbnailUrl !== null && rec.thumbnailUrl !== "") {
    if (typeof rec.thumbnailUrl !== "string" || !rec.thumbnailUrl.startsWith("https://")) {
      errors.push("thumbnailUrl debe ser HTTPS valido o quedar omitido");
    }
  }
  return errors.length === 0 ? pass("team_record") : fail(errors);
}

const VALID_LICENSES = new Set(["A", "B", "C", "D", "R", "P", "WC", "PRO", "—", "TEST"]);

/**
 * Valida un perfil de piloto. Prohibe fallbacks sinteticos de iRating=1 con licencia Rookie.
 */
export function validateDriverProfile(profile) {
  const errors = [];
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    return fail(["driverProfile debe ser un objeto valido"]);
  }
  if (!isNonEmptyString(profile.name)) errors.push("name requerido");

  const irating = profile.irating ?? profile.iRating;
  const license = String(profile.license ?? "").trim().toUpperCase();
  const isOfflineOrTest = profile.source === "offline" || profile.mode === "test" || license === "TEST" || license === "—";

  if (!isOfflineOrTest) {
    if (!isFiniteNumber(irating) || irating < 0) {
      errors.push("irating debe ser un numero finito >= 0");
    }
    if (!VALID_LICENSES.has(license) && !/^[ABCDRP]\s+\d\.\d{2}$/.test(license)) {
      errors.push(`license invalida: '${profile.license}'`);
    }
    const rawLic = String(profile.license ?? "").trim().toLowerCase();
    if (irating === 1 && (rawLic === "r" || rawLic === "rookie")) {
      errors.push("fallback sintetico prohibido (iRating=1 / Rookie)");
    }
  } else if (irating !== undefined && irating !== null && !isFiniteNumber(irating)) {
    errors.push("irating no puede ser NaN/Infinity");
  }

  if (profile.sr !== undefined && profile.sr !== null && (!isFiniteNumber(profile.sr) || profile.sr < 0 || profile.sr > 5.0)) {
    errors.push("sr debe estar en [0, 5.0]");
  }
  if (profile.ttRating !== undefined && profile.ttRating !== null && (!isFiniteNumber(profile.ttRating) || profile.ttRating < 0)) {
    errors.push("ttRating debe ser finito >= 0");
  }
  if (profile.number !== undefined && profile.number !== null && (!isFiniteNumber(profile.number) || profile.number < 0)) {
    errors.push("number debe ser finito >= 0");
  }
  return errors.length === 0 ? pass("driver_profile") : fail(errors);
}

/**
 * Valida public/data/driver-ratings.json (fuente compartida Web + Overlay + Sync).
 */
export function validateDriverRatingsSnapshot(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") {
    return fail(["driver-ratings snapshot debe ser un objeto JSON"]);
  }
  if (!isNonEmptyString(payload.updatedAt)) errors.push("updatedAt requerido");
  if (!Array.isArray(payload.drivers) || payload.drivers.length === 0) {
    errors.push("drivers debe ser un array no vacio");
  } else {
    payload.drivers.forEach((driver, idx) => {
      const check = validateDriverProfile(driver);
      if (!check.ok) {
        errors.push(`drivers[${idx}]: ${check.errors.join("; ")}`);
      }
    });
  }
  return errors.length === 0
    ? pass("driver_ratings_snapshot", { count: payload.drivers.length })
    : fail(errors);
}

/**
 * Valida tanto el catalogo estatico de BoP (public/data/reddit-bop-2027s1.json)
 * como la respuesta en vivo de Muntru Bot (/api/bop/public).
 */
export function validateBopSnapshot(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") {
    return fail(["bopSnapshot debe ser un objeto JSON"]);
  }

  // Forma A: catalogo estatico web/app (cars map)
  if (payload.cars && typeof payload.cars === "object" && !Array.isArray(payload.cars)) {
    if (!isFiniteNumber(payload.schemaVersion)) errors.push("schemaVersion numerico requerido");
    if (!isNonEmptyString(payload.season)) errors.push("season requerido");
    const entries = Object.entries(payload.cars);
    if (entries.length === 0) errors.push("cars no puede estar vacio");
    for (const [key, item] of entries) {
      if (!item || typeof item !== "object") {
        errors.push(`cars['${key}'] invalido`);
        continue;
      }
      if (!isNonEmptyString(item.car)) errors.push(`cars['${key}'].car requerido`);
      if (!isFiniteNumber(item.bopScore) || item.bopScore < 0 || item.bopScore > 100) {
        errors.push(`cars['${key}'].bopScore fuera de [0, 100]`);
      }
      if (!isNonEmptyString(item.bopTier)) errors.push(`cars['${key}'].bopTier requerido`);
    }
    return errors.length === 0
      ? pass("bop_static_catalog", { cars: entries.length })
      : fail(errors);
  }

  // Forma B: endpoint vivo de Muntru Bot (/api/bop/public)
  if (payload.ok === true && payload.bestByCategoryBrand && typeof payload.bestByCategoryBrand === "object") {
    if (!isNonEmptyString(payload.updatedAt)) errors.push("updatedAt requerido");
    if (!isFiniteNumber(payload.parsedLapsCount) || payload.parsedLapsCount < 0) {
      errors.push("parsedLapsCount debe ser finito >= 0");
    }
    const brandEntries = Object.entries(payload.bestByCategoryBrand);
    if (brandEntries.length === 0) errors.push("bestByCategoryBrand vacio");
    for (const [key, rec] of brandEntries.slice(0, 25)) {
      if (!rec || typeof rec !== "object") {
        errors.push(`bestByCategoryBrand['${key}'] invalido`);
        continue;
      }
      if (!isFiniteNumber(rec.lapMs) || rec.lapMs <= 0) {
        errors.push(`bestByCategoryBrand['${key}'].lapMs invalido`);
      }
      if (!isNonEmptyString(rec.track)) {
        errors.push(`bestByCategoryBrand['${key}'].track vacio`);
      }
    }
    const lapsList = Array.isArray(payload.recentLaps)
      ? payload.recentLaps
      : Array.isArray(payload.laps)
        ? payload.laps
        : [];
    for (let i = 0; i < Math.min(lapsList.length, 15); i += 1) {
      const lapCheck = validateLapRecord(lapsList[i]);
      if (!lapCheck.ok) {
        errors.push(`laps[${i}]: ${lapCheck.errors.join("; ")}`);
      }
    }
    return errors.length === 0
      ? pass("bop_live_public", { parsedLapsCount: payload.parsedLapsCount, categories: brandEntries.length })
      : fail(errors);
  }

  return fail(["Formato de BoP no reconocido (falta 'cars' o 'bestByCategoryBrand')"]);
}

/**
 * Valida payloads de salud/estado de API y Bot (/health y /v1/meta).
 */
export function validateSyncHealth(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return fail(["health payload debe ser un objeto JSON"]);
  }

  // Formato /v1/meta ({ ok: true, data: { service, version }, meta: { timestamp } })
  if (payload.ok === true && payload.data && typeof payload.data === "object") {
    if (!isNonEmptyString(payload.data.service)) errors.push("data.service requerido");
    if (!isNonEmptyString(payload.data.version)) errors.push("data.version requerido");
    if (!payload.meta || !isNonEmptyString(payload.meta.timestamp)) errors.push("meta.timestamp requerido");
    return errors.length === 0 ? pass("api_meta") : fail(errors);
  }

  // Formato /health (api.muntru.me/health o bot.muntru.me/health)
  const isHealthy = payload.status === "healthy" || payload.ok === true;
  if (!isHealthy) errors.push("status='healthy' u ok=true requerido");
  if (!isNonEmptyString(payload.service) && !isNonEmptyString(payload.name)) {
    errors.push("service o name requerido");
  }
  if (payload.d1Reads !== undefined && !isFiniteNumber(payload.d1Reads)) {
    errors.push("d1Reads debe ser numerico finito");
  }
  return errors.length === 0 ? pass("service_health") : fail(errors);
}

/**
 * Valida public/data/setup-inventory-summary.json.
 */
export function validateSetupInventorySummary(payload) {
  const errors = [];
  if (!payload || typeof payload !== "object") {
    return fail(["setup-inventory-summary debe ser un objeto JSON"]);
  }
  if (!isNonEmptyString(payload.generatedAtUtc)) errors.push("generatedAtUtc requerido");
  if (!isNonEmptyString(payload.activeSeason)) errors.push("activeSeason requerido");
  if (!isFiniteNumber(payload.totalStoFiles) || payload.totalStoFiles <= 0) {
    errors.push("totalStoFiles debe ser finito > 0");
  }
  if (!isFiniteNumber(payload.carsWithSetups) || payload.carsWithSetups <= 0) {
    errors.push("carsWithSetups debe ser finito > 0");
  }
  if (!Array.isArray(payload.topCars) || payload.topCars.length === 0) {
    errors.push("topCars debe ser un array no vacio");
  } else {
    payload.topCars.forEach((car, idx) => {
      if (!isNonEmptyString(car?.car)) errors.push(`topCars[${idx}].car requerido`);
      if (!isFiniteNumber(car?.stoCount) || car.stoCount < 0) {
        errors.push(`topCars[${idx}].stoCount invalido`);
      }
    });
  }
  return errors.length === 0
    ? pass("setup_inventory_summary", { totalStoFiles: payload.totalStoFiles, cars: payload.carsWithSetups })
    : fail(errors);
}

/**
 * Traduce respuestas de error de API (incluyendo 401/403/404/405/429/5xx y 503 d1_quota_exceeded)
 * a mensajes consistentes y accionables para App y Web (sin pantallas rotas ni trazas internas).
 */
export function mapApiErrorToUiMessage(status, body = null) {
  const codeNum = Number.isFinite(Number(status)) ? Number(status) : 0;
  let apiCode = "";
  let retryAfterSec = null;

  if (body && typeof body === "object") {
    apiCode = String(body.code ?? body.error_code ?? body.error ?? "").trim().toLowerCase();
    const rawRetry = body.retryAfter ?? body.retry_after;
    if (isFiniteNumber(Number(rawRetry)) && Number(rawRetry) > 0) {
      retryAfterSec = Math.ceil(Number(rawRetry));
    }
  } else if (typeof body === "string") {
    apiCode = body.trim().toLowerCase();
  }

  if (codeNum === 0) {
    return {
      status: 0,
      code: "network_offline",
      title: "Sin conexion con el servidor",
      message: "No se pudo contactar con muntru.me. Puedes seguir trabajando en modo local; los cambios se sincronizaran al volver la conexion.",
      recoverable: true,
      retryAfterSec: 10,
    };
  }
  if (codeNum === 401) {
    return {
      status: 401,
      code: "unauthorized",
      title: "Sesion caducada",
      message: "Tu sesion ha caducado o no es valida. Vuelve a iniciar sesion para continuar con la sincronizacion.",
      recoverable: false,
      retryAfterSec: null,
    };
  }
  if (codeNum === 403) {
    return {
      status: 403,
      code: "forbidden",
      title: "Acceso restringido",
      message: "Tu cuenta no tiene permisos activos para este recurso de Muntrume Motorsport.",
      recoverable: false,
      retryAfterSec: null,
    };
  }
  if (codeNum === 404 || codeNum === 405) {
    return {
      status: codeNum,
      code: codeNum === 404 ? "not_found" : "method_not_allowed",
      title: "Recurso no disponible",
      message: "La ruta o recurso solicitado no existe en esta version de la API.",
      recoverable: false,
      retryAfterSec: null,
    };
  }
  if (codeNum === 429) {
    return {
      status: 429,
      code: "rate_limited",
      title: "Limite temporal alcanzado",
      message: retryAfterSec
        ? `Demasiadas peticiones seguidas. Reintentando automaticamente en ${retryAfterSec} s.`
        : "Demasiadas peticiones seguidas. Espera unos segundos antes de volver a intentarlo.",
      recoverable: true,
      retryAfterSec: retryAfterSec ?? 15,
    };
  }
  if (codeNum === 503 && (apiCode.includes("d1_quota") || apiCode.includes("quota") || apiCode.includes("7500"))) {
    return {
      status: 503,
      code: "d1_quota_exceeded",
      title: "Modo local activo temporalmente",
      message: "La base de datos en la nube alcanzo su limite diario. Puedes seguir usando la aplicacion en modo local sin perder tus datos.",
      recoverable: true,
      retryAfterSec: 60,
    };
  }
  if (codeNum >= 500) {
    return {
      status: codeNum,
      code: "server_unavailable",
      title: "Servicio temporalmente no disponible",
      message: "El servidor no respondio a tiempo. La aplicacion reintentara automaticamente con espera progresiva.",
      recoverable: true,
      retryAfterSec: retryAfterSec ?? 30,
    };
  }
  return {
    status: codeNum,
    code: "unexpected_error",
    title: "Error de comunicacion",
    message: `El servidor devolvio una respuesta inesperada (HTTP ${codeNum}).`,
    recoverable: false,
    retryAfterSec: null,
  };
}
