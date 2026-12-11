import type { CreatorCredit, DocModule, DocPdfAsset, WebSource } from "./mmt-docs-modules";

export type EnCategory = "Getting Started" | "Trackcraft & Performance" | "Team & Endurance";

export interface EnDocModule extends Omit<DocModule, "category" | "level"> {
  category: EnCategory;
  level: "Beginner" | "Intermediate" | "Team";
}

export const DOC_CATEGORIES_EN: EnCategory[] = [
  "Getting Started",
  "Trackcraft & Performance",
  "Team & Endurance",
];

export const DOC_PDFS_EN: DocPdfAsset[] = [
  {
    title: "Complete MMT Driver Mega-Guide (EN)",
    desc: "Printable 8-module handbook (0 → Endurance) ready for offline reference.",
    href: "/docs/pdfs/mmt-driver-megaguide-en.pdf",
    badge: "PDF · EN",
  },
  {
    title: "Endurance & Driver Swap Checklist",
    desc: "Quick pit-wall checklist covering Team entry, fuel margin, swaps & Fair Share.",
    href: "/docs/pdfs/mmt-endurance-checklist.pdf",
    badge: "PDF · Pit Wall",
  },
];

export const WEB_SOURCES_EN: WebSource[] = [
  {
    name: "iRacing Official Sporting Code",
    domain: "iracing.com",
    url: "https://www.iracing.com/iracing-official-sporting-code/",
    scope: "Official rules on licensing, Safety Rating (SR), incident points (1x/2x/4x), blue flags, and protests.",
  },
  {
    name: "iRacing Support & Knowledge Base",
    domain: "support.iracing.com",
    url: "https://support.iracing.com/",
    scope: "Steam-to-web account conversion, renewals, Active Reset, iRacing Teams setup, and Fair Share rules.",
  },
  {
    name: "iRacing Official Series & Season Schedule",
    domain: "iracing.com/seasons",
    url: "https://www.iracing.com/seasons/",
    scope: "12-week seasonal structure, 8/12 Participation Credits, and Special Events calendar.",
  },
  {
    name: "Garage 61 Documentation & Telemetry",
    domain: "garage61.net",
    url: "https://garage61.net/",
    scope: "Technical reference for telemetry comparison, braking traces, and real fuel consumption.",
  },
  {
    name: "iRacing Buyers Guide (Community)",
    domain: "irbg.net",
    url: "https://irbg.net/",
    scope: "Community reference for multi-series track rotation and smart content planning.",
  },
  {
    name: "Muntrume Motorsport · API & Static Catalogs",
    domain: "muntru.me / api.muntru.me",
    url: "https://muntru.me/api/",
    scope: "Internal technical docs, 2027 S1 calendar, Endurance Planner (/endurance/), and .sto catalog.",
  },
];

export const ENGLISH_CREATORS: CreatorCredit[] = [
  {
    name: "iRacing Official Driving School (YouTube)",
    focus: "Official iRacing fundamentals, Sporting Code, licensing and racecraft",
    url: "https://www.youtube.com/results?search_query=iRacing+Official+Driving+School",
    note: "Official instructional video series covering foundational car control and sim rules.",
  },
  {
    name: "Dave Cam (YouTube)",
    focus: "Track guides, braking markers, weekly official series and clean racecraft",
    url: "https://www.youtube.com/results?search_query=Dave+Cam+iRacing",
    note: "Clear, beginner-friendly track walkthroughs and commentary across Road & GT series.",
  },
  {
    name: "Suellio Almeida (YouTube)",
    focus: "Advanced driving technique, trail braking, weight transfer and rotation",
    url: "https://www.youtube.com/results?search_query=Suellio+Almeida+iRacing",
    note: "In-depth coaching on car balance, braking modulation and finding lap time.",
  },
  {
    name: "Moradness / Daniel Morad (YouTube)",
    focus: "Real-world GT3 driver insights, endurance racecraft and tire management",
    url: "https://www.youtube.com/results?search_query=Daniel+Morad+iRacing",
    note: "Pro GT3 racing perspective applied directly to iRacing officials and 24h events.",
  },
  {
    name: "Dan Suzuki (YouTube)",
    focus: "Sim hardware, FOV setup, iRacing UI optimization and competitive racing",
    url: "https://www.youtube.com/results?search_query=Dan+Suzuki+iRacing",
    note: "Practical guides on hardware tuning, performance settings and endurance racing.",
  },
  {
    name: "Driver61 · Scott Mansell (YouTube)",
    focus: "Braking technique, cornering physics, vision and racecraft fundamentals",
    url: "https://www.youtube.com/results?search_query=Driver61+iRacing",
    note: "Structured coaching lessons connecting real-world driving physics directly to simracing.",
  },
  {
    name: "Sampsoid (YouTube)",
    focus: "iRacing beginner guides, graphics tuning, FOV and telemetry walkthroughs",
    url: "https://www.youtube.com/results?search_query=Sampsoid+iRacing",
    note: "Clear step-by-step tutorials for iRacing configuration and track learning.",
  },
];

export const DOC_MODULES_EN: EnDocModule[] = [
  {
    slug: "cuenta-suscripcion-contenido",
    number: "01",
    category: "Getting Started",
    title: "iRacing Account, Subscription Savings & Base Content",
    shortTitle: "Account, Savings & Base",
    level: "Beginner",
    readMinutes: 6,
    description: "Web vs. Steam sign-up, unlinking Steam via iRacing support for Black Friday renewal savings (25% off), and Base vs. Official vs. Legacy content.",
    tldr: [
      "Sign up directly on iRacing.com (or ask iRacing Support to convert your Steam account) so you can stack 25% off Black Friday renewals.",
      "Disable auto-renewal immediately after joining so you always control when and at what price you renew.",
      "Never buy [Legacy] cars or tracks for ranked official series — Legacy items are retired content.",
    ],
    sections: [
      {
        id: "signup-and-steam",
        title: "Web vs. Steam Sign-Up & Smart Renewals",
        paragraphs: [
          "If you are brand new, signing up directly on iRacing.com with a 1- or 2-year introductory promo is the cleanest path long-term. If you originally joined through Steam for a regional discount, you can race normally and later email iRacing Support requesting a one-time conversion to a direct iRacing web account.",
          "Converting off Steam lets you use official Black Friday renewal discounts (-25% every November) seamlessly and apply your seasonal Participation Credits directly toward renewals or content purchases.",
        ],
        steps: [
          "Right after creating your account, open Account → Billing and turn off Auto-Renew.",
          "If you started on Steam and want direct billing, contact iRacing Support asking to convert your Steam account to a direct iRacing.com account.",
          "Renew in November during Black Friday: any 1- or 2-year renewal stacks onto the end of your remaining time with zero lost days.",
        ],
        callouts: [
          {
            kind: "tip",
            title: "MMT Savings Tip",
            body: "Completing 8 of 12 weeks in two Class D+ series each season earns up to $40/year in Participation Credits that offset renewals or new tracks.",
          },
          {
            kind: "warn",
            title: "Common Mistake",
            body: "Leaving monthly auto-renewal enabled — paying month-to-month costs nearly twice as much over a year compared to Black Friday annual renewals.",
          },
        ],
      },
      {
        id: "base-official-legacy",
        title: "Included Base Content vs. Paid Official vs. Legacy",
        paragraphs: [
          "You do not need to buy extra cars or tracks on day one. Your base subscription already includes great trainer cars and classic tracks used across Rookie and early Class D series.",
        ],
        table: {
          headers: ["Content Tier", "Price", "Examples", "Eligible for Official Series?"],
          rows: [
            [
              "Included Base Content",
              "$0 (Included)",
              "Mazda MX-5, Toyota GR86, BMW M2, Formula 1600, Formula Vee · Okayama, Summit Point, Lime Rock, Oulton Park, Tsukuba, Navarra, Rudskogen",
              "Yes — core of Rookie and multiple Class D/C weeks",
            ],
            [
              "Paid Official Content",
              "$11.95 car / $14.95 track",
              "GT3 (Ferrari 296, Porsche 992, Mustang, Temerario), GTP, Spa, Monza, Daytona, Watkins Glen, Sebring",
              "Yes — required as you move into GT4, GT3, Formula C/B or IMSA",
            ],
            [
              "[Legacy] Content",
              "$2.95 – $4.95",
              "Older retired car models and legacy track scans tagged [Legacy]",
              "No — hosted/private sessions and Test Drive only",
            ],
          ],
        },
        callouts: [
          {
            kind: "rule",
            title: "MMT Golden Rule",
            body: "Always check the /calendar/ season planner before buying any track or car to verify it is active in 2027 Season 1 and not tagged [Legacy].",
          },
        ],
      },
    ],
  },
  {
    slug: "hardware-calibracion-fov-hud",
    number: "02",
    category: "Getting Started",
    title: "Hardware Calibration, FOV & In-Sim HUD",
    shortTitle: "Hardware, FOV & HUD",
    level: "Beginner",
    readMinutes: 7,
    description: "Wheel and pedal calibration, setting clutch bite point without dual paddles, Active Reset in Test Drive, true FOV math and Black Box setup.",
    tldr: [
      "Match wheel rotation (900°/1080°), set Force Factor to 0.0 for load-cell brakes, and click Auto FFB after 3 clean laps to avoid clipping.",
      "Bind Active Reset in Test Drive to repeat tricky corners or qualifying laps on warm tires instantly.",
      "Calculate your true FOV from screen width and eye distance — braking accuracy improves immediately.",
    ],
    sections: [
      {
        id: "calibration-and-clutch",
        title: "Wheel, Pedals, Clutch Bite Point & Essential Keybinds",
        paragraphs: [
          "Open Options → Drive and run the wheel and pedal calibration wizard. Make sure your wheelbase driver rotation (typically 900° or 1080°) matches iRacing; the sim automatically applies each car's real steering lock.",
          "For standing starts (MX-5, F4, Porsche Cup) without dual-clutch paddles, calibrate your clutch travel or map a secondary clutch button to consistently hit the bite point without wheelspin or bogging down.",
        ],
        steps: [
          "Load-cell brake pedals: set 'Force Factor' to 0.0 so brake pressure scales linearly with your foot force.",
          "Zero-clipping FFB: run 3 clean laps, open Black Box F9 (Graphics Adjustments) and click 'Auto' next to FFB Strength.",
          "Map these 6 must-have wheel buttons: Reset / Tow, Pit Speed Limiter, Push-to-Talk, Black Box (Next/Prev/Adjust), Brake Bias ±, and Visor Tear-Off.",
        ],
        callouts: [
          {
            kind: "tip",
            title: "Pro Tip: Active Reset in Test Drive",
            body: "Bind 'Active Reset Save Start Point' and 'Active Reset Run'. In Test Drive, save a point right before a hard corner or before crossing start/finish on warm tires — pressing Run teleports you back with identical tire temps.",
          },
        ],
      },
      {
        id: "fov-mirrors-blackbox",
        title: "Accurate FOV Calculation, Virtual Mirror & Black Boxes",
        paragraphs: [
          "Measure your visible monitor width and exact eye-to-screen distance with a tape measure, then enter both under Options → Graphics → Monitors. A mathematically accurate FOV makes braking markers and apex distances feel natural instead of artificially stretched.",
          "Enable the Virtual Mirror (~110°–120°) for clean awareness in traffic and press Alt+K inside the car to position your Black Boxes (F1 lap timing, F3 relative, F4 fuel, F5 tires).",
        ],
        callouts: [
          {
            kind: "warn",
            title: "Common Mistake",
            body: "Cranking FOV up to 85°–95° on a single 27-inch monitor to 'see more' — it destroys depth perception and causes inconsistent braking.",
          },
        ],
      },
      {
        id: "fov-braking-finetune",
        title: "Fine-Tuning FOV, Seating Position & Braking (Trail Braking & Load Cell)",
        paragraphs: [
          "Once your mathematical FOV is locked in, adjust only the cockpit camera position (Ctrl+F12 in replay → Save Car) so you can see the apex and shift lights cleanly without distorting speed perception.",
          "Under braking, the biggest gain in both pace and safety comes from trail braking: reach peak pressure (75%–85% in GT3 without triggering heavy ABS) in a straight line, then bleed off pressure smoothly as you turn toward the apex. On Load Cell pedals, set Brake Force Factor to 0.00 in iRacing for a 100% linear curve.",
        ],
        table: {
          headers: ["Setting", "Recommended Value", "Practical Goal"],
          rows: [
            ["Brake Force Factor (Load Cell)", "0.00 (linear)", "Build muscle memory by real pedal pressure"],
            ["Brake Force Factor (Potentiometer)", "1.60 – 2.00", "Better modulation near the locking threshold"],
            ["GT3 Peak Brake Pressure", "75% – 85% max", "Avoid aggressive ABS intervention and tire overheating"],
            ["Cockpit Camera (Ctrl+F12)", "X/Z seat offset only", "Clear dash & apex view without breaking FOV"],
          ],
        },
      },
    ],
  },
  {
    slug: "licencias-sr-ir-temporadas",
    number: "03",
    category: "Getting Started",
    title: "Licenses, Safety Rating (SR), iRating (iR) & Seasons",
    shortTitle: "Licenses, SR, iR & Seasons",
    level: "Beginner",
    readMinutes: 6,
    description: "Test Drive vs. Practice vs. Qualifying vs. Race, license ladder (R → A), incident points (1x/2x/4x), racing from the grid in Rookie, and 8/12 participation credits.",
    tldr: [
      "SR measures incident-free corners and drives license promotions; iRating matches you into equal-pace splits.",
      "Always start Rookie races from the grid and review incident replays — starting from pit lane hides traffic skills you need later.",
      "Complete 8 of 12 weeks in a Class D+ official series to earn Participation Credits every season.",
    ],
    sections: [
      {
        id: "session-types",
        title: "Test Drive, Practice, Qualifying & Race",
        paragraphs: [
          "Test Drive is offline solo practice with zero SR impact — ideal for learning tracks and using Active Reset. Practice is shared online practice (note: the 3-minute pre-race warm-up counts at 35% toward SR).",
          "Qualifying gives 2 timed solo laps (8 minutes) to set the grid (35% SR multiplier). Race is the official event where both Safety Rating (SR) and iRating (iR) count at 100%.",
        ],
      },
      {
        id: "license-ladder",
        title: "License Progression (Rookie → Class A) & Incident Points",
        paragraphs: [
          "iRacing tracks 5 separate disciplines (Sports Car, Formula, Oval, Dirt Oval, Dirt Road). Incident points are 1x (off-track), 2x (loss of control / light contact), and 4x (heavy collision). Reaching the session incident limit (typically 17x in sprints) triggers a drive-through or disqualification.",
        ],
        diagram: "licenses",
        callouts: [
          {
            kind: "rule",
            title: "MMT Golden Rule in Rookie",
            body: "Never farm SR from pit lane just to rush into Class C/B without racecraft. Start from the grid, leave extra room on Lap 1, and review every incident replay asking: what cue could I have spotted 2 seconds earlier?",
          },
          {
            kind: "info",
            title: "Participation Credits (8/12 Weeks)",
            body: "Finish at least 50% of the leader's laps in 1 race per week across 8 of 12 weeks in Class D/C ($4) or Class B/A ($7) series to earn up to $10 per season.",
          },
        ],
      },
    ],
  },
  {
    slug: "aprender-circuitos-compras",
    number: "04",
    category: "Trackcraft & Performance",
    title: "Learning Tracks Fast & Smart Content Purchasing",
    shortTitle: "Track Learning & Buying",
    level: "Beginner",
    readMinutes: 6,
    description: "4-stage method to master any new track quickly and smart content buying using 10% / 15% / 20% volume discounts and multi-series tracks.",
    tldr: [
      "Use fixed visual references (distance boards, curb starts, trackside poles) — never shadows or rubber marks.",
      "Build 10-lap consistency within 0.6s before chasing ultimate qualifying pace.",
      "Bundle purchases in packs of 3 (+10%) or 6 (+15%) and prioritize high-reuse tracks via /calendar/.",
    ],
    sections: [
      {
        id: "track-learning-method",
        title: "4-Stage Method to Learn Any New Track",
        paragraphs: [
          "Pushing at 100% on Lap 1 builds bad habits and spins. Follow a repeatable 4-stage routine in Test Drive before joining an official race.",
        ],
        steps: [
          "Stage 1 (5 laps at 70%): learn corner directions, gear selection, and pit-lane entry/speed-limit line.",
          "Stage 2 (Fixed visual markers): pick a brake board (150m/100m), curb edge, or marshal post for every braking zone.",
          "Stage 3 (Active Reset on 2 key corners): drill the 2 corners leading onto the longest straights — that is where ~70% of lap time lives.",
          "Stage 4 (Consistency stint): complete 10 clean laps on race fuel with zero 1x off-tracks and <0.6s lap variance.",
        ],
      },
      {
        id: "smart-buying-strategy",
        title: "Volume Discounts & Multi-Series Track Value",
        paragraphs: [
          "Avoid buying single items at full price when you can wait to bundle 3 or 6 pieces. Iconic multi-series tracks like Spa-Francorchamps, Monza, Watkins Glen, Road America, Daytona, Sebring, and Interlagos appear every season across GT3, IMSA, Formula, and Special Events.",
        ],
        table: {
          headers: ["Discount Tier", "Requirement", "Savings"],
          rows: [
            ["3–5 Item Bundle", "3 to 5 paid cars/tracks in one cart", "10% instant discount"],
            ["6+ Item Bundle", "6 or more paid cars/tracks in one cart", "15% instant discount"],
            ["Club 40", "Own 40+ pieces of paid content", "20% permanent discount even on single items"],
          ],
        },
        callouts: [
          {
            kind: "tip",
            title: "Use /calendar/ Before Buying",
            body: "The /calendar/ Smart Planner calculates volume discounts, regional VAT/tax, credits, and highlights which tracks unlock the most weeks in 2027 Season 1.",
          },
        ],
      },
    ],
  },
  {
    slug: "conduccion-gestion-estrategia",
    number: "05",
    category: "Trackcraft & Performance",
    title: "Driving Fundamentals, Racecraft & Pit Strategy",
    shortTitle: "Driving & Pit Strategy",
    level: "Intermediate",
    readMinutes: 7,
    description: "Progression from trainer cars to GT4/GT3, fuel saving with lift and coast, tire temperature management, and undercut/overcut pit strategy.",
    tldr: [
      "Master trainer cars (MX-5, GR86, FF1600, F4) first so trail braking and weight transfer become second nature.",
      "Gentle lift-and-coast (50–80m) saves fuel with minimal lap-time loss while keeping front tires cool.",
      "Use undercut into clean air with fresh tires, or overcut when pit-exit traffic would trap an early stopper.",
    ],
    sections: [
      {
        id: "trainer-progression",
        title: "Car Progression: Trainer Cars to GT4 / GT3 / GTP",
        paragraphs: [
          "Jumping straight into GT3/GTP hides braking flaws behind ABS and traction control. Running a season in Mazda MX-5, Toyota GR86, Formula 1600, or FIA F4 teaches real trail braking and slip-angle control that immediately translates into faster, safer GT3 and prototype pace.",
        ],
      },
      {
        id: "fuel-tires-undercut",
        title: "Lift and Coast, Tire Temps & Undercut / Overcut",
        paragraphs: [
          "In endurance or 45-minute sprints, lifting off throttle 50–80 meters before braking and coasting into the brake zone saves 0.15–0.25 L/lap — often enough to eliminate a splash-and-dash stop or stretch a stint by 2–3 laps.",
          "Avoid over-driving the front axle (scrubbing steering angle past peak grip heats tire surfaces and kills mid-stint pace). In pit strategy, undercut works when pitting 1–2 laps early drops you into clean air on fresh tires; overcut works when running light on fuel in clean air beats pitting into slower traffic.",
        ],
        callouts: [
          {
            kind: "info",
            title: "Zero-D1 Fuel & Stint Tools",
            body: "Use /telemetry/ for quick sprint fuel calculations and /endurance/ to build full 6h/12h/24h team stint sheets.",
          },
        ],
      },
      {
        id: "fuel-stints-consistency",
        title: "Fuel Calculation, Stint Windows & Pace Consistency",
        paragraphs: [
          "At Muntrume Motorsport we never grid with razor-thin fuel: calculate Estimated Laps = ceil(Race Duration / Leader Lap Time) and always add +1.0 to +1.5 safety laps to cover formation laps, traffic, or pace swings.",
          "For race pace, running 0.3s off your qualifying best with lap-to-lap variance under ±0.35s consistently beats setting a purple lap followed by an off-track (1x) or spin. Plan full pit windows in /endurance/ before race day.",
        ],
        table: {
          headers: ["Session Type", "Fuel Margin", "Consistency Target"],
          rows: [
            ["Sprint (20–45 min)", "Real burn × laps + 1.0 lap", "Variance < ±0.40s/lap with zero 1x"],
            ["Endurance (6h–24h)", "Usable tank (max − 1.5 L) + margin", "Full stint without overheating tires"],
            ["Wet / Changing Track", "+1.5 extra laps for variable pace", "Prioritize traction and 0 incidents"],
          ],
        },
      },
    ],
  },
  {
    slug: "setups-sto-mmt-sync",
    number: "06",
    category: "Trackcraft & Performance",
    title: ".sto Setups, Fixed vs. Open & MMT Sync",
    shortTitle: ".sto Setups & MMT Sync",
    level: "Intermediate",
    readMinutes: 6,
    description: "Fixed vs. Open series, organizing team .sto files in Documents\\iRacing\\setups\\<car> without overwriting originals, track validation, and lightweight MMT Sync HUD.",
    tldr: [
      "Fixed series lock the car setup; Open series allow custom or team .sto setups tailored to fuel, balance and weather.",
      "Place .sto files in Documents\\iRacing\\setups\\<car-folder> and never overwrite existing setups or edit encrypted binaries outside iRacing.",
      "MMT Sync syncs setups non-destructively and runs 60 Hz Standings/HUD overlays in Borderless mode with minimal FPS impact.",
    ],
    sections: [
      {
        id: "fixed-open-sto",
        title: "Fixed vs. Open, Team .sto Setups & Track Validation",
        paragraphs: [
          "Fixed series give everyone the same iRacing baseline — ideal for pure driving focus. In Open series (GT Sprint, IMSA, Endurance), setups shape braking stability, low-speed rotation, tire wear, and top speed.",
          "When loading a team .sto setup from /setups/ or /garage/ —or your own baseline— always validate it on track: run 5 laps in representative track conditions and check 4 items: hard-braking stability, slow-corner rotation, tire temps after 10 minutes, and exact fuel burn per lap.",
        ],
        steps: [
          "Manual path on Windows: Documents\\iRacing\\setups\\<car-folder> (e.g. ferrari296gt3 or lamborghinitemerariogt3).",
          "1-click MMT Sync: click 'Sync' to deploy Q, R, SAFE, END, and W variants non-destructively without touching your personal files.",
          "Inside iRacing Garage: load the setup, confirm green 'Tech' pass, and verify fuel covers full race distance +1 safety lap.",
        ],
        callouts: [
          {
            kind: "warn",
            title: "Common Mistake",
            body: "Loading a low-fuel Qualifying setup for a 45-minute race — you will run dry or lose rear stability as tires wear.",
          },
          {
            kind: "tip",
            title: "Lightweight 60 Hz HUD with MMT Sync",
            body: "Enable only essential modules (Relative, Standings, Fuel, Inputs) in Borderless Windowed mode. Preview and configure layouts at /overlay/.",
          },
        ],
      },
      {
        id: "sto-folder-organization",
        title: "Organizing .sto Folders & Files Without Overwriting Originals",
        paragraphs: [
          "Keeping setups separated in dedicated subfolders prevents grid mistakes and guarantees you never overwrite a working baseline. iRacing automatically scans subfolders inside Documents\\iRacing\\setups\\<car>\\.",
          "At Muntrume Motorsport we separate original baselines from team variants (`MMT by Muntrume\\`) and shared team mirrors (`Garage 61 - Muntrume Motorsport\\`), using clear suffixes so every file is readable at a glance: `_Q` (qualifying), `_R` (race), `_END` (endurance), `_SAFE` (more stable), and `_W` (wet).",
        ],
        table: {
          headers: ["Folder / Suffix", "Recommended Use", "Safety Rule"],
          rows: [
            ["MMT by Muntrume\\27S1\\", "Active season team setups", "Never overwrite original baseline files"],
            ["Garage 61 - Muntrume Motorsport\\", "Shared team mirror folder", "Non-destructive sync via MMT Sync"],
            ["_Q / _R / _END", "Qualifying, Sprint Race & Endurance", "Always verify fuel before gridding"],
            ["_SAFE / _W", "Stable variant & wet configuration", "Ideal for cold track, traffic, or rain"],
          ],
        },
      },
    ],
  },
  {
    slug: "alta-mmt-discord-equipos",
    number: "07",
    category: "Team & Endurance",
    title: "Joining Muntrume Motorsport (MMT), Discord & Team Setup",
    shortTitle: "MMT Onboarding & Teams",
    level: "Team",
    readMinutes: 7,
    description: "Discord onboarding (/alta & 24h invite link), tour of all 15 channels, and iRacing Teams management (Owner vs. Admin, Team members only, flexible schedules).",
    tldr: [
      "Request onboarding via /join/ (no-email web chat) or run /alta in Discord to receive category roles and strategy access.",
      "In iRacing Teams, only an Admin can register the car — always check 'Team members only'.",
      "Teammates do not need to be online at registration or stay connected for 24h: each driver joins for their stint via Teams → Sessions → Register as a Driver.",
    ],
    sections: [
      {
        id: "discord-onboarding-tour",
        title: "Discord Onboarding (/alta) & 15-Channel Server Tour",
        paragraphs: [
          "Start at /join/ (opens a no-email private thread) or join Discord directly and run /alta with your driver name, car number, license/iRating, and category. Permissioned invite links (?invite=<token>) expire after 24 hours and validate automatically on /discord/.",
          "Our Discord is structured into 4 groups: Team Information (-welcome, rules, roles, announcements-and-news), Community (general-chat, streams-and-videos, -designs-and-liveries, free-games), Planning and Strategy (race-strategies, car-setup, races, laps), and Voice Channels (General Voice, Training Room, Afk). Browse every channel card at /discord/.",
        ],
      },
      {
        id: "iracing-teams-management",
        title: "Managing iRacing Teams: Admin Role, Roster & Flexible Stints",
        paragraphs: [
          "Inside the iRacing UI, go to Teams → Find a Team and join 'Muntrume Motorsport' (or 'Muntrume Motorsport B'). Team Owners grant the Admin role to drivers responsible for registering entries.",
          "Registration opens 30 minutes before weekly Endurance sessions (and up to 1 hour before Special Events). Always tick 'Team members only' so unauthorized users cannot enter your car. You do not need all drivers online at registration or for the entire 24 hours — each teammate simply joins before their stint via Teams → Sessions → Register as a Driver.",
        ],
        diagram: "team-flow",
        callouts: [
          {
            kind: "rule",
            title: "MMT Pre-Registration Checklist",
            body: "Verify 3 things before clicking Register: 1) Correct car selected, 2) 'Team members only' ticked, 3) All declared drivers are on the Team Roster with the car & track downloaded.",
          },
        ],
      },
    ],
  },
  {
    slug: "endurance-driver-swap",
    number: "08",
    category: "Team & Endurance",
    title: "Running a Team Endurance Race & Driver Swaps",
    shortTitle: "Endurance & Driver Swap",
    level: "Team",
    readMinutes: 8,
    description: "Planning stints in the editable Endurance Planner, exact pit-lane Driver Swap protocol (Escape / Remove Driver → Drive), and Fair Share minimum lap rules.",
    tldr: [
      "Build your stint rotation, fuel plan and Excel/CSV backup in /endurance/ (with AI baseline generator).",
      "Clean Driver Swap: full stop in pit box → Escape (or yellow Remove Driver on disconnect) → incoming driver clicks green Drive.",
      "Every participating driver must complete Fair Share minimum laps to avoid post-race Disqualification (DQ).",
    ],
    sections: [
      {
        id: "endurance-planner-workflow",
        title: "Stint & Fuel Planning with the Endurance Planner",
        paragraphs: [
          "Endurance races (6h, 12h, 24h) are won before green flag with clear stint planning. Open /endurance/, pick a race preset (24h Daytona, 24h Le Mans, 12h Sebring, 6h Watkins Glen), add your drivers, and click 'Generate AI Plan' for an instant balanced rotation that you can edit cell-by-cell like Excel and export to CSV.",
        ],
      },
      {
        id: "driver-swap-protocol",
        title: "Exact Pit-Lane Driver Swap Protocol & Fair Share",
        paragraphs: [
          "Call your pit stop in Training Room 2 laps ahead, verify tire selection in Black Box F5, and execute the Driver Swap in this exact order:",
        ],
        diagram: "driver-swap",
        steps: [
          "1. Outgoing driver: enter pit lane with Pit Speed Limiter engaged and come to a complete stop inside the pit stall (0 km/h).",
          "2. Exit the car: once stopped and refueling, hold 'Escape' to exit to the session screen. If the driver disconnected, a teammate clicks the yellow 'Remove Driver' button.",
          "3. Enter the car: as soon as the seat clears, the green 'Drive' button activates for the incoming driver. Click 'Drive' (the swap takes ~30 seconds concurrently with refueling).",
          "4. Clean exit: verify wheel and pedals respond, wait for the car to drop off the jacks, and exit with Pit Limiter on until crossing pit exit.",
        ],
        callouts: [
          {
            kind: "rule",
            title: "Fair Share Minimum Lap Rule",
            body: "Every driver who takes a stint must complete their Fair Share — roughly 1 / (4 × number of team drivers) of the class winner's total laps (rounded down) — or the team will be Disqualified (DQ) at the checkered flag.",
          },
          {
            kind: "warn",
            title: "Common Driver Swap Mistake",
            body: "Holding Escape while still rolling at 5 km/h in pit lane — iRacing treats it as an on-track exit and triggers a multi-minute Tow penalty.",
          },
        ],
        faq: [
          {
            q: "What if a driver disconnects mid-stint?",
            a: "The car will coast to a stop and tow to pits. A connected teammate can click the yellow 'Remove Driver' button to free the seat and click 'Drive' once the tow/repair completes.",
          },
          {
            q: "Should we change tires on every pit stop during a 24h race?",
            a: "Not always. During cooler night hours, double-stinting tires (unchecking all 4 tires in Black Box F5 for fuel-only service) saves ~15–20 seconds per stop.",
          },
          {
            q: "How do we verify Fair Share before the final hours?",
            a: "Check the Entries / Results tab inside the live iRacing session to inspect each driver's exact lap count and always keep a +3 lap safety margin above Fair Share.",
          },
        ],
      },
    ],
  },
];
