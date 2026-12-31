#!/usr/bin/env node
/**
 * Genera desktop/locales/{es,ca,en,fr,pt,it,de}.json con las mismas claves.
 * UTF-8. Sin cadenas vacías.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");

/** @type {Record<string, Record<string, string>>} */
const catalog = {
  "app.title": { es: "MMT Sync", ca: "MMT Sync", en: "MMT Sync", fr: "MMT Sync", pt: "MMT Sync", it: "MMT Sync", de: "MMT Sync" },
  "app.subtitle": {
    es: "Sincronizador de setups, telemetría e iRacing SDK en tiempo real",
    ca: "Sincronitzador de setups, telemetria i iRacing SDK en temps real",
    en: "Real-time setup sync, telemetry and iRacing SDK overlays",
    fr: "Synchronisation des setups, télémétrie et overlays iRacing SDK",
    pt: "Sincronizador de setups, telemetria e iRacing SDK em tempo real",
    it: "Sincronizzatore setup, telemetria e overlay iRacing SDK in tempo reale",
    de: "Echtzeit-Setup-Synchronisation, Telemetrie und iRacing-SDK-Overlays",
  },
  "nav.overlays": { es: "Overlays", ca: "Overlays", en: "Overlays", fr: "Overlays", pt: "Overlays", it: "Overlay", de: "Overlays" },
  "nav.garage": { es: "Setups", ca: "Setups", en: "Setups", fr: "Setups", pt: "Setups", it: "Setup", de: "Setups" },
  "nav.telemetry": { es: "Telemetría", ca: "Telemetria", en: "Telemetry", fr: "Télémétrie", pt: "Telemetria", it: "Telemetria", de: "Telemetrie" },
  "nav.strategy": { es: "Estrategia", ca: "Estratègia", en: "Strategy", fr: "Stratégie", pt: "Estratégia", it: "Strategia", de: "Strategie" },
  "nav.settings": { es: "Ajustes", ca: "Ajustos", en: "Settings", fr: "Paramètres", pt: "Ajustes", it: "Impostazioni", de: "Einstellungen" },
  "nav.more": { es: "Más", ca: "Més", en: "More", fr: "Plus", pt: "Mais", it: "Altro", de: "Mehr" },
  "nav.hardware": { es: "Hardware", ca: "Maquinari", en: "Hardware", fr: "Matériel", pt: "Hardware", it: "Hardware", de: "Hardware" },
  "nav.performance": { es: "Rendimiento", ca: "Rendiment", en: "Performance", fr: "Performances", pt: "Desempenho", it: "Prestazioni", de: "Leistung" },
  "nav.week": { es: "Semana", ca: "Setmana", en: "Week", fr: "Semaine", pt: "Semana", it: "Settimana", de: "Woche" },
  "hud.waiting": {
    es: "Esperando telemetría de iRacing...",
    ca: "Esperant telemetria d'iRacing...",
    en: "Waiting for iRacing telemetry...",
    fr: "En attente de la télémétrie iRacing...",
    pt: "Aguardando telemetria do iRacing...",
    it: "In attesa della telemetria iRacing...",
    de: "Warte auf iRacing-Telemetrie...",
  },
  "hud.live": { es: "VIVO", ca: "EN DIRECTE", en: "LIVE", fr: "DIRECT", pt: "AO VIVO", it: "DAL VIVO", de: "LIVE" },
  "hud.replay": { es: "REPLAY", ca: "REPETICIÓ", en: "REPLAY", fr: "REPLAY", pt: "REPLAY", it: "REPLAY", de: "WIEDERHOLUNG" },
  "hud.pit": { es: "BOXES", ca: "BOXES", en: "PIT ROAD", fr: "STANDS", pt: "BOXES", it: "PIT LANE", de: "BOXENGASSE" },
  "hud.calibrating": { es: "CALIBRANDO", ca: "CALIBRANT", en: "CALIBRATING", fr: "CALIBRATION", pt: "CALIBRANDO", it: "CALIBRAZIONE", de: "KALIBRIERUNG" },
  "spotter.clear": { es: "PISTA DESPEJADA", ca: "PISTA LLIURE", en: "CLEAR TRACK", fr: "PISTE DÉGAGÉE", pt: "PISTA LIVRE", it: "PISTA LIBERA", de: "STRECKE FREI" },
  "spotter.car_left": { es: "COCHE A LA IZQUIERDA", ca: "COTXE A L'ESQUERRA", en: "CAR LEFT", fr: "VOITURE À GAUCHE", pt: "CARRO À ESQUERDA", it: "AUTO A SINISTRA", de: "FAHRZEUG LINKS" },
  "spotter.car_right": { es: "COCHE A LA DERECHA", ca: "COTXE A LA DRETA", en: "CAR RIGHT", fr: "VOITURE À DROITE", pt: "CARRO À DIREITA", it: "AUTO A DESTRA", de: "FAHRZEUG RECHTS" },
  "spotter.three_wide": { es: "¡TRES EN PARALELO!", ca: "TRES EN PARAL·LEL!", en: "THREE WIDE!", fr: "TROIS DE FRONT !", pt: "TRÊS LADO A LADO!", it: "TRE AFFIANCATI!", de: "DREI NEBENEINANDER!" },
  "flags.green": { es: "BANDERA VERDE", ca: "BANDERA VERDA", en: "GREEN FLAG", fr: "DRAPEAU VERT", pt: "BANDEIRA VERDE", it: "BANDIERA VERDE", de: "GRÜNE FLAGGE" },
  "flags.yellow": { es: "BANDERA AMARILLA LOCAL", ca: "BANDERA GROGA LOCAL", en: "LOCAL YELLOW FLAG", fr: "DRAPEAU JAUNE LOCAL", pt: "BANDEIRA AMARELA LOCAL", it: "BANDIERA GIALLA LOCALE", de: "LOKALE GELBE FLAGGE" },
  "flags.safety_car": { es: "SAFETY CAR / CAUTION", ca: "SAFETY CAR / PRECAUCIÓ", en: "SAFETY CAR / CAUTION", fr: "SAFETY CAR / CAUTION", pt: "SAFETY CAR / CAUTION", it: "SAFETY CAR / CAUTION", de: "SAFETY CAR / CAUTION" },
  "flags.blue": { es: "BANDERA AZUL", ca: "BANDERA BLAVA", en: "BLUE FLAG", fr: "DRAPEAU BLEU", pt: "BANDEIRA AZUL", it: "BANDIERA BLU", de: "BLAUE FLAGGE" },
  "flags.white": { es: "ÚLTIMA VUELTA", ca: "ÚLTIMA VOLTA", en: "FINAL LAP (WHITE FLAG)", fr: "DERNIER TOUR", pt: "ÚLTIMA VOLTA", it: "ULTIMO GIRO", de: "LETZTE RUNDE" },
  "flags.checkered": { es: "BANDERA A CUADROS", ca: "BANDERA A QUADRES", en: "CHECKERED FLAG", fr: "DRAPEAU À DAMIER", pt: "BANDEIRA QUADRICULADA", it: "BANDIERA A SCACCHI", de: "ZIELFLAGGE" },
  "flags.meatball": { es: "BANDERA NEGRA / DISCO NARANJA", ca: "BANDERA NEGRA / DISC TARONJA", en: "MEATBALL / MECHANICAL FLAG", fr: "DRAPEAU NOIR À DISQUE ORANGE", pt: "BANDEIRA PRETA COM DISCO LARANJA", it: "BANDIERA NERA CON DISCO ARANCIONE", de: "SCHWARZE FLAGGE MIT ORANGEM KREIS" },
  "flags.disqualify": { es: "DESCALIFICADO", ca: "DESQUALIFICAT", en: "DISQUALIFIED", fr: "DISQUALIFIÉ", pt: "DESCLASSIFICADO", it: "SQUALIFICATO", de: "DISQUALIFIZIERT" },
  "fuel.onboard": { es: "A BORDO", ca: "A BORD", en: "FUEL ONBOARD", fr: "À BORD", pt: "A BORDO", it: "A BORDO", de: "AN BORD" },
  "fuel.laps_remaining": { es: "VUELTAS RESTANTES", ca: "VOLTES RESTANTS", en: "LAPS REMAINING", fr: "TOURS RESTANTS", pt: "VOLTAS RESTANTES", it: "GIRI RIMANENTI", de: "VERBLEIBENDE RUNDEN" },
  "fuel.burn_rate": { es: "CONSUMO MEDIO", ca: "CONSUM MITJÀ", en: "AVG BURN", fr: "CONSOMMATION MOYENNE", pt: "CONSUMO MÉDIO", it: "CONSUMO MEDIO", de: "DURCHSCHNITTSVERBRAUCH" },
  "fuel.refuel": { es: "REPOSTAR", ca: "REPOSTAR", en: "REFUEL TARGET", fr: "RAVITAILLEMENT", pt: "REABASTECER", it: "RIFORNIMENTO", de: "NACHTANKEN" },
  "theme.dark_carbon": { es: "Carbono oscuro", ca: "Carboni fosc", en: "Dark Carbon", fr: "Carbone sombre", pt: "Carbono escuro", it: "Carbonio scuro", de: "Dunkles Carbon" },
  "theme.minimal": { es: "Mínimo transparente", ca: "Mínim transparent", en: "Minimal Transparent", fr: "Minimal transparent", pt: "Mínimo transparente", it: "Minimale trasparente", de: "Minimal transparent" },
  "theme.high_contrast": { es: "Alto contraste", ca: "Alt contrast", en: "High Contrast", fr: "Contraste élevé", pt: "Alto contraste", it: "Alto contrasto", de: "Hoher Kontrast" },
  "theme.retro_tv": { es: "TV retro", ca: "TV retro", en: "Retro TV", fr: "TV rétro", pt: "TV retro", it: "TV retrò", de: "Retro-TV" },
  "settings.language": { es: "Idioma de la interfaz", ca: "Idioma de la interfície", en: "Interface language", fr: "Langue de l'interface", pt: "Idioma da interface", it: "Lingua dell'interfaccia", de: "Sprache der Oberfläche" },
  "settings.custom_lang": { es: "Cargar traducción personalizada (custom_lang.json)", ca: "Carrega una traducció personalitzada (custom_lang.json)", en: "Load custom translation (custom_lang.json)", fr: "Charger une traduction personnalisée (custom_lang.json)", pt: "Carregar tradução personalizada (custom_lang.json)", it: "Carica traduzione personalizzata (custom_lang.json)", de: "Eigene Übersetzung laden (custom_lang.json)" },
  "settings.export_layout": { es: "Exportar layout", ca: "Exporta el layout", en: "Export layout", fr: "Exporter le layout", pt: "Exportar layout", it: "Esporta layout", de: "Layout exportieren" },
  "settings.import_layout": { es: "Importar layout", ca: "Importa el layout", en: "Import layout", fr: "Importer un layout", pt: "Importar layout", it: "Importa layout", de: "Layout importieren" },
  "settings.folder": { es: "Carpeta de iRacing", ca: "Carpeta d'iRacing", en: "iRacing folder", fr: "Dossier iRacing", pt: "Pasta do iRacing", it: "Cartella iRacing", de: "iRacing-Ordner" },
  "settings.change": { es: "Cambiar", ca: "Canvia", en: "Change", fr: "Changer", pt: "Alterar", it: "Cambia", de: "Ändern" },
  "settings.detect": { es: "Detectar", ca: "Detecta", en: "Detect", fr: "Détecter", pt: "Detetar", it: "Rileva", de: "Erkennen" },
  "settings.autosync": { es: "Sincronizar automáticamente", ca: "Sincronitza automàticament", en: "Sync automatically", fr: "Synchroniser automatiquement", pt: "Sincronizar automaticamente", it: "Sincronizza automaticamente", de: "Automatisch synchronisieren" },
  "settings.interval": { es: "Intervalo (min)", ca: "Interval (min)", en: "Interval (min)", fr: "Intervalle (min)", pt: "Intervalo (min)", it: "Intervallo (min)", de: "Intervall (Min.)" },
  "settings.delete_retired": { es: "Eliminar retirados", ca: "Elimina els retirats", en: "Delete retired", fr: "Supprimer les retirés", pt: "Eliminar retirados", it: "Elimina ritirati", de: "Zurückgezogene löschen" },
  "settings.start_windows": { es: "Iniciar con Windows", ca: "Inicia amb Windows", en: "Start with Windows", fr: "Démarrer avec Windows", pt: "Iniciar com o Windows", it: "Avvia con Windows", de: "Mit Windows starten" },
  "settings.check_updates": { es: "Buscar actualizaciones", ca: "Cerca actualitzacions", en: "Check for updates", fr: "Rechercher des mises à jour", pt: "Procurar atualizações", it: "Cerca aggiornamenti", de: "Nach Updates suchen" },
  "settings.logout": { es: "Cerrar sesión", ca: "Tanca la sessió", en: "Sign out", fr: "Se déconnecter", pt: "Terminar sessão", it: "Esci", de: "Abmelden" },
  "settings.quit": { es: "Salir", ca: "Surt", en: "Quit", fr: "Quitter", pt: "Sair", it: "Esci", de: "Beenden" },
  "common.save": { es: "Guardar", ca: "Desa", en: "Save", fr: "Enregistrer", pt: "Salvar", it: "Salva", de: "Speichern" },
  "common.close": { es: "Cerrar", ca: "Tanca", en: "Close", fr: "Fermer", pt: "Fechar", it: "Chiudi", de: "Schließen" },
  "common.copied": { es: "Copiado al portapapeles", ca: "Copiat al porta-retalls", en: "Copied to clipboard", fr: "Copié dans le presse-papiers", pt: "Copiado para a área de transferência", it: "Copiato negli appunti", de: "In die Zwischenablage kopiert" },
  "status.on_track": { es: "iRacing · En pista", ca: "iRacing · En pista", en: "iRacing · On track", fr: "iRacing · En piste", pt: "iRacing · Na pista", it: "iRacing · In pista", de: "iRacing · Auf der Strecke" },
  "status.in_pits": { es: "iRacing · En boxes", ca: "iRacing · Als boxes", en: "iRacing · In pits", fr: "iRacing · Aux stands", pt: "iRacing · Nos boxes", it: "iRacing · Ai box", de: "iRacing · In der Box" },
  "status.replay": { es: "iRacing · Replay", ca: "iRacing · Repetició", en: "iRacing · Replay", fr: "iRacing · Replay", pt: "iRacing · Replay", it: "iRacing · Replay", de: "iRacing · Wiederholung" },
  "status.in_sim": { es: "iRacing · Simulador", ca: "iRacing · Simulador", en: "iRacing · In sim", fr: "iRacing · Simulateur", pt: "iRacing · Simulador", it: "iRacing · Simulatore", de: "iRacing · Simulator" },
  "status.ui_open": { es: "iRacing · Interfaz abierta", ca: "iRacing · Interfície oberta", en: "iRacing · UI open", fr: "iRacing · Interface ouverte", pt: "iRacing · Interface aberta", it: "iRacing · Interfaccia aperta", de: "iRacing · Oberfläche offen" },
  "status.waiting": { es: "Esperando iRacing", ca: "Esperant iRacing", en: "Waiting for iRacing", fr: "En attente d'iRacing", pt: "Aguardando iRacing", it: "In attesa di iRacing", de: "Warte auf iRacing" },
  "status.syncing": { es: "Sincronizando…", ca: "Sincronitzant…", en: "Syncing…", fr: "Synchronisation…", pt: "A sincronizar…", it: "Sincronizzazione…", de: "Synchronisierung…" },
  "status.error": { es: "Error de conexión", ca: "Error de connexió", en: "Connection error", fr: "Erreur de connexion", pt: "Erro de ligação", it: "Errore di connessione", de: "Verbindungsfehler" },
  "overlay.spectating": { es: "Espectador", ca: "Espectador", en: "Spectator", fr: "Spectateur", pt: "Espectador", it: "Spettatore", de: "Zuschauer" },
  "overlay.irating_delta": { es: "Delta iRating", ca: "Delta iRating", en: "iRating delta", fr: "Delta iRating", pt: "Delta iRating", it: "Delta iRating", de: "iRating-Delta" },
  "overlay.pos_gained": { es: "Posiciones ganadas", ca: "Posicions guanyades", en: "Positions gained", fr: "Places gagnées", pt: "Posições ganhas", it: "Posizioni guadagnate", de: "Gewonnene Positionen" },
  "overlay.grid": { es: "Grid", ca: "Grid", en: "Grid", fr: "Grid", pt: "Grid", it: "Grid", de: "Grid" },
  "overlay.qualy": { es: "Qualy", ca: "Qualy", en: "Qualy", fr: "Qualy", pt: "Qualy", it: "Qualy", de: "Qualy" },
  "tel.practice": { es: "Práctica", ca: "Pràctica", en: "Practice", fr: "Essais", pt: "Treino", it: "Prove", de: "Training" },
  "tel.qualy": { es: "Qualy", ca: "Qualy", en: "Qualy", fr: "Qualifs", pt: "Qualy", it: "Qualifica", de: "Qualifying" },
  "tel.race": { es: "Carrera", ca: "Cursa", en: "Race", fr: "Course", pt: "Corrida", it: "Gara", de: "Rennen" },
  "tel.best": { es: "Mejor", ca: "Millor", en: "Best", fr: "Meilleur", pt: "Melhor", it: "Migliore", de: "Beste" },
  "tel.last": { es: "Última", ca: "Última", en: "Last", fr: "Dernier", pt: "Última", it: "Ultimo", de: "Letzte" },
  "tel.delta": { es: "Delta", ca: "Delta", en: "Delta", fr: "Delta", pt: "Delta", it: "Delta", de: "Delta" },
  "tel.bop": { es: "BoP", ca: "BoP", en: "BoP", fr: "BoP", pt: "BoP", it: "BoP", de: "BoP" },
  "tel.sectors": { es: "Sectores", ca: "Sectors", en: "Sectors", fr: "Secteurs", pt: "Setores", it: "Settori", de: "Sektoren" },
  "tel.fuel": { es: "Combustible", ca: "Combustible", en: "Fuel", fr: "Carburant", pt: "Combustível", it: "Carburante", de: "Kraftstoff" },
  "tel.wear": { es: "Degradación", ca: "Degradació", en: "Degradation", fr: "Dégradation", pt: "Degradação", it: "Degrado", de: "Abbau" },
  "tel.balance": { es: "Balance", ca: "Balanç", en: "Balance", fr: "Équilibre", pt: "Equilíbrio", it: "Bilanciamento", de: "Balance" },
  "tel.laps": { es: "Vueltas", ca: "Voltes", en: "Laps", fr: "Tours", pt: "Voltas", it: "Giri", de: "Runden" },
  "tel.empty.practice": { es: "Sin vueltas de práctica. Entra a pista para ver tiempos, sectores y combustible.", ca: "Sense voltes de pràctica. Entra a pista per veure temps, sectors i combustible.", en: "No practice laps yet. Go on track to see times, sectors and fuel.", fr: "Pas encore de tours d'essais. Entrez en piste pour voir temps, secteurs et carburant.", pt: "Ainda sem voltas de treino. Entre na pista para ver tempos, setores e combustível.", it: "Nessun giro di prove. Entra in pista per vedere tempi, settori e carburante.", de: "Noch keine Trainingsrunden. Fahren Sie auf die Strecke für Zeiten, Sektoren und Kraftstoff." },
  "tel.empty.qualy": { es: "Sin tiempos de clasificación. Completa una vuelta lanzada para ver el delta.", ca: "Sense temps de classificació. Completa una volta llançada per veure el delta.", en: "No qualifying times yet. Complete a flying lap to see the delta.", fr: "Pas encore de temps de qualification. Bouclez un tour lancé pour voir le delta.", pt: "Ainda sem tempos de qualificação. Complete uma volta lançada para ver o delta.", it: "Nessun tempo di qualifica. Completa un giro lanciato per vedere il delta.", de: "Noch keine Qualifying-Zeiten. Fahren Sie eine fliegende Runde für das Delta." },
  "tel.empty.race": { es: "Sin datos de carrera. Cuando ruedes verás posición, combustible y degradación.", ca: "Sense dades de cursa. Quan rodís veuràs posició, combustible i degradació.", en: "No race data yet. Once you run you will see position, fuel and degradation.", fr: "Pas encore de données de course. En piste, vous verrez position, carburant et dégradation.", pt: "Ainda sem dados de corrida. Em pista verá posição, combustível e degradação.", it: "Nessun dato gara. In pista vedrai posizione, carburante e degrado.", de: "Noch keine Renndaten. Auf der Strecke sehen Sie Position, Kraftstoff und Abbau." },
  "tel.title": { es: "Telemetría IRSDK", ca: "Telemetria IRSDK", en: "IRSDK telemetry", fr: "Télémétrie IRSDK", pt: "Telemetria IRSDK", it: "Telemetria IRSDK", de: "IRSDK-Telemetrie" },
  "sync.preview": { es: "Vista previa de setups", ca: "Vista prèvia de setups", en: "Setup preview", fr: "Aperçu des setups", pt: "Pré-visualização de setups", it: "Anteprima setup", de: "Setup-Vorschau" },
  "sync.added": { es: "Añadidos", ca: "Afegits", en: "Added", fr: "Ajoutés", pt: "Adicionados", it: "Aggiunti", de: "Hinzugefügt" },
  "sync.updated": { es: "Actualizados", ca: "Actualitzats", en: "Updated", fr: "Mis à jour", pt: "Atualizados", it: "Aggiornati", de: "Aktualisiert" },
  "sync.skipped": { es: "Omitidos", ca: "Omesos", en: "Skipped", fr: "Ignorés", pt: "Ignorados", it: "Saltati", de: "Übersprungen" },
  "hud.launch": { es: "Lanzar HUD", ca: "Llança HUD", en: "Launch HUD", fr: "Lancer le HUD", pt: "Lançar HUD", it: "Avvia HUD", de: "HUD starten" },
  "account.link": { es: "Vincular cuenta", ca: "Vincula el compte", en: "Link account", fr: "Lier le compte", pt: "Vincular conta", it: "Collega account", de: "Konto verknüpfen" },
  "overlay.widgets": { es: "Widgets HUD", ca: "Widgets HUD", en: "HUD widgets", fr: "Widgets HUD", pt: "Widgets HUD", it: "Widget HUD", de: "HUD-Widgets" },
  "overlay.filter": { es: "Filtrar widgets…", ca: "Filtra widgets…", en: "Filter widgets…", fr: "Filtrer les widgets…", pt: "Filtrar widgets…", it: "Filtra widget…", de: "Widgets filtern…" },
  "overlay.presets": { es: "PRESETS", ca: "PRESETS", en: "PRESETS", fr: "PRÉRÉGLAGES", pt: "PRESETS", it: "PRESET", de: "VOREINSTELLUNGEN" },
  "overlay.race_endurance": { es: "Carrera / Endurance", ca: "Cursa / Endurance", en: "Race / Endurance", fr: "Course / Endurance", pt: "Corrida / Endurance", it: "Gara / Endurance", de: "Rennen / Endurance" },
  "overlay.practice_lap": { es: "Práctica / 1 vuelta", ca: "Pràctica / 1 volta", en: "Practice / 1 lap", fr: "Essais / 1 tour", pt: "Treino / 1 volta", it: "Prove / 1 giro", de: "Training / 1 Runde" },
  "overlay.show": { es: "MOSTRAR", ca: "MOSTRA", en: "SHOW", fr: "AFFICHER", pt: "MOSTRAR", it: "MOSTRA", de: "ANZEIGEN" },
  "overlay.on_track": { es: "En pista", ca: "En pista", en: "On track", fr: "En piste", pt: "Na pista", it: "In pista", de: "Auf der Strecke" },
  "overlay.in_boxes": { es: "En boxes", ca: "Als boxes", en: "In pits", fr: "Aux stands", pt: "Nos boxes", it: "Ai box", de: "In der Box" },
  "overlay.in_replay": { es: "En replay", ca: "En repetició", en: "In replay", fr: "En replay", pt: "Em replay", it: "In replay", de: "In Wiederholung" },
  "perf.activate": { es: "Activar", ca: "Activa", en: "Enable", fr: "Activer", pt: "Ativar", it: "Attiva", de: "Aktivieren" },
  "perf.later": { es: "Ahora no", ca: "Ara no", en: "Not now", fr: "Pas maintenant", pt: "Agora não", it: "Non ora", de: "Nicht jetzt" },
};

const langs = ["es", "ca", "en", "fr", "pt", "it", "de"];
const keys = Object.keys(catalog);
for (const lang of langs) {
  const out = {};
  for (const key of keys) {
    const value = catalog[key][lang];
    if (!value) throw new Error(`Missing ${lang} for ${key}`);
    out[key] = value;
  }
  writeFileSync(join(root, `${lang}.json`), `${JSON.stringify(out, null, 2)}\n`, "utf8");
}

const spanishMap = {};
for (const key of keys) spanishMap[catalog[key].es] = key;
writeFileSync(join(root, "spanish-source.json"), `${JSON.stringify(spanishMap, null, 2)}\n`, "utf8");
console.log(`[i18n] ${keys.length} keys → ${langs.join(", ")}`);
