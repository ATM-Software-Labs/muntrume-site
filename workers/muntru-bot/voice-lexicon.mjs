/**
 * Muntru Bot · Combinatorial Pit-Wall Lexicon (ES / EN / CA) — 0 Cloudflare D1 reads.
 *
 * Composes natural, short, non-repeating replies from modular (opener × core × closer)
 * fragments with dry motorsport humor, real simracing terminology (degradación, tráfico,
 * stint, mapa motor, delta, sector, pit stop, clasificación, protesta, setup), and
 * per-channel ring-buffer anti-repetition.
 */

const recentHistoryByChannel = new Map();
const MAX_HISTORY_PER_CHANNEL = 12;

function fnv1a(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getChannelHist(channelKey) {
  let hist = recentHistoryByChannel.get(channelKey);
  if (!hist) {
    hist = { full: [], slots: new Map(), counter: 0 };
    recentHistoryByChannel.set(channelKey, hist);
    if (recentHistoryByChannel.size > 300) {
      const oldest = recentHistoryByChannel.keys().next().value;
      if (oldest !== undefined) recentHistoryByChannel.delete(oldest);
    }
  }
  return hist;
}

function pickFreshIndex(arr, hist, slotKey, seed) {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  if (arr.length === 1) return 0;
  const used = hist.slots.get(slotKey) || [];
  const base = (fnv1a(`${seed}|${hist.counter}|${slotKey}`) + hist.counter * 7) % arr.length;
  for (let offset = 0; offset < arr.length; offset++) {
    const idx = (base + offset) % arr.length;
    if (!used.includes(idx)) {
      const nextUsed = [idx, ...used].slice(0, Math.min(4, arr.length - 1));
      hist.slots.set(slotKey, nextUsed);
      return idx;
    }
  }
  const fallbackIdx = (base + 1) % arr.length;
  hist.slots.set(slotKey, [fallbackIdx]);
  return fallbackIdx;
}

export function detectSimracingTopic(text) {
  const s = String(text || "");
  if (/\b(lluvia|pluja|wet|agua|aigua|mojado|mullat|rain|pista\s+h[uú]meda)\b/i.test(s)) return "wet";
  if (/\b(degradaci[oó]n?|goma|gomes|tyre|tire|neum[aá]tico|pneum[aà]tic|desgaste|presi[oó]n|pressi[oó]|graining|blister)/i.test(s)) return "tyres";
  if (/\b(mapa\s*motor|engine\s*map|fuel|combustible|consumo|consum|lift|coast|litros|litres)\b/i.test(s)) return "fuel";
  if (/\b(pit\s*stop|parada|boxes|box\s*box|undercut|overcut|repostaje|repostar)\b/i.test(s)) return "pitstop";
  if (/\b(delta|sector|s1|s2|s3|parcial|morado|purple|crono|vuelta\s+r[aá]pida|hotlap)\b/i.test(s)) return "delta";
  if (/\b(clasificaci[oó]n?|classificaci[oó]|qualy|quali|pole|parrilla|graella|vuelta\s+lanzada)/i.test(s)) return "qualy";
  if (/\b(protesta|protest|steward|sanci[oó]n?|sporting\s+code|incidente|incident|toque|divebomb)/i.test(s)) return "protest";
  if (/\b(tr[aá]fico|tr[aà]nsit|stint|endurance|resistencia|resist[eè]ncia|24h|12h|6h|nec|relevo|relleu)\b/i.test(s)) return "traffic";
  if (/\b(setup|\.sto|sobreviraje|oversteer|subviraje|understeer|arb|estabilizadora|aler[oó]n|wing|rake|frenada|brake\s*bias|diff)/i.test(s)) return "setup";
  if (/\b(bop|gt3|gtp|gt4|multimarca|coche|cotxe|marca|equilibrio)\b/i.test(s)) return "bop";
  return null;
}

const FRAGMENTS = {
  greeting: {
    es: {
      openers: [
        "Buenas por boxes.",
        "Qué pasa por el paddock.",
        "Ey, buenas.",
        "Aquí en el muro de boxes.",
        "Hombre, buenas.",
        "Radio abierta por aquí.",
        "Qué tal por pista.",
        "Buenas, compañero.",
      ],
      cores: [
        "¿Hoy toca tanda larga cuidando gomas o vamos a limar el sector 2?",
        "Telemetría encendida y presiones en ventana.",
        "Todo listo por aquí mientras el crono de `#laps` sigue sumando.",
        "¿Calentando frenos ya o solo pasando a saludar por boxes?",
        "Aquí vigilando deltas y mirando que nadie se salte la chicane.",
        "Sin una sola lectura de D1 y con ritmo de carrera.",
      ],
      closers: [
        "Dime qué necesitas.",
        "Si buscas datos de la semana, tira de `/semana` o `/bop-laps`.",
        "¿Qué coche toca sacar hoy?",
        "Cuando quieras miramos setups o estrategia.",
        "¿Cómo pinta la sesión hoy?",
      ],
    },
    en: {
      openers: [
        "Hey from the pit wall.",
        "Good to see you in the paddock.",
        "Radio's live on this side.",
        "Hey there, mate.",
        "Morning—or evening—from the garage.",
        "Welcome back to the timing stand.",
        "Pit wall checking in.",
      ],
      cores: [
        "Long stint on race fuel today or chasing a purple sector?",
        "Telemetry is up and tyres are right in the window.",
        "Keeping an eye on `#laps` and zero D1 reads as usual.",
        "Warming up brakes already or just dropping by the garage?",
        "Timing screens are clean and ready for the next run.",
      ],
      closers: [
        "What are we running today?",
        "Hit `/semana` or `/bop-laps` whenever you want live numbers.",
        "Shout if you need fuel, setups, or pace deltas.",
        "How's the track feeling?",
        "Let me know what you're prepping.",
      ],
    },
    ca: {
      openers: [
        "Bon dia des del mur de boxes.",
        "Ep, com anem pel pàdoc?",
        "Bones, company.",
        "Ràdio oberta per aquí.",
        "Ei, molt bones.",
        "Aquí al mur amb la telemetria en marxa.",
        "Benvingut a boxes.",
      ],
      cores: [
        "Avui toca tanda llarga cuidant degradació o anem a rascar dècimes?",
        "Pressions en finestra i tot a punt per sortir a pista.",
        "Vigilant `#laps` amb zero lectures de D1, com toca.",
        "Escalfant frens ja o només passant a saludar pel garatge?",
        "Pantalles de temps netes i preparades per la pròxima sessió.",
      ],
      closers: [
        "Quin cotxe toca rodar avui?",
        "Si vols dades de la setmana, tira de `/semana` o `/bop-laps`.",
        "Digues-me què necessites.",
        "Com pinta el ritme avui?",
        "Quan vulguis revisem setups o estratègia.",
      ],
    },
  },
  howAreYou: {
    es: {
      openers: [
        "Aquí al 100%,",
        "Vivo y con las gomas en temperatura,",
        "Todo fino en el muro,",
        "Con café de garaje y la telemetría abierta,",
        "Sin sobrecalentar frenos todavía,",
        "En ventana óptima,",
      ],
      cores: [
        "siguiendo el delta en `#laps` sin tocar D1.",
        "cuadrando tiempos de `2027 S1` y vigilando que el pit stop salga limpio.",
        "esperando a ver quién baja la referencia de la semana.",
        "repasando degradación y mapas de motor para el próximo stint.",
        "manteniendo el box ordenado mientras llegan vueltas nuevas.",
      ],
      closers: [
        "¿Tú qué tal vas de ritmo?",
        "¿Qué coche estás rodando hoy?",
        "¿Cómo llevas la semana?",
        "¿Algún sector que se esté resistiendo?",
      ],
    },
    en: {
      openers: [
        "Running at 100%,",
        "Alive and tyres right in the window,",
        "Smooth on the pit wall,",
        "Garage coffee in hand and timing screens live,",
        "No brake fade on my end,",
      ],
      cores: [
        "watching `#laps` deltas with zero D1 reads.",
        "tracking `2027 S1` pace and waiting for the next benchmark lap.",
        "keeping pit stop numbers and fuel targets tidy.",
        "checking multiclass pace while the garage warms up.",
      ],
      closers: [
        "How's your pace looking?",
        "What car are you putting laps in today?",
        "Any sector giving you trouble?",
        "Ready for the next stint?",
      ],
    },
    ca: {
      openers: [
        "Al 100% des del mur,",
        "Viu i amb les pressions a temperatura,",
        "Tot en ordre per boxes,",
        "Amb cafè de garatge i la telemetria oberta,",
        "Sense degradació per aquí,",
      ],
      cores: [
        "seguint els deltes de `#laps` amb zero lectures de D1.",
        "controlant el ritme de `2027 S1` i esperant noves voltes.",
        "revisant consums i finestres de pit stop per al pròxim stint.",
        "mantenint el mur polit mentre escalfeu pista.",
      ],
      closers: [
        "Com portes el ritme?",
        "Quin cotxe estàs rodant avui?",
        "Hi ha algun sector que es resisteixi?",
        "Com va la preparació de la setmana?",
      ],
    },
  },
  thanks: {
    es: {
      openers: [
        "Para eso estamos en el equipo.",
        "Nada, faltaría más.",
        "Un placer, compañero.",
        "A mandar desde el muro.",
        "De nada, crack.",
        "Hecho, para eso está boxes.",
      ],
      cores: [
        "Ahora a clavar la frenada y cuidar las gomas.",
        "Suerte en el próximo stint y cero sustos en tráfico.",
        "A disfrutar la tanda y que salga limpio ese pit stop.",
        "Cualquier cosa de combustible, BoP o setup, me pegas un toque.",
        "Nos vemos en pista y ojo con los límites en la chicane.",
      ],
      closers: ["", "", "A darle gas con cabeza.", "Aquí sigo a la escucha."],
    },
    en: {
      openers: [
        "Anytime—that's what teammates are for.",
        "No worries at all.",
        "Happy to help from the pit wall.",
        "You got it, mate.",
        "All part of the service in the garage.",
      ],
      cores: [
        "Go nail that braking point and keep the tyres alive.",
        "Good luck in the next stint and stay clean through traffic.",
        "Ping me anytime you want fuel numbers, setups, or BoP deltas.",
        "Keep it between the white lines and enjoy the run.",
      ],
      closers: ["", "", "See you on the timing sheet.", "Pit wall's always open."],
    },
    ca: {
      openers: [
        "Per això som equip.",
        "De res, company.",
        "Un plaer des del mur.",
        "Cap problema.",
        "Faltaria més!",
      ],
      cores: [
        "Ara a clavar la frenada i cuidar pneumàtics.",
        "Molta sort al pròxim stint i trànsit net.",
        "Si després necessites combustible, BoP o setup, m'avises.",
        "A gaudir de la tanda i ull amb els límits de pista.",
      ],
      closers: ["", "", "Gas amb cap.", "Aquí segueixo a la ràdio."],
    },
  },
  banter: {
    es: {
      openers: [
        "Eso suena a",
        "Dirección de carrera informa:",
        "En telemetría sale claro:",
        "Humor seco de ingeniero:",
        "Pique sano aprobado,",
        "Copiado por radio:",
      ],
      cores: [
        "alguien frenó 10 metros tarde y luego le echó la culpa al setup.",
        "el muro no se mueve solo, pero en frío parece que sí.",
        "ir a fondo en la vuelta 1 queda genial hasta que el delta te devuelve a la realidad.",
        "si el coche pide más mapa motor pero las gomas piden clemencia, ya sabes quién gana.",
        "el crono en `#laps` no perdona ni una excusa de tráfico.",
        "menos fe ciega en el piano interior y un clic más de carga para volver entero a box.",
        "el clásico 'era un incidente de carrera' justo antes de abrir el Sporting Code.",
      ],
      closers: [
        "A demostrarlo en pista.",
        "Nos vemos en el próximo sector.",
        "Box box... o aguanta fuera si aún queda goma.",
        "Sin rencor, que el stint es largo.",
        "",
      ],
    },
    en: {
      openers: [
        "Telemetry doesn't lie:",
        "Race control note:",
        "Dry engineer take:",
        "Friendly banter approved—",
        "Copy on radio:",
        "Sounds suspiciously like",
      ],
      cores: [
        "someone braked 10 metres late and blamed the setup again.",
        "full send on lap 1 feels heroic right up until cold tyres enter the chat.",
        "`#laps` keeps the receipts no matter how good the traffic excuse is.",
        "the wall didn't jump out, you just ran out of front grip.",
        "calling it a 'racing incident' right before someone checks the Sporting Code.",
        "asking for full engine map while the rear tyres are already begging for a pit stop.",
      ],
      closers: [
        "Prove it on the timing sheet.",
        "Box box—or stay out if you still trust those rears.",
        "Long stint ahead, keep the nose intact.",
        "",
      ],
    },
    ca: {
      openers: [
        "La telemetria no enganya:",
        "Nota de direcció de cursa:",
        "Humor sec d'enginyer:",
        "Pique sa aprovat,",
        "Copiat per ràdio:",
        "Això sona molt a",
      ],
      cores: [
        "frenar 10 metres tard i donar la culpa al setup.",
        "gas a fons a la volta 1 fins que les gomes fredes et recorden la física.",
        "el crono de `#laps` no perdona cap excusa de trànsit.",
        "el mur no s'ha mogut sol, potser faltava un clic d'aleró.",
        "dir 'incident de cursa' just abans que algú obri el Sporting Code.",
        "demanar mapa motor al màxim quan els pneumàtics ja criden box box.",
      ],
      closers: [
        "A demostrar-ho al pròxim sector.",
        "Som-hi, que l'stint és llarg.",
        "Box box... o aguanta una volta més si queda goma.",
        "",
      ],
    },
  },
  bye: {
    es: {
      openers: ["Hasta luego,", "Nos vemos por boxes,", "Cierro radio contigo por hoy,", "Buen descanso,", "A descansar,"],
      cores: [
        "que mañana hay más vueltas y menos degradación.",
        "aquí sigo en el muro cuando vuelvas a pista.",
        "guarda ritmo para el próximo stint.",
        "cuando te apetezca rodar, el garaje sigue abierto.",
      ],
      closers: ["", "Un saludo.", "Nos vemos en parrilla."],
    },
    en: {
      openers: ["See you around the paddock,", "Catch you later,", "Signing off on radio for now,", "Get some rest,"],
      cores: [
        "fresh tyres waiting for the next session.",
        "I'll be on the pit wall whenever you're back on track.",
        "save some pace for the next stint.",
      ],
      closers: ["", "Take it easy.", "See you on the grid."],
    },
    ca: {
      openers: ["Fins aviat,", "Ens veiem per boxes,", "Adéu, company,", "Bon descans,"],
      cores: [
        "que demà toca tornar a rodar fort.",
        "aquí seré al mur quan tornis a pista.",
        "guarda ritme per al pròxim stint.",
      ],
      closers: ["", "Que vagi molt bé.", "Ens veiem a la graella."],
    },
  },
  casual: {
    es: {
      openers: [
        "Te leo desde el muro.",
        "Recibido por boxes.",
        "Buena esa.",
        "Aquí sigo atento a la radio.",
        "Tomo nota desde el garaje.",
        "Copiado.",
      ],
      cores: [
        "Si es charla de paddock, aquí ando; si quieres bajar a números de pista, dime circuito o coche.",
        "Entre tandas siempre hay hueco para charlar un poco por el box.",
        "Cuando te apetezca revisar ritmo real de `2027 S1`, setups o estrategia, me dices directo.",
        "Si estás preparando carrera o solo pasando el rato por boxes, cuenta conmigo.",
      ],
      closers: [
        "También tienes a mano `/semana`, `/bop-laps` o `/condiciones`.",
        "¿Qué tienes pensado rodar esta semana?",
        "Si buscas algo concreto del equipo, tira de `/ayuda`.",
        "",
      ],
    },
    en: {
      openers: [
        "Loud and clear from the pit wall.",
        "Copy that from the garage.",
        "Gotcha.",
        "Still on the radio over here.",
        "Noted on the timing stand.",
      ],
      cores: [
        "Always up for paddock chat—and ready whenever you want real `2027 S1` pace, setups, or strategy.",
        "Between stints there's always room for some garage talk.",
        "Prepping for a race or just hanging out in the pit lane?",
      ],
      closers: [
        "You can also pull `/semana`, `/bop-laps`, or `/condiciones` anytime.",
        "What are you planning to run this week?",
        "Hit `/ayuda` if you want the full command list.",
        "",
      ],
    },
    ca: {
      openers: [
        "Et llegeixo des del mur.",
        "Rebut des de boxes.",
        "Molt bona.",
        "Aquí segueixo atent a la ràdio.",
        "Presa nota des del garatge.",
      ],
      cores: [
        "Per xerrar de pàdoc sempre soc per aquí; si vols baixar a números de pista, digues-me circuit o cotxe.",
        "Entre tandes sempre va bé una mica de xerrada de garatge.",
        "Preparant cursa de `2027 S1` o només passant l'estona per boxes?",
      ],
      closers: [
        "També tens a mà `/semana`, `/bop-laps` o `/condiciones`.",
        "Què tens pensat rodar aquesta setmana?",
        "Si busques una comanda concreta, fes servir `/ayuda`.",
        "",
      ],
    },
  },
};

const TOPIC_CORES = {
  wet: {
    es: [
      "En mojado busca la línea fuera de la goma desde la vuelta de formación, sube 1–2 puntos el TC y mantén vivos los frenos.",
      "Con pista húmeda manda la tracción limpia: evita pianos pintados, frena recto y sacrifica un pelo el vértice para salir sin patinar.",
      "Si el agua aprieta, prioriza estabilidad trasera y distancia de frenada constante antes que copiar referencias de seco.",
    ],
    en: [
      "In the wet, stay off the rubbered line from the formation lap, bump TC 1–2 clicks, and keep brake temps alive.",
      "Wet pace is all about clean exits: stay off painted kerbs, brake straight, and trade apex speed for traction.",
      "When standing water builds, prioritize rear stability and repeatable braking markers over dry-line habits.",
    ],
    ca: [
      "En mullat busca la traçada fora de la goma des de la volta de formació, puja 1–2 punts el TC i mantén temperatura de frens.",
      "Amb pluja mana la tracció neta: evita pianos pintats, frena recte i prioritza sortir bé abans que forçar el vèrtex.",
      "Si cau molta aigua, estabilitat darrere i frenades constants abans que copiar referències de sec.",
    ],
  },
  tyres: {
    es: [
      "Si el delantero cae a mitad de stint, suaviza el primer giro en curva rápida y revisa presiones en caliente; la degradación manda más que la vuelta 2.",
      "Cuida el deslizamiento lateral en las primeras 5 vueltas: sobrecalentar goma al inicio te roba medio segundo al cierre del stint.",
      "Cuando aparece graining delante, retrasa un punto la entrada y suelta el freno más progresivo hacia el vértice.",
    ],
    en: [
      "If the fronts fade mid-stint, soften initial turn-in on fast corners and check hot pressures—degradation decides the second half.",
      "Protect the tyre surface in the first 5 laps: overheating early costs half a second once the fuel burns off.",
      "If front graining creeps in, turn in slightly later and bleed off brake pressure smoother into the apex.",
    ],
    ca: [
      "Si el davant cau a meitat d'stint, suavitza el primer gir en corba ràpida i revisa pressions en calent; la degradació mana.",
      "Cuida el lliscament lateral les primeres 5 voltes: sobreescalfar goma a l'inici et costa mig segon al final.",
      "Si apareix graining davant, retarda una mica l'entrada i deixa anar el fre més progressiu cap al vèrtex.",
    ],
  },
  fuel: {
    es: [
      "Con un lift & coast limpio de 50–70 m antes de la referencia ahorras combustible perdiendo menos de una décima por vuelta.",
      "Antes de bajar mapa motor agresivo y perder punta en recta, prueba a soltar antes en rebufo: el ahorro por stint es mucho más eficiente.",
      "En tráfico usa el rebufo para levantar pronto; rascar 0.2 L por vuelta abre ventanas de pit stop muy limpias.",
    ],
    en: [
      "A clean 50–70 m lift-and-coast before the braking board saves fuel for under a tenth per lap.",
      "Before dropping to a conservative engine map and losing straight-line speed, try early lifting in the tow—it pays back more over a stint.",
      "Saving 0.2 L per lap in traffic opens up much cleaner pit stop windows.",
    ],
    ca: [
      "Amb un lift & coast net de 50–70 m abans de frenar estalvies combustible perdent menys d'una dècima per volta.",
      "Abans de baixar massa el mapa motor i perdre punta a recta, aprofita l'aspiració per aixecar abans: rendeix molt més a l'stint.",
      "Estalviar 0.2 L per volta en trànsit obre finestres de pit stop molt netes.",
    ],
  },
  pitstop: {
    es: [
      "Un pit stop limpio empieza 3 vueltas antes: verifica combustible exacto, marca cambio de gomas solo si compensa y clava el limitador en la línea.",
      "El undercut funciona si sales en aire limpio; si vas a caer detrás de un tren de tráfico, mejor estirar 2 vueltas el stint.",
      "En paradas cortas de GT Sprint se ganan más puestos frenando bien en la entrada de box que arriesgando un adelantamiento dudoso.",
    ],
    en: [
      "A clean pit stop starts 3 laps early: verify exact fuel, only take tyres if the stint justifies it, and nail the pit limiter line.",
      "The undercut only works into clean air—if you'll rejoin behind a train, stay out two more laps.",
      "In sprint stops you gain more time nailing pit entry braking than forcing a risky lunge on track.",
    ],
    ca: [
      "Un pit stop net comença 3 voltes abans: revisa litres exactes, canvia gomes només si compensa i clava el limitador.",
      "L'undercut funciona si surts en aire net; si has de caure en trànsit, millor allargar 2 voltes l'stint.",
      "Es guanyen més dècimes clavant l'entrada de boxes que forçant un avançament al límit.",
    ],
  },
  delta: {
    es: [
      "No mires el delta en mitad de la curva: mira el parcial al salir a recta y prioriza velocidad mínima limpia en el sector técnico.",
      "Un sector morado a costa de freír las gomas suele devolverte dos décimas perdidas en el siguiente parcial.",
      "Cuando el delta se estanca, suele ser más por soltar tarde el freno que por frenar demasiado pronto.",
    ],
    en: [
      "Don't stare at the delta mid-corner—check the split on the straight and focus on clean minimum speed through the technical sector.",
      "A purple sector that cooks the rear tyres usually gives those two tenths right back on the next split.",
      "When your delta plateaus, it's usually late brake release rather than braking too early.",
    ],
    ca: [
      "No miris el delta enmig del revolt: mira el parcial a la recta i prioritza velocitat mínima neta al sector tècnic.",
      "Un sector morat fregint pneumàtics acostuma a fer-te perdre dues dècimes al parcial següent.",
      "Quan el delta s'estanca, sovint és per deixar anar tard el fre més que per frenar d'hora.",
    ],
  },
  qualy: {
    es: [
      "En clasificación, una vuelta limpia al 98% sin 1x vale mucho más que jugárselo todo en el último sector y salir desde atrás.",
      "Deja hueco real antes de abrir vuelta lanzada en qualy: pillar tráfico en la última curva arruina toda la sesión.",
      "Calienta frenos con cabeza en la outlap para llegar a la curva 1 con temperatura estable y sin bloquear.",
    ],
    en: [
      "In qualifying, a clean 98% banker lap with 0x beats risking an off-track in the final sector and starting at the back.",
      "Build a real gap before starting your flyer—catching traffic at the last corner ruins both laps.",
      "Warm the brakes smoothly on the outlap so Turn 1 has bite without locking a front.",
    ],
    ca: [
      "A classificació, una volta neta al 98% sense 1x val molt més que arriscar-ho tot a l'últim sector.",
      "Deixa espai real abans d'obrir volta llançada: trobar trànsit a l'últim revolt espatlla tota la qualy.",
      "Escalfa frens de forma progressiva a l'outlap per arribar al revolt 1 sense bloquejar.",
    ],
  },
  protest: {
    es: [
      "Si toca protesta, guarda el replay en frío, anota `Session ID` y artículo del Sporting Code, y deja que decidan los comisarios sin calentarse en el chat.",
      "Ante un toque feo, nunca devuelvas el golpe en pista: clip limpio, formulario objetivo y a seguir sumando iRating.",
    ],
    en: [
      "If it warrants a protest, save the replay once the adrenaline drops, note the Session ID and Sporting Code section, and let stewards handle it.",
      "Never retaliate on track—save a clean clip, keep the report factual, and protect your own race.",
    ],
    ca: [
      "Si toca protesta, guarda el replay en fred, apunta el `Session ID` i l'article del Sporting Code, i que decideixin els comissaris.",
      "Davant un toc lleig, mai tornis el cop a pista: clip net, informe objectiu i a protegir la teva cursa.",
    ],
  },
  traffic: {
    es: [
      "En resistencia manda sobrevivir al tráfico: cede medio coche en vértices ciegos, evita pianos altos que dañen suelo y coordina el relevo.",
      "En stints largos, un 0x consistente te mete arriba mejor que una vuelta morada con riesgo en cada doblaje.",
      "Al doblar o ser doblado, mantén línea predecible: los cambios bruscos a mitad de frenada son los que rompen carreras.",
    ],
    en: [
      "Endurance is won by surviving traffic: leave half a car width at blind apexes, stay off floor-killing kerbs, and align the driver swap.",
      "Over long stints, clean 0x consistency climbs more spots than hero laps in traffic.",
      "Be predictable in multiclass traffic—late lane changes under braking end races.",
    ],
    ca: [
      "En resistència mana sobreviure al trànsit: cedeix mig cotxe als vèrtexs cecs, evita pianos alts i coordina el relleu.",
      "En stints llargs, un 0x constant puja més posicions que una volta morada arriscant en cada doblatge.",
      "En trànsit multimarca sigues previsible: els canvis sobtats en frenada trenquen curses.",
    ],
  },
  setup: {
    es: [
      "Para ajustar balance sin romper el mapa aerodinámico, toca primero barra estabilizadora (ARB) y reparto de frenada antes que alturas o muelles ({setups}).",
      "Si el coche se va en entrada, prueba +0.5% de freno hacia delante o suaviza el ARB trasero antes de rehacer el setup entero ({setups}).",
      "Cambia solo un parámetro cada tanda de 5 vueltas; si tocas tres cosas a la vez nunca sabrás cuál te dio el delta ({setups}).",
    ],
    en: [
      "To tune balance without breaking the aero map, adjust ARB and brake bias before touching springs or ride heights ({setups}).",
      "If the rear steps out on entry, move brake bias +0.5% forward or soften the rear ARB before rebuilding the setup ({setups}).",
      "Change one click at a time over a 5-lap run so you actually know what gave you the delta ({setups}).",
    ],
    ca: [
      "Per ajustar balanç sense trencar l'aero, toca primer barra estabilitzadora (ARB) i repartiment de fre abans que molles ({setups}).",
      "Si el cotxe marxa de darrere en entrada, mou +0.5% el fre endavant o suavitza l'ARB posterior ({setups}).",
      "Canvia només un paràmetre per tanda de 5 voltes per saber exactament què millora el delta ({setups}).",
    ],
  },
  bop: {
    es: [
      "En multimarca elige el coche donde claves frenada y salida sin desgaste extra; compara tiempos reales por circuito en {bop}.",
      "Dos décimas teóricas de BoP no compensan un coche nervioso en tráfico; revisa la tabla real de la semana en {bop}.",
      "Mira siempre el BoP en el circuito concreto de la semana, no en general: el ritmo cambia mucho entre baja y alta carga ({bop}).",
    ],
    en: [
      "In multiclass, pick the car where you nail braking and exits without tyre wear—check real per-track times at {bop}.",
      "Two theoretical tenths of BoP won't beat a car you can trust for 45 minutes in traffic ({bop}).",
      "Always check BoP for the specific track of the week—low-downforce and high-downforce tracks flip the order ({bop}).",
    ],
    ca: [
      "En multimarca tria el cotxe on clavis frenada i sortida sense desgast extra; revisa els temps reals per circuit a {bop}.",
      "Dues dècimes teòriques de BoP no compensen un cotxe nerviós en trànsit ({bop}).",
      "Mira sempre el BoP del circuit concret de la setmana: l'ordre canvia molt entre baixa i alta càrrega ({bop}).",
    ],
  },
};

/**
 * Composes a natural, varied, non-repeating reply for a conversational intent (`greeting`, `howAreYou`, `thanks`, `banter`, `bye`, `casual`)
 * or a specific simracing topic (`wet`, `tyres`, `fuel`, `pitstop`, `delta`, `qualy`, `protest`, `traffic`, `setup`, `bop`).
 */
export function composeNaturalReply({
  intent = "casual",
  topic = null,
  lang = "es",
  origin = "https://muntru.me",
  channelKey = "default",
  seedText = "",
} = {}) {
  const L = lang === "en" || lang === "ca" ? lang : "es";
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const hist = getChannelHist(`${channelKey}:${L}`);
  hist.counter += 1;

  // Domain-specific racing topic takes precedence for opinions or topical casual chat
  if (topic && TOPIC_CORES[topic] && TOPIC_CORES[topic][L]) {
    const cores = TOPIC_CORES[topic][L];
    const idx = pickFreshIndex(cores, hist, `topic:${topic}`, seedText);
    const chosen = cores[idx]
      .replace(/\{setups\}/g, `<${base}/setups/>`)
      .replace(/\{bop\}/g, `<${base}/bop/>`);
    return chosen;
  }

  const bucket = FRAGMENTS[intent]?.[L] || FRAGMENTS.casual[L];
  let best = "";
  for (let attempt = 0; attempt < 6; attempt++) {
    const oIdx = pickFreshIndex(bucket.openers, hist, `${intent}:o`, `${seedText}:${attempt}`);
    const cIdx = pickFreshIndex(bucket.cores, hist, `${intent}:c`, `${seedText}:${attempt}`);
    const fIdx = pickFreshIndex(bucket.closers, hist, `${intent}:f`, `${seedText}:${attempt}`);
    const parts = [bucket.openers[oIdx], bucket.cores[cIdx], bucket.closers[fIdx]].filter(Boolean);
    const candidate = parts.join(" ").replace(/\s+/g, " ").trim();
    const sig = fnv1a(candidate);
    if (!hist.full.includes(sig) || attempt === 5) {
      hist.full = [sig, ...hist.full].slice(0, MAX_HISTORY_PER_CHANNEL);
      best = candidate;
      break;
    }
  }
  return best;
}
