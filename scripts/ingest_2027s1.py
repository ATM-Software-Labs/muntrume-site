"""
Ingesta oficial de iRacing 2027 Season 1 (2027S1.pdf) — Road / Sports Car & Formula only (0 ovals).
Genera:
  1. public/assets/data/season_schedule_2027_s1.json
  2. desktop/src/season_schedule_2027_s1.json
  3. public/assets/data/provisional_2027s1_setups.json (status: "provisional-2027s1", 0 D1 reads)
  4. Actualización 100% no destructiva de public/assets/data/catalog_index.json (añade 27S1 sin borrar nada)
"""
import json
import os
import re
from pathlib import Path

import pypdf

PDF_PATH = Path(r"C:\Users\Alberto\Descargas\2027S1.pdf")
REPO_ROOT = Path(r"C:\Users\Alberto\muntrume-site")
PUBLIC_SCHED = REPO_ROOT / "public/assets/data/season_schedule_2027_s1.json"
DESKTOP_SCHED = REPO_ROOT / "desktop/src/season_schedule_2027_s1.json"
PROV_JSON = REPO_ROOT / "public/assets/data/provisional_2027s1_setups.json"
CATALOG_JSON = REPO_ROOT / "public/assets/data/catalog_index.json"

ALLOWED_CATEGORIES = {"SPORTS CAR", "FORMULA CAR"}

EU_TRACK_TOKENS = (
    "monza", "spa", "francorchamps", "nurburgring", "nürburgring", "nordschleife",
    "paul ricard", "silverstone", "barcelona", "catalunya", "imola", "enzo e dino",
    "red bull ring", "spielberg", "hungaroring", "zandvoort", "zolder", "mugello",
    "misano", "brands hatch", "donington", "oulton park", "le mans", "sarthe",
    "algarve", "portimao", "portimão", "aragon", "aragón", "motorland", "jerez",
    "navarra", "hockenheim", "oschersleben", "magny", "snetterton", "thruxton",
    "knockhill", "cadwell", "rudskogen", "ledenon", "lédenon", "valencia", "estoril",
    "jarama", "brno", "dijon", "assen", "most", "sakitto",
)

FEATURED_PATTERNS = [
    r"gt sprint series",
    r"gt3 challenge fixed",
    r"gt3 regional tour.*europe",
    r"gt endurance",
    r"imsa iracing series",
    r"imsa endurance",
    r"ring meister",
    r"porsche cup",
    r"formula c\b",
    r"formula b\b",
    r"super formula",
]

GT3_CARS = [
    ("acuransxevo22gt3", "ACURA"),
    ("amvantageevogt3", "AMR"),
    ("audir8lmsevo2gt3", "R8"),
    ("bmwm4gt3", "M4"),
    ("chevyvettez06rgt3", "Z06"),
    ("ferrari296gt3", "F296"),
    ("fordmustanggt3", "MUST"),
    ("lamborghinievogt3", "LAMBO"),
    ("mclaren720sgt3", "MACLA"),
    ("mercedesamgevogt3", "AMG"),
    ("porsche992rgt3", "P911"),
]

IMSA_PROTO_CARS = [
    ("acuraarx06gtp", "ARX06"),
    ("amvalkyriegtp", "VALK"),
    ("bmwlmdh", "BMWH"),
    ("cadillacvseriesrgtp", "CADDY"),
    ("ferrari499p", "F499P"),
    ("porsche963gtp", "P963"),
    ("dallarap217", "P217"),
]


def is_eu_track(track_name: str) -> bool:
    low = track_name.lower()
    return any(tok in low for tok in EU_TRACK_TOKENS)


def is_featured_series(name: str) -> bool:
    low = name.lower()
    return any(re.search(pat, low) for pat in FEATURED_PATTERNS)


def track_short_code(track_name: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9\s]", "", track_name).upper().strip()
    aliases = {
        "AUTODROMO NAZIONALE MONZA": "MONZA",
        "ROAD AMERICA": "ROADAM",
        "CIRCUIT PAUL RICARD": "PAULRICARD",
        "WATKINS GLEN": "WATKINS",
        "NURBURGRING": "NURBURG",
        "DAYTONA": "DAYTONA",
        "SILVERSTONE": "SILVER",
        "SPA": "SPA",
        "BARCELONA": "BARCA",
        "IMOLA": "IMOLA",
        "SEBRING": "SEBRING",
        "SUZUKA": "SUZUKA",
        "FUJI": "FUJI",
        "INTERLAGOS": "INTERLAGOS",
        "MUGELLO": "MUGELLO",
        "HOCKENHEIM": "HOCKEN",
        "RED BULL RING": "RBR",
        "ZANDVOORT": "ZANDVOORT",
        "HUNGARORING": "HUNGARO",
        "ALGARVE": "PORTIMAO",
        "LE MANS": "LEMANS",
        "BATHURST": "BATHURST",
        "MOUNT PANORAMA": "BATHURST",
        "LAGUNA SECA": "LAGUNA",
        "ROAD ATLANTA": "ROADATL",
        "INDIANAPOLIS": "INDY",
        "MONTREAL": "MONTREAL",
        "VIRGINIA": "VIR",
        "LONG BEACH": "LONGBEACH",
        "MIAMI": "MIAMI",
        "MEXICO": "MEXICO",
        "OKAYAMA": "OKAYAMA",
        "MOTEGI": "MOTEGI",
        "NAVARRA": "NAVARRA",
        "ARAGON": "ARAGON",
        "MISANO": "MISANO",
        "ZOLDER": "ZOLDER",
    }
    for k, v in aliases.items():
        if k in clean:
            return v
    words = [w for w in clean.split() if len(w) > 2]
    return (words[0][:8] if words else "TRACK")


def canonical_circuit_name(track_name: str) -> str:
    low = track_name.lower()
    mapping = [
        ("monza", "Monza"),
        ("road america", "Road America"),
        ("paul ricard", "Paul Ricard"),
        ("watkins glen", "Watkins Glen"),
        ("nürburgring combined", "Nürburgring Combined Gesamtstrecke VLN"),
        ("nurburgring combined", "Nürburgring Combined Gesamtstrecke VLN"),
        ("nürburgring", "Nurburgring"),
        ("nurburgring", "Nurburgring"),
        ("daytona", "Daytona"),
        ("silverstone", "Silverstone"),
        ("spa-francorchamps", "Spa"),
        ("spa ", "Spa"),
        ("barcelona", "Barcelona"),
        ("imola", "Imola"),
        ("enzo e dino", "Imola"),
        ("sebring", "Sebring"),
        ("suzuka", "Suzuka"),
        ("fuji", "Fuji"),
        ("interlagos", "Interlagos"),
        ("jose carlos pace", "Interlagos"),
        ("mugello", "Mugello"),
        ("hockenheim", "Hockenheim"),
        ("red bull ring", "Red Bull Ring"),
        ("zandvoort", "Zandvoort"),
        ("hungaroring", "Hungaroring"),
        ("algarve", "Algarve"),
        ("le mans", "Le Mans"),
        ("24 heures", "Le Mans"),
        ("mount panorama", "Bathurst"),
        ("bathurst", "Bathurst"),
        ("laguna seca", "Laguna Seca"),
        ("road atlanta", "Road Atlanta"),
        ("indianapolis", "Indianapolis"),
        ("gilles villeneuve", "Montreal"),
        ("montreal", "Montreal"),
        ("virginia", "Virginia"),
        ("long beach", "Long Beach"),
        ("miami", "Miami"),
        ("hermanos rodriguez", "Mexico"),
        ("mexico", "Mexico"),
        ("okayama", "Okayama"),
        ("motegi", "Motegi"),
        ("navarra", "Navarra"),
        ("aragon", "Aragon"),
        ("aragón", "Aragon"),
        ("misano", "Misano"),
        ("zolder", "Zolder"),
        ("brands hatch", "Brands Hatch"),
        ("donington", "Donington"),
        ("oulton park", "Oulton Park"),
        ("phillip island", "Phillip Island"),
        ("detroit", "Detroit"),
        ("mid-ohio", "Mid-Ohio"),
        ("barber", "Barber"),
        ("cota", "COTA"),
        ("circuit of the americas", "COTA"),
        ("canadian tire", "Canadian Tire"),
        ("sonoma", "Sonoma"),
        ("lime rock", "Lime Rock"),
        ("summit point", "Summit Point"),
        ("tsukuba", "Tsukuba"),
        ("oschersleben", "Oschersleben"),
        ("thruxton", "Thruxton"),
        ("snetterton", "Snetterton"),
        ("knockhill", "Knockhill Racing"),
        ("cadwell", "Cadwell Park"),
        ("rudskogen", "Rudskogen"),
        ("lédenon", "De Lédenon"),
        ("ledenon", "De Lédenon"),
        ("jerez", "Jerez"),
        ("adelaide", "Adelaide"),
        ("sandown", "Sandown"),
        ("the bend", "The Bend"),
        ("winton", "Winton"),
        ("oran park", "Oran Park"),
        ("portland", "Portland"),
        ("st. petersburg", "St. Petersburg"),
    ]
    for token, canon in mapping:
        if token in low:
            return canon
    return track_name.strip()


def parse_pdf():
    if not PDF_PATH.exists():
        raise FileNotFoundError(f"Missing {PDF_PATH}")
    reader = pypdf.PdfReader(str(PDF_PATH))
    categories = ["OVAL", "SPORTS CAR", "FORMULA CAR", "DIRT OVAL", "DIRT ROAD"]
    class_patterns = ["R Class", "D Class", "C Class", "B Class", "A Class"]

    current_cat = "OVAL"
    current_class = "R Class"
    full_text = ""

    for p_idx in range(4, len(reader.pages)):
        p_num = p_idx + 1
        raw = reader.pages[p_idx].extract_text() or ""
        for cat in categories:
            if f"\n{cat}\n" in raw or raw.startswith(f"{cat}\n") or f"Class Series ({cat})" in raw:
                current_cat = cat
        for cls in class_patterns:
            if f"{cls} Series" in raw:
                current_class = cls
        cls_compact = current_class.replace(" ", "")
        full_text += f"\n<<<PAGE_{p_num}_{current_cat}_{cls_compact}>>>\n" + raw

    w1_matches = list(re.finditer(r"Week\s+1\s*\((20\d{2}-\d{2}-\d{2})\)", full_text))
    road_series = []
    skipped_ovals = 0

    for idx, w1 in enumerate(w1_matches):
        w1_start = w1.start()
        next_w1_start = w1_matches[idx + 1].start() if idx + 1 < len(w1_matches) else len(full_text)
        prev_w1_start = w1_matches[idx - 1].start() if idx > 0 else 0
        meta_chunk = full_text[prev_w1_start:w1_start]

        cat_match = list(re.finditer(r"<<<PAGE_\d+_([A-Z\s]+)_([A-Za-z]+)>>>", meta_chunk))
        category = cat_match[-1].group(1).strip() if cat_match else "SPORTS CAR"
        license_tier = cat_match[-1].group(2).strip() if cat_match else "RClass"

        if category not in ALLOWED_CATEGORIES:
            skipped_ovals += 1
            continue

        lines = [l.strip() for l in meta_chunk.split("\n") if l.strip()]
        lic_idx = -1
        for li in range(len(lines) - 1, -1, -1):
            if "-->" in lines[li] or "Pro/WC" in lines[li]:
                lic_idx = li
                break

        title = None
        car_lines = []
        lic_text = lines[lic_idx] if lic_idx != -1 else "Open"

        if lic_idx != -1:
            for back in range(lic_idx - 1, max(-1, lic_idx - 40), -1):
                line = lines[back]
                if line.startswith("<<<") or line.isdigit():
                    continue
                if any(k in line for k in ("2027 Season 1", "Season 1", "2027 Season", "Open Qualifiers", "Festival")):
                    title = line
                    car_lines = [
                        lines[k]
                        for k in range(back + 1, lic_idx)
                        if not lines[k].startswith("<<<") and not lines[k].isdigit()
                    ]
                    break

        if not title:
            title = f"Road Series {idx + 1} - 2027 Season 1"
            cars_raw = "Open"
        else:
            cars_raw = ", ".join(car_lines) if car_lines else "Open"

        # Double-check no oval/dirt series leaked into Sports Car / Formula Car
        if re.search(r"\b(nascar|arca|draft master|dirt|sprint car|midget|late model|street stock|indy oval)\b", title, re.I):
            skipped_ovals += 1
            continue

        series_chunk = full_text[w1_start:next_w1_start]
        week_pattern = re.compile(r"Week\s+(\d+)\s*\((20\d{2}-\d{2}-\d{2})\)\s+([^\n\r]+)")
        week_matches = list(week_pattern.finditer(series_chunk))
        weeks = []

        for wi, wm in enumerate(week_matches):
            w_num = int(wm.group(1))
            w_date = wm.group(2)
            track_initial = wm.group(3).strip()
            w_start = wm.end()
            w_end = week_matches[wi + 1].start() if wi + 1 < len(week_matches) else len(series_chunk)
            w_block = series_chunk[w_start:w_end]
            w_lines = [
                wl.strip()
                for wl in w_block.split("\n")
                if wl.strip() and not wl.startswith("<<<") and not wl.isdigit()
            ]

            track_full = track_initial
            if w_lines and not w_lines[0].startswith("(") and "laps" not in w_lines[0].lower() and "mins" not in w_lines[0].lower():
                if not re.match(r"^(?:Dry|Rain|Chance|Rolling|Standing|Local|Fixed)", w_lines[0], re.I):
                    track_full += " " + w_lines[0]

            if " - " in track_full:
                parts = track_full.split(" - ", 1)
                t_name = parts[0].strip()
                t_config = parts[1].strip()
            else:
                t_name = track_full
                t_config = "Full Course"

            weather = "Dry"
            duration = ""
            sim_time = ""
            for wl in w_lines:
                if re.match(r"^\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}", wl):
                    sim_time = wl.strip("()")
                elif any(k in wl.lower() for k in ("rain", "dry", "°f", "°c")):
                    weather = wl
                elif "laps" in wl.lower() or "mins" in wl.lower():
                    duration = wl

            weeks.append({
                "week_num": w_num,
                "start_date": w_date,
                "track_name": t_name,
                "config": t_config,
                "weather": weather,
                "duration": duration,
                "sim_time": sim_time,
                "is_european": is_eu_track(t_name),
            })

        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
        parsed_cars = []
        for c in re.split(r"[,;]", cars_raw):
            c_clean = c.strip()
            if c_clean and not c_clean.startswith("<<<") and not c_clean.isdigit():
                parsed_cars.append(c_clean)

        road_series.append({
            "id": slug,
            "name": title,
            "category": category,
            "tier": license_tier,
            "license": lic_text,
            "featured": is_featured_series(title),
            "eu_weeks": sum(1 for w in weeks if w["is_european"]),
            "cars": parsed_cars,
            "weeks": weeks,
        })

    return road_series, skipped_ovals


def is_confirmed_fixed_series(series: dict) -> bool:
    if series.get("fixed") is True:
        return True
    return bool(re.search(r"\bfixed\b", str(series.get("name", "")), re.I))


def build_provisional_setups(road_series):
    # Collect unique (week_num, circuit_canon, scope) ONLY from confirmed Fixed GT3 & IMSA series
    # (Open series and unmarked regional tours are excluded)
    gt3_tracks_by_week = {}
    imsa_tracks_by_week = {}

    for s in road_series:
        if not is_confirmed_fixed_series(s):
            continue
        low = s["name"].lower()
        is_gt3 = any(k in low for k in ("gt sprint", "gt3 challenge", "gt3 regional", "gt endurance"))
        is_imsa = "imsa iracing" in low or "imsa endurance" in low
        if not is_gt3 and not is_imsa:
            continue
        for w in s["weeks"]:
            wn = w["week_num"]
            if wn < 1 or wn > 12:
                continue
            canon = canonical_circuit_name(w["track_name"])
            if is_gt3:
                gt3_tracks_by_week.setdefault(wn, set()).add(canon)
            if is_imsa:
                imsa_tracks_by_week.setdefault(wn, set()).add(canon)

    setups = []
    seen_keys = set()
    next_id = 2710001

    def add_car_week(car_id, car_code, wn, circuit, series_tag):
        nonlocal next_id
        week_code = f"W{wn:02d}"
        t_code = track_short_code(circuit)
        for suffix, kind, size_b in (("R_PROV", "Race", 2432), ("Q_PROV", "Qualy", 2304), ("W_PROV", "Wet", 2496)):
            fname = f"MMT_{car_code}_{t_code}_27S1_{week_code}_{suffix}.sto"
            dedup = (car_id, week_code, circuit, suffix)
            if dedup in seen_keys:
                continue
            seen_keys.add(dedup)
            setups.append({
                "id": next_id,
                "car": car_id,
                "season": "27S1",
                "week": week_code,
                "circuit": circuit,
                "filename": fname,
                "kind": kind,
                "size": size_b,
                "status": "provisional-2027s1",
                "series_tag": series_tag,
                "source": "static-local",
                "is_european": is_eu_track(circuit),
            })
            next_id += 1

    for wn in range(1, 13):
        for circuit in sorted(gt3_tracks_by_week.get(wn, [])):
            for car_id, car_code in GT3_CARS:
                add_car_week(car_id, car_code, wn, circuit, "GT3")
        for circuit in sorted(imsa_tracks_by_week.get(wn, [])):
            for car_id, car_code in GT3_CARS:
                add_car_week(car_id, car_code, wn, circuit, "IMSA")
            for car_id, car_code in IMSA_PROTO_CARS:
                add_car_week(car_id, car_code, wn, circuit, "IMSA")

    return setups, gt3_tracks_by_week, imsa_tracks_by_week


def main():
    road_series, skipped_ovals = parse_pdf()
    payload = {
        "season": "2027 Season 1",
        "season_code": "27S1",
        "season_start": "2026-12-15",
        "pdf_source": "2027S1.pdf",
        "filter_mode": "road_and_formula_only",
        "total_series": len(road_series),
        "current_week": 1,
        "series": road_series,
    }

    for out_path in (PUBLIC_SCHED, DESKTOP_SCHED):
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    # Build provisional 2027S1 setups (100% static local, 0 D1 reads)
    prov_setups, gt3_weeks, imsa_weeks = build_provisional_setups(road_series)
    prov_payload = {
        "season": "27S1",
        "season_label": "2027 Season 1",
        "status": "provisional-2027s1",
        "source": "static-local",
        "d1_reads": 0,
        "total_provisional": len(prov_setups),
        "setups": prov_setups,
    }
    PROV_JSON.write_text(json.dumps(prov_payload, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    # Non-destructive merge into catalog_index.json
    cat = json.loads(CATALOG_JSON.read_text(encoding="utf-8"))
    if "27S1" not in cat.get("seasons", []):
        cat["seasons"] = ["27S1"] + [s for s in cat.get("seasons", []) if s != "27S1"]

    existing_circuits = set(cat.get("circuits", []))
    for s in prov_setups:
        existing_circuits.add(s["circuit"])
    cat["circuits"] = sorted(existing_circuits)

    # Keep all existing initial_rows untouched, prepend W01-W02 27S1 highlights (remove previous 27S1 rows if re-run idempotently)
    old_rows = [r for r in cat.get("initial_rows", []) if len(r) < 3 or r[2] != "27S1"]
    w1_rows = [
        [s["id"], s["car"], s["season"], s["week"], s["circuit"], s["filename"], s["kind"], s["size"], s["status"]]
        for s in prov_setups
        if s["week"] in ("W01", "W02")
    ]
    base_total = int(cat.get("base_total_setups", cat.get("total_setups", 42654)))
    cat["base_total_setups"] = base_total
    cat["provisional_2027s1_count"] = len(prov_setups)
    cat["total_setups"] = base_total + len(prov_setups)
    cat["provisional_2027s1_url"] = "/assets/data/provisional_2027s1_setups.json"
    cat["initial_rows"] = w1_rows + old_rows
    CATALOG_JSON.write_text(json.dumps(cat, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    # Write static season chunk for 0-D1 browsing in /garage and /setups
    season_chunk_path = REPO_ROOT / "public/assets/data/catalog_by_season/27s1.json"
    season_chunk_path.parent.mkdir(parents=True, exist_ok=True)
    all_27s1_compact = [
        [s["id"], s["car"], s["season"], s["week"], s["circuit"], s["filename"], s["kind"], s["size"], s["status"]]
        for s in prov_setups
    ]
    season_chunk_path.write_text(json.dumps(all_27s1_compact, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    # Non-destructive prepend into per-car static JSON chunks (0 existing rows touched)
    by_car_dir = REPO_ROOT / "public/assets/data/catalog_by_car"
    if by_car_dir.is_dir():
        per_car_27s1 = {}
        for row in all_27s1_compact:
            per_car_27s1.setdefault(row[1], []).append(row)
        for car_id, rows_27 in per_car_27s1.items():
            car_slug = re.sub(r"[^a-z0-9]+", "_", car_id.lower()).strip("_")
            car_file = by_car_dir / f"{car_slug}.json"
            if car_file.exists():
                existing = json.loads(car_file.read_text(encoding="utf-8"))
                kept = [r for r in existing if len(r) < 3 or r[2] != "27S1"]
                car_file.write_text(json.dumps(rows_27 + kept, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    print(f"=== 2027S1 INGEST COMPLETE ===")
    print(f"Road & Formula series imported: {len(road_series)} (Ovals/Dirt excluded: {skipped_ovals})")
    print(f"Sports Car: {sum(1 for s in road_series if s['category'] == 'SPORTS CAR')} | Formula Car: {sum(1 for s in road_series if s['category'] == 'FORMULA CAR')}")
    print(f"Featured series ({sum(1 for s in road_series if s['featured'])}):")
    for s in road_series:
        if s["featured"]:
            w1_track = s["weeks"][0]["track_name"] if s["weeks"] else "-"
            print(f"  * [{s['category']}] {s['name']} ({len(s['weeks'])}w, EU={s['eu_weeks']}w) | W01: {w1_track}")
    print(f"Provisional 2027S1 setups generated: {len(prov_setups)} (W01-W12 GT3+IMSA, static JSON, 0 D1)")
    print("GT3 W01-W12 circuits:", {f"W{k:02d}": sorted(v) for k, v in sorted(gt3_weeks.items())})
    print("IMSA W01-W12 circuits:", {f"W{k:02d}": sorted(v) for k, v in sorted(imsa_weeks.items())})


if __name__ == "__main__":
    main()
