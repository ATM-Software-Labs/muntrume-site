export type CalloutKind = "info" | "tip" | "warn" | "rule";
export type DiagramKind = "licenses" | "team-flow" | "driver-swap";

export interface DocCallout {
  kind: CalloutKind;
  title: string;
  body: string;
}

export interface DocSection {
  id: string;
  title: string;
  paragraphs: string[];
  steps?: string[];
  table?: { headers: string[]; rows: string[][] };
  callouts?: DocCallout[];
  diagram?: DiagramKind;
  faq?: Array<{ q: string; a: string }>;
}

export interface DocModule {
  slug: string;
  number: string;
  category: "Primeros Pasos" | "Pista & Rendimiento" | "Equipo & Endurance";
  title: string;
  shortTitle: string;
  level: "Principiante" | "Intermedio" | "Equipo";
  readMinutes: number;
  description: string;
  tldr: [string, string, string];
  sections: DocSection[];
}

export interface CreatorCredit {
  name: string;
  focus: string;
  url: string;
  note: string;
}

export interface WebSource {
  name: string;
  domain: string;
  url: string;
  scope: string;
}

export interface DocPdfAsset {
  title: string;
  desc: string;
  href: string;
  badge: string;
}

export const DOC_PDFS_ES: DocPdfAsset[] = [
  {
    title: "Megaguía Completa MMT (ES)",
    desc: "Resumen imprimible de los 8 módulos (0 → Endurance) listo para llevar offline.",
    href: "/docs/pdfs/mmt-megaguia-pilotos-es.pdf",
    badge: "PDF · ES",
  },
  {
    title: "Checklist de Resistencia & Driver Swap",
    desc: "Hoja de verificación rápida pre-carrera, relevos en boxes y Fair Share (ES/EN).",
    href: "/docs/pdfs/mmt-endurance-checklist.pdf",
    badge: "PDF · Pit Wall",
  },
];

export const WEB_SOURCES_ES: WebSource[] = [
  {
    name: "iRacing Official Sporting Code",
    domain: "iracing.com",
    url: "https://www.iracing.com/iracing-official-sporting-code/",
    scope: "Reglamento oficial de licencias, Safety Rating (SR), incidentes (1x/2x/4x), banderas azules y protestas.",
  },
  {
    name: "iRacing Support & Knowledge Base",
    domain: "support.iracing.com",
    url: "https://support.iracing.com/",
    scope: "Conversión de cuentas Steam a web, renovaciones, Active Reset, configuración de Teams y Fair Share.",
  },
  {
    name: "iRacing Official Series & Season Schedule",
    domain: "iracing.com/seasons",
    url: "https://www.iracing.com/seasons/",
    scope: "Estructura de temporadas de 12 semanas, créditos de participación (8/12) y eventos especiales.",
  },
  {
    name: "Garage 61 Documentation & Telemetry",
    domain: "garage61.net",
    url: "https://garage61.net/",
    scope: "Referencia técnica de análisis de telemetría, comparativa de vueltas y consumo real de combustible.",
  },
  {
    name: "iRacing Buyers Guide (Comunidad)",
    domain: "irbg.net",
    url: "https://irbg.net/",
    scope: "Referencia comunitaria para analizar rotación de circuitos por temporada.",
  },
  {
    name: "Muntrume Motorsport · API & Catálogos Estáticos",
    domain: "muntru.me / api.muntru.me",
    url: "https://muntru.me/api/",
    scope: "Documentación técnica interna, calendario 2027 S1, planificación de stints (/endurance/) y catálogo .sto.",
  },
];

export const SPANISH_CREATORS: CreatorCredit[] = [
  {
    name: "Stradi (YouTube)",
    focus: "Guías de iniciación en iRacing, FOV, compras y licencias",
    url: "https://www.youtube.com/results?search_query=Stradi+iRacing",
    note: "Referente hispanohablante en tutoriales claros para empezar en iRacing.",
  },
  {
    name: "Sim On You (YouTube)",
    focus: "Técnica de conducción, trazadas y progresión desde Rookie",
    url: "https://www.youtube.com/results?search_query=Sim+On+You+iRacing",
    note: "Explicaciones prácticas sobre gestión de carrera y aprendizaje de circuitos.",
  },
  {
    name: "Heikki360ES (YouTube)",
    focus: "Directos, análisis de series oficiales, resistencia y actualidad iRacing",
    url: "https://www.youtube.com/results?search_query=Heikki360ES+iRacing",
    note: "Cobertura en español de eventos especiales, splits altos y comunidad.",
  },
  {
    name: "Pablo López (YouTube)",
    focus: "Telemetría, técnica de vuelta, estrategia de carrera y entrenamiento",
    url: "https://www.youtube.com/results?search_query=Pablo+Lopez+iRacing",
    note: "Enfoque técnico en ritmo, análisis de vueltas y gestión de neumáticos.",
  },
  {
    name: "Digiprost (YouTube)",
    focus: "Hardware simracing, calibración, volantes, pedales y configuración",
    url: "https://www.youtube.com/results?search_query=Digiprost+iRacing",
    note: "Referencia técnica en ajuste de periféricos, FFB y rendimiento.",
  },
  {
    name: "SimracingCoach (YouTube)",
    focus: "Guías técnicas en español sobre frenada, FFB y consistencia en pista",
    url: "https://www.youtube.com/results?search_query=SimracingCoach+iRacing",
    note: "Explicaciones paso a paso orientadas a mejorar técnica y regularidad.",
  },
];

export const DOC_MODULES: DocModule[] = [
  {
    slug: "cuenta-suscripcion-contenido",
    number: "01",
    category: "Primeros Pasos",
    title: "Cuenta iRacing, Ahorro en Suscripción y Contenido Base",
    shortTitle: "Cuenta, Suscripción y Base",
    level: "Principiante",
    readMinutes: 6,
    description: "Cómo crear tu cuenta de iRacing sin pagar de más, desvincular Steam para renovar en Black Friday y distinguir contenido base, oficial y Legacy.",
    tldr: [
      "Crea tu cuenta directo en iRacing.com (o pide a soporte desvincularla de Steam) para aprovechar el -25 % de Black Friday.",
      "Desactiva la renovación automática nada más registrarte para controlar siempre cuándo y a qué precio renuevas.",
      "Nunca compres contenido [Legacy] pensando en correr series oficiales: solo sirve para sesiones privadas o colección.",
    ],
    sections: [
      {
        id: "registro-y-steam",
        title: "Registro en web vs. Steam y renovación consciente",
        paragraphs: [
          "Si todavía no tienes cuenta, el camino más cómodo a largo plazo es registrarte directamente en iRacing.com con una oferta de bienvenida (1 o 2 años). Si ya entraste por Steam porque viste un descuento inicial muy barato, puedes correr sin problema y más adelante escribir a soporte de iRacing solicitando la migración a cuenta directa de iRacing.",
          "¿Por qué importa desvincular Steam? Porque las ofertas anuales de renovación para cuentas ya existentes —especialmente el clásico -25 % de Black Friday en noviembre— se aplican de forma directa y sencilla en cuentas web de iRacing, además de poder usar tus créditos de participación (Participation Credits) para abaratar la renovación.",
        ],
        steps: [
          "Al terminar tu primer registro, entra en Account → Billing y desactiva la renovación automática (Auto-Renew).",
          "Si empezaste en Steam y quieres pasar a cuenta web, abre ticket en support@iracing.com pidiendo 'Convert my Steam account to a direct iRacing account'.",
          "Marca en el calendario noviembre (Black Friday) para añadir 1 o 2 años acumulados: el tiempo se suma al final de tu suscripción actual, nunca se pierde.",
        ],
        callouts: [
          {
            kind: "tip",
            title: "Consejo de ahorro MMT",
            body: "Si corres 8 de 12 semanas en dos series oficiales cada temporada, acumulas hasta $40 al año en créditos que se descuentan directamente de tus compras o renovaciones.",
          },
          {
            kind: "warn",
            title: "Error típico",
            body: "Dejar la renovación automática mensual activa: en 12 meses pagarás casi el doble que renovando anualmente en oferta.",
          },
        ],
      },
      {
        id: "contenido-base-oficial-legacy",
        title: "Mapa visual: Contenido Base vs. Oficial vs. Legacy",
        paragraphs: [
          "Una duda habitual al entrar es pensar que tienes que gastar cientos de dólares el primer día. Falso: tu suscripción ya incluye coches escuela fantásticos y circuitos míticos con los que puedes competir temporadas enteras.",
        ],
        table: {
          headers: ["Tipo de contenido", "Coste", "Ejemplos reales", "¿Sirve en series oficiales?"],
          rows: [
            [
              "Contenido Base incluido",
              "$0 (incluido)",
              "Mazda MX-5, Toyota GR86, BMW M2, Formula 1600, Formula Vee · Okayama, Summit Point, Lime Rock, Oulton Park, Tsukuba, Navarra, Rudskogen",
              "Sí · Base de Rookie y varias semanas de Clase D/C",
            ],
            [
              "Contenido Oficial de pago",
              "$11.95 coche / $14.95 circuito",
              "GT3 (Ferrari 296, Porsche 992, Mustang, Temerario), GTP, Spa, Monza, Daytona, Watkins Glen, Sebring",
              "Sí · Imprescindible al subir a GT4, GT3, Formula C/B o IMSA",
            ],
            [
              "Contenido [Legacy]",
              "$2.95 – $4.95",
              "Modelos antiguos retirados y trazados escaneados hace años con etiqueta [Legacy]",
              "No · Solo uso en sesiones privadas (Hosted) o Test Drive",
            ],
          ],
        },
        callouts: [
          {
            kind: "rule",
            title: "Regla de oro MMT",
            body: "Antes de comprar cualquier coche o circuito, comprueba siempre el planificador de /calendar/ para confirmar que está activo en la temporada 2027 Season 1 y que no lleva etiqueta [Legacy].",
          },
        ],
      },
    ],
  },
  {
    slug: "hardware-calibracion-fov-hud",
    number: "02",
    category: "Primeros Pasos",
    title: "Hardware, Calibración, FOV y HUD Interno",
    shortTitle: "Hardware, FOV y HUD",
    level: "Principiante",
    readMinutes: 7,
    description: "Calibración correcta de volante y pedales, bite point del embrague, Active Reset en Test Drive, cálculo exacto de FOV y configuración de Black Boxes.",
    tldr: [
      "Iguala los grados de giro del volante, pon Force Factor a 0.0 si tienes freno load cell y usa Auto FFB para evitar clipping.",
      "Asigna Active Reset en Test Drive para repetir una sola curva o una vuelta de Qualy al instante sin volver a calentar neumáticos.",
      "Calcula el FOV real con el ancho y distancia de tu monitor: frenarás con mucha más precisión desde el primer día.",
    ],
    sections: [
      {
        id: "calibracion-y-embrague",
        title: "Calibración de volante, pedales y punto de mordida (Bite Point)",
        paragraphs: [
          "Entra en Options → Drive y ejecuta el asistente de calibración de volante y pedales. Asegúrate de que el ángulo configurado en el software de tu base (habitualmente 900° o 1080°) coincida con el que detecta iRacing; el simulador ajustará automáticamente el bloqueo por coche.",
          "En salidas en parado (como MX-5, F4 o Porsche Cup) sin volante de doble leva, puedes configurar un botón como segundo embrague o calibrar el recorrido del pedal para localizar el punto de mordida (bite point): el punto exacto donde el coche empieza a querer avanzar al acelerar sin patinar en exceso.",
        ],
        steps: [
          "Pedales Load Cell (célula de carga): fija 'Force Factor' en 0.0 para que la frenada sea 100 % proporcional a la presión de tu pie.",
          "Fuerza FFB sin clipping: da 3 vueltas limpias en pista, abre la Black Box F9 (Graphics Adjustments) y pulsa 'Auto' junto a FFB Strength.",
          "Mapea en el volante estos 6 botones imprescindibles: Reset / Tow, Pit Speed Limiter, Push-to-Talk, Black Box (siguiente/anterior/ajustar), Brake Bias ± y Visor Tear-Off.",
        ],
        callouts: [
          {
            kind: "tip",
            title: "Truco pro: Active Reset en Test Drive",
            body: "Asigna dos botones a 'Active Reset Save Start Point' y 'Active Reset Run'. En Test Drive, guarda el punto antes de una curva difícil o justo antes de cruzar meta con gomas calientes: cada vez que pulses Run volverás exactamente ahí con la misma temperatura de neumáticos.",
          },
        ],
      },
      {
        id: "fov-espejos-blackbox",
        title: "Cálculo exacto de FOV, espejos y Black Boxes",
        paragraphs: [
          "El FOV (Field of View) determina cuánto mundo ves en pantalla. Un FOV demasiado abierto hace que las curvas parezcan más lejanas y rápidas de lo real, provocando errores constantes de frenada. Usa una cinta métrica: mide el ancho visible de tu pantalla y la distancia exacta desde tus ojos al monitor, e introduce ambos valores en Options → Graphics → Monitors.",
          "Para compensar la visión lateral sin deformar el FOV, activa el Virtual Mirror (espejo virtual superior) con un ángulo cómodo (~110°–120°) y ordena tus Black Boxes (F1 tiempos, F3 relativo, F4 combustible, F5 neumáticos) pulsando Alt+K dentro del coche.",
        ],
        callouts: [
          {
            kind: "warn",
            title: "Error típico",
            body: "Subir el FOV a 85°–95° en un solo monitor de 27 pulgadas para 'ver más': perderás por completo la sensación real de distancia al vértice.",
          },
        ],
      },
      {
        id: "fov-frenada-fino",
        title: "Ajuste fino de FOV, asiento y frenada (Trail Braking y Load Cell)",
        paragraphs: [
          "Una vez fijado el FOV matemático correcto, ajusta únicamente la posición de la cámara dentro del cockpit (Ctrl+F12 en repetición → guardar en el coche) para ver el vértice y los indicadores de cambio sin deformar la perspectiva. Un ligero ajuste de altura/distancia del asiento resuelve la visibilidad sin romper la memoria muscular.",
          "En frenada, la mayor ganancia de tiempo y seguridad viene del trail braking: alcanza el pico de presión (75%–85% en GT3 sin abusar del ABS) en línea recta y suelta el pedal de forma progresiva mientras giras hacia el vértice. Con pedales de célula de carga (Load Cell), fija Brake Force Factor en 0.00 en iRacing para tener una curva 100% lineal.",
        ],
        table: {
          headers: ["Parámetro", "Valor recomendado", "Objetivo práctico"],
          rows: [
            ["Brake Force Factor (Load Cell)", "0.00 (lineal)", "Memoria muscular por presión real, no por recorrido"],
            ["Brake Force Factor (Potenciómetro)", "1.60 – 2.00", "Mayor precisión en la zona media/alta sin bloquear"],
            ["Pico de frenada en GT3", "75% – 85% máx.", "Evitar entrada agresiva del ABS y sobrecalentamiento"],
            ["Ajuste de asiento (Ctrl+F12)", "Solo X/Z tras fijar FOV", "Ver tablero y vértice sin alterar la sensación de velocidad"],
          ],
        },
      },
    ],
  },
  {
    slug: "licencias-sr-ir-temporadas",
    number: "03",
    category: "Primeros Pasos",
    title: "Licencias, Safety Rating (SR), iRating (iR) y Temporadas",
    shortTitle: "Licencias, SR, iR y Temporadas",
    level: "Principiante",
    readMinutes: 6,
    description: "Qué diferencia Test Drive, Practice, Qualifying y Race, cómo funcionan SR e iR, por qué salir desde parrilla en Rookie y cómo cobrar créditos 8/12.",
    tldr: [
      "SR mide tu limpieza (curvas sin incidentes) y te sube de licencia; iR mide tu rendimiento en carrera y te empareja en tu split.",
      "En Rookie sal siempre desde parrilla y analiza tus repeticiones: salir desde boxes te impide aprender a leer el tráfico.",
      "Completa al menos 8 de las 12 semanas de una serie oficial (Clase D+) para ganar créditos de participación cada temporada.",
    ],
    sections: [
      {
        id: "tipos-de-sesion",
        title: "Test Drive, Practice, Qualifying y Race",
        paragraphs: [
          "Test Drive es tu laboratorio privado offline: aquí no cuentan incidentes ni SR, ideal para aprender el circuito y usar Active Reset. Practice es práctica compartida en línea con otros pilotos (cuidado: los incidentes en la práctica de 3 minutos previa a carrera sí cuentan al 35 % para SR).",
          "Qualifying te da 2 vueltas cronometradas en solitario (8 minutos) para definir tu posición de parrilla (los incidentes cuentan al 35 % en Solo Qualy). Race es la carrera oficial: aquí se calculan al 100 % tanto tu Safety Rating (SR) como tu iRating (iR).",
        ],
      },
      {
        id: "escala-licencias-y-sr",
        title: "Progresión de Licencias (Rookie → A) e Incidentes",
        paragraphs: [
          "iRacing separa tus licencias en 5 disciplinas (Sports Car, Formula, Oval, Dirt Oval y Dirt Road). Cada incidente suma puntos: 1x (salida de pista), 2x (pérdida de control o toque leve) y 4x (colisión fuerte). Si alcanzas el límite de incidentes de la sesión (habitualmente 17x en sprint), recibes drive-through o descalificación.",
        ],
        diagram: "licenses",
        callouts: [
          {
            kind: "rule",
            title: "Regla de oro MMT en Rookie",
            body: "No 'farmees' SR saliendo desde boxes para subir rápido a Clase C/B sin saber rodar en paralelo. Sal desde parrilla, deja espacio en la vuelta 1 y revisa la repetición de cada toque preguntándote: ¿qué pude haber visto 2 segundos antes para evitarlo?",
          },
          {
            kind: "info",
            title: "Créditos de participación (8/12 semanas)",
            body: "Si completas al menos el 50 % de las vueltas del líder en 1 carrera por semana durante 8 de las 12 semanas de una serie Clase D/C ($4) o Clase B/A ($7), iRacing te abona hasta $10 por temporada en créditos.",
          },
        ],
      },
    ],
  },
  {
    slug: "aprender-circuitos-compras",
    number: "04",
    category: "Pista & Rendimiento",
    title: "Cómo Aprender Circuitos y Comprar Contenido con Cabeza",
    shortTitle: "Circuitos y Compras Inteligentes",
    level: "Principiante",
    readMinutes: 6,
    description: "Método paso a paso para memorizar cualquier circuito nuevo en 30 minutos y estrategia de compra con descuentos por volumen (10 %, 15 % y 20 %).",
    tldr: [
      "Aprende siempre por referencias fijas (carteles de metros, pianos, cambios de asfalto), nunca por marcas de goma que cambian.",
      "Prioriza consistencia (5 vueltas seguidas en el mismo segundo) antes de buscar la vuelta rápida límite.",
      "Agrupa tus compras en packs de 3 (+10 %) o 6 piezas (+15 %) y elige circuitos multi-serie en /calendar/.",
    ],
    sections: [
      {
        id: "metodo-aprender-circuito",
        title: "Método en 4 fases para aprender cualquier circuito nuevo",
        paragraphs: [
          "Intentar ir al 100 % en la primera vuelta solo te hará trompear y memorizar malas referencias. Sigue siempre una progresión ordenada en Test Drive antes de entrar a una carrera oficial.",
        ],
        steps: [
          "Fase 1 (5 vueltas al 70 %): reconoce hacia dónde va cada curva, qué marcha encaja y dónde está la entrada a boxes (muy importante para evitar penalizaciones).",
          "Fase 2 (Referencias visuales): elige un cartel de metros (150m/100m), inicio de piano o árbol fijo para cada frenada. Nunca uses sombras ni manchas de goma.",
          "Fase 3 (Active Reset en 2 curvas clave): repite las 2 curvas que preceden a las rectas más largas; ahí es donde se gana el 70 % del tiempo por vuelta.",
          "Fase 4 (Stint de consistencia): da 10 vueltas seguidas sin 1x con carga de combustible de carrera. Si tus vueltas varían menos de 0.6 s, estás listo para correr.",
        ],
      },
      {
        id: "estrategia-de-compras",
        title: "Estrategia de compra inteligente y descuentos por volumen",
        paragraphs: [
          "Nunca compres un circuito suelto si puedes esperar a juntar 3 o 6 artículos en el carrito. Además, ciertos circuitos como Spa-Francorchamps, Monza, Watkins Glen, Road America, Daytona, Sebring o Interlagos se repiten en casi todas las temporadas y eventos especiales.",
        ],
        table: {
          headers: ["Nivel de descuento", "Requisito en iRacing", "Ahorro aplicado"],
          rows: [
            ["Pack de 3 a 5 piezas", "3–5 coches/circuitos en la misma compra", "10 % de descuento inmediato"],
            ["Pack de 6 o más piezas", "6+ coches/circuitos en la misma compra", "15 % de descuento inmediato"],
            ["Club 40", "Tener 40+ piezas de pago en tu cuenta", "20 % permanente incluso comprando de 1 en 1"],
          ],
        },
        callouts: [
          {
            kind: "tip",
            title: "Planifica en /calendar/",
            body: "El Planificador Inteligente de /calendar/ calcula automáticamente tus descuentos por volumen, IVA de tu país, créditos y qué circuitos desbloquean más semanas en 2027 Season 1.",
          },
        ],
      },
    ],
  },
  {
    slug: "conduccion-gestion-estrategia",
    number: "05",
    category: "Pista & Rendimiento",
    title: "Conducción, Gestión de Carrera y Estrategia",
    shortTitle: "Conducción y Estrategia",
    level: "Intermedio",
    readMinutes: 7,
    description: "Progresión desde coches escuela hasta GT3/GTP, ahorro de combustible con lift and coast, cuidado de neumáticos y estrategia de paradas (undercut/overcut).",
    tldr: [
      "Domina primero coches escuela (MX-5, GR86, FF1600, F4) donde el reparto de pesos y la frenada regresiva se sienten al instante.",
      "Un lift and coast suave de 50–80 metros ahorra combustible sin apenas perder tiempo y enfría los neumáticos delanteros.",
      "Usa undercut para salir a aire limpio con gomas frescas y overcut cuando el tráfico en pista penaliza a quien para antes.",
    ],
    sections: [
      {
        id: "progresion-coches-escuela",
        title: "Progresión recomendada: de coches escuela a GT3 / GTP",
        paragraphs: [
          "Saltar directamente a un GT3 o un GTP sin pasar por coches con menor carga aerodinámica suele ocultar errores de frenada (porque el ABS y el TC te 'salvan'). Rodar una temporada en Mazda MX-5, Toyota GR86 o Formula 1600/F4 te enseña trail braking (frenada regresiva hacia el vértice) y control de transferencia de pesos, habilidades que luego te harán mucho más rápido en GT4, GT3 y prototipos.",
        ],
      },
      {
        id: "fuel-saving-y-neumaticos",
        title: "Lift and Coast, temperatura de gomas y Undercut / Overcut",
        paragraphs: [
          "En carreras largas o resistencia, ahorrar 0.15–0.25 L por vuelta mediante lift and coast (soltar gas 50–80 metros antes del punto habitual de frenada y dejar rodar el coche antes de pisar el freno) puede ahorrarte una parada completa en boxes o darte margen para un splash & dash mucho más corto.",
          "Respecto a los neumáticos, sobreconducir (girar demasiado el volante haciendo chillar el eje delantero) dispara la temperatura superficial y destruye el ritmo a mitad de stint. En boxes, el undercut (parar 1–2 vueltas antes que tu rival) funciona cuando sales a pista libre con gomas nuevas; el overcut (estirar el stint) funciona cuando tu ritmo con poco combustible es más rápido que el tráfico que encontrará tu rival al salir.",
        ],
        callouts: [
          {
            kind: "info",
            title: "Calculadoras MMT sin consumo D1",
            body: "Usa /telemetry/ para cálculos rápidos de combustible y /endurance/ para planificar stints completos de 6h, 12h o 24h con tu equipo.",
          },
        ],
      },
      {
        id: "combustible-stints-consistencia",
        title: "Cálculo de combustible, ventanas de stint y consistencia de ritmo",
        paragraphs: [
          "La regla de seguridad en Muntrume Motorsport es no salir nunca a carrera con el combustible justo de calculadora: calcula Vueltas estimadas = ceil(Duración / Tiempo de vuelta del líder) y añade siempre +1.0 a +1.5 vueltas de margen para cubrir vueltas de formación, tráfico o cambios de ritmo.",
          "En ritmo de carrera, rodar 0.3 s por debajo de tu vuelta de qualy pero con una variación menor a ±0.35 s entre vueltas siempre bate a hacer una vuelta récord seguida de un susto o un off-track (1x). Revisa tus stints en /endurance/ para cuadrar ventanas de parada antes de entrar a pista.",
        ],
        table: {
          headers: ["Tipo de sesión", "Margen de combustible", "Consistencia objetivo"],
          rows: [
            ["Sprint (20–45 min)", "Consumo real × vueltas + 1.0 vuelta", "Variación < ±0.40 s/vuelta sin 1x"],
            ["Resistencia (6h–24h)", "Depósito útil (máx − 1.5 L) + margen", "Stint completo sin sobrecalentar gomas"],
            ["Lluvia / Pista cambiante", "+1.5 vueltas extra por ritmo variable", "Priorizar tracción y 0 incidentes"],
          ],
        },
      },
    ],
  },
  {
    slug: "setups-sto-mmt-sync",
    number: "06",
    category: "Pista & Rendimiento",
    title: "Setups .sto, Fixed vs. Open y MMT Sync",
    shortTitle: "Setups .sto y MMT Sync",
    level: "Intermedio",
    readMinutes: 6,
    description: "Diferencia entre series Fixed y Open, organización de archivos .sto del equipo en Documents\\iRacing\\setups\\<coche> sin sobrescribir originales y comprobación en pista con MMT Sync.",
    tldr: [
      "Las series Fixed bloquean el setup (solo ajustas brake bias y pequeños parámetros); en Open puedes cargar setups .sto propios o del equipo.",
      "Los archivos .sto van en Documents\\iRacing\\setups\\<carpeta-del-coche> y nunca deben sobrescribirse a ciegas ni editarse fuera del simulador.",
      "MMT Sync instala setups de forma no destructiva y ofrece overlays 60 Hz en modo Borderless sin restar FPS.",
    ],
    sections: [
      {
        id: "fixed-open-sto",
        title: "Series Fixed vs. Open, setups .sto del equipo y comprobación en pista",
        paragraphs: [
          "En series Fixed todos los pilotos llevan el mismo reglaje oficial de iRacing: son perfectas para centrarte en el pilotaje y la consistencia. En series Open (GT Sprint, IMSA, Endurance) el reglaje influye en la velocidad punta, estabilidad en frenada, desgaste de goma y consumo.",
          "Al cargar un setup .sto del catálogo del equipo (/setups/ y /garage/) o un reglaje propio, trátalo siempre como una base de partida verificable: da 5 vueltas en condiciones reales de pista y comprueba 4 puntos clave —estabilidad en frenada fuerte, rotación en curva lenta, temperatura de neumáticos tras 10 minutos y litros de combustible necesarios para el stint completo.",
        ],
        steps: [
          "Ruta manual en Windows: copia el .sto dentro de Documents\\iRacing\\setups\\<carpeta-del-coche> (por ejemplo ferrari296gt3 o lamborghinitemerariogt3).",
          "Ruta automática con MMT Sync: pulsa 'Sincronizar' y la app colocará las variantes (Q, R, SAFE, END, W) respetando tus archivos originales.",
          "Dentro del garaje de iRacing: carga el setup, verifica que pasa 'Tech' en verde y confirma que la gasolina cubre toda la carrera +1 vuelta de margen.",
        ],
        callouts: [
          {
            kind: "warn",
            title: "Error típico",
            body: "Cargar un setup de vuelta rápida (Qualy) para una carrera de 45 minutos: suele llevar poca gasolina y un tren trasero demasiado nervioso cuando caen las gomas.",
          },
          {
            kind: "tip",
            title: "Overlays ligeros 60 Hz con MMT Sync",
            body: "Activa solo los módulos que necesitas (Relative, Standings, Fuel, Inputs) en modo Borderless. Puedes previsualizar y ajustar tu perfil desde /overlay/ antes de entrar a pista.",
          },
        ],
      },
      {
        id: "organizacion-carpetas-sto",
        title: "Organización de carpetas y archivos .sto sin pisar originales",
        paragraphs: [
          "Mantener tus setups ordenados por subcarpeta evita errores en parrilla y garantiza que nunca sobrescribas un archivo base válido. iRacing lee automáticamente cualquier subcarpeta dentro de Documents\\iRacing\\setups\\<coche>\\.",
          "En Muntrume Motorsport separamos las bases originales de las variantes del equipo (`MMT by Muntrume\\`) y de la sincronización compartida (`Garage 61 - Muntrume Motorsport\\`), usando sufijos claros para identificar cada archivo en un segundo: `_Q` (qualy), `_R` (carrera), `_END` (resistencia), `_SAFE` (más estable) y `_W` (lluvia).",
        ],
        table: {
          headers: ["Carpeta / Sufijo", "Uso recomendado", "Regla de seguridad"],
          rows: [
            ["MMT by Muntrume\\27S1\\", "Setups de temporada del equipo", "Nunca sobrescribir bases originales"],
            ["Garage 61 - Muntrume Motorsport\\", "Espejo compartido con el equipo", "Sincronización no destructiva vía MMT Sync"],
            ["_Q / _R / _END", "Qualy, Carrera Sprint y Resistencia", "Comprobar siempre fuel antes de parrilla"],
            ["_SAFE / _W", "Variante estable y configuración lluvia", "Ideal para pista fría, tráfico o mojado"],
          ],
        },
      },
    ],
  },
  {
    slug: "alta-mmt-discord-equipos",
    number: "07",
    category: "Equipo & Endurance",
    title: "Alta en Muntrume Motorsport (MMT), Discord y Formación de Equipo",
    shortTitle: "Alta MMT, Discord y Teams",
    level: "Equipo",
    readMinutes: 7,
    description: "Alta de piloto con /alta y enlace seguro, guía de los 15 canales del Discord y configuración de Teams en iRacing (Admin, Team members only y registro).",
    tldr: [
      "Pide tu alta en /join/ (hilo web sin correo) o en Discord con /alta para recibir tus roles y acceso a canales de estrategia.",
      "En iRacing Teams solo el rol Administrador puede inscribir el coche; activa siempre la casilla 'Team members only'.",
      "No hace falta estar todos conectados al inscribir ni durante las 24h: cada piloto entra en su turno con 'Register as a Driver'.",
    ],
    sections: [
      {
        id: "alta-y-canales-discord",
        title: "Alta en MMT y guía rápida de los 15 canales de Discord",
        paragraphs: [
          "Para entrar al equipo entra en /join/ (puedes iniciar una conversación web sin correo obligatorio) o accede directamente al servidor de Discord y ejecuta /alta indicando piloto, dorsal, licencia/iRating y categoría. Si recibes un enlace ?invite=<token>, caduca a las 24 h y valida tu invitación automáticamente en /discord/.",
          "El servidor está organizado en 4 bloques: Team Information (-welcome, rules, roles, announcements-and-news), Community (general-chat, streams-and-videos, -designs-and-liveries, free-games), Planning and Strategy (race-strategies, car-setup, races, laps) y Voice Channels (General Voice, Training Room, Afk). Tienes una ficha detallada de cada canal en /discord/.",
        ],
      },
      {
        id: "teams-en-iracing",
        title: "Gestión de Teams en iRacing: Admin, Team Roster y flexibilidad horaria",
        paragraphs: [
          "Dentro de la app de iRacing ve a Teams → Find a Team, busca 'Muntrume Motorsport' (o 'Muntrume Motorsport B') y solicita acceso. El propietario del equipo puede otorgar el rol de Administrador a los pilotos responsables de inscribir coches en carreras oficiales.",
          "Al inscribir el equipo en un evento de resistencia (la ventana abre 30 min antes en series semanales y hasta 1 hora antes en Special Events), marca SIEMPRE la casilla 'Team members only' para que ningún piloto externo pueda subirse a vuestro coche. Además, iRacing ofrece total flexibilidad: no hace falta que todos los compañeros estén conectados en el momento de la inscripción ni mirando las 24 horas; cada piloto entra cuando le toque su relevo desde Teams → Sessions → Register as a Driver.",
        ],
        diagram: "team-flow",
        callouts: [
          {
            kind: "rule",
            title: "Regla de oro MMT antes de inscribir",
            body: "Comprueba siempre 3 cosas antes de pulsar Register: 1) Coche correcto seleccionado, 2) Casilla 'Team members only' marcada, 3) Pilotos declarados en el Team Roster con el contenido (coche y circuito) descargado y actualizado.",
          },
        ],
      },
    ],
  },
  {
    slug: "endurance-driver-swap",
    number: "08",
    category: "Equipo & Endurance",
    title: "Ejecutar una Carrera de Resistencia (Endurance) y Driver Swap",
    shortTitle: "Endurance y Driver Swap",
    level: "Equipo",
    readMinutes: 8,
    description: "Planificación de turnos en el Endurance Planner, protocolo exacto de relevo en boxes (Escape / Remove Driver → Drive) y regla de cuota mínima Fair Share.",
    tldr: [
      "Planifica stints, combustible y cambios de piloto en /endurance/ (hoja editable tipo Excel + IA + exportación CSV).",
      "Driver Swap limpio: frena completo en el cajón → Escape (o botón amarillo Remove Driver si cae internet) → el relevo pulsa botón verde Drive.",
      "Todos los pilotos que conduzcan deben completar su cuota mínima Fair Share para no sufrir descalificación (DQ) al terminar.",
    ],
    sections: [
      {
        id: "planificacion-endurance-planner",
        title: "Planificación de stints y turnos con el Endurance Planner",
        paragraphs: [
          "Una carrera de 6h, 12h o 24h se gana antes de la salida con una hoja de stints clara. Abre el Endurance Planner en /endurance/, selecciona el preset de tu carrera (24h Daytona, 24h Le Mans, 12h Sebring o 6h Watkins Glen), añade los pilotos del equipo y pulsa 'Generar plan con IA' para obtener una rotación equilibrada que luego puedes retocar celda a celda como en Excel y exportar a CSV.",
        ],
      },
      {
        id: "protocolo-driver-swap",
        title: "Protocolo exacto de relevo en boxes (Driver Swap)",
        paragraphs: [
          "El cambio de piloto es el momento más delicado de una carrera de resistencia. Comunica siempre por voz en Training Room 2 vueltas antes de entrar a boxes, confirma si se cambian neumáticos (en la Black Box F5) y ejecuta el relevo siguiendo esta secuencia exacta:",
        ],
        diagram: "driver-swap",
        steps: [
          "1. Piloto saliente: entra a pit lane con Pit Speed Limiter activado y detén el coche completamente dentro del cajón del mecánico (velocidad = 0 km/h).",
          "2. Bajarse del coche: con el coche detenido y repostando, mantén pulsado 'Escape' para salir al menú de sesión. Si el piloto sufrió un corte de luz/internet, un compañero puede pulsar el botón amarillo 'Remove Driver'.",
          "3. Subirse al coche: en cuanto el asiento queda libre, al piloto entrante se le iluminará el botón verde 'Drive'. Pulsa 'Drive' (el cambio de piloto dura ~30 segundos en paralelo al repostaje).",
          "4. Salida limpia: comprueba que volante y pedales responden, espera a que baje el gato del coche y sal de boxes con el limitador puesto hasta pasar la línea de salida del pit lane.",
        ],
        callouts: [
          {
            kind: "rule",
            title: "Regla Fair Share (Cuota mínima de vueltas)",
            body: "Para evitar descalificación (DQ) al final de la carrera, cada piloto que conduzca debe completar al menos su Fair Share: aproximadamente 1 / (4 × número de pilotos del equipo) de las vueltas totales completadas por el ganador de vuestra clase (redondeado hacia abajo). Ejemplo: en un equipo de 4 pilotos, cada uno debe completar mínimo 1/16 (~6.25 %) de las vueltas del líder de clase.",
          },
          {
            kind: "warn",
            title: "Error típico en Driver Swap",
            body: "Pulsar Escape mientras el coche aún se mueve a 5 km/h en el pit lane: iRacing lo interpreta como abandono en pista y aplica una penalización de remolque (Tow) de varios minutos.",
          },
        ],
        faq: [
          {
            q: "¿Qué pasa si un piloto pierde la conexión a internet en medio de su stint?",
            a: "El coche se detendrá y desaparecerá a boxes (Tow). Un compañero conectado a la sesión puede pulsar el botón amarillo 'Remove Driver' para liberar el asiento y subirse con 'Drive' en cuanto termine el remolque y las reparaciones.",
          },
          {
            q: "¿Hace falta cambiar neumáticos en todos los stints de una 24h?",
            a: "No siempre. En horas nocturnas con asfalto frío suele compensar hacer 'doble stint' de neumáticos (desmarcar los 4 neumáticos en Black Box F5 y cargar solo combustible), ahorrando ~15–20 segundos en boxes.",
          },
          {
            q: "¿Cómo confirmamos que todos cumplimos Fair Share antes de las últimas horas?",
            a: "Revisa la pestaña Entries / Results dentro de la sesión de iRacing para ver las vueltas exactas de cada miembro del equipo y deja siempre un margen de al menos +3 vueltas por encima del mínimo.",
          },
        ],
      },
    ],
  },
];

export const DOC_CATEGORIES: Array<DocModule["category"]> = [
  "Primeros Pasos",
  "Pista & Rendimiento",
  "Equipo & Endurance",
];
