# analyze-setups.ps1
# Analizador CLI de solo lectura sobre la carpeta local de setups de iRacing (PS 5.1 + PS 7+).
# Sin ??, &&, || ni ternarios. UTF-8 explicito. NUNCA modifica ni borra archivos.
# Exporta un resumen sanitizado en public/data/setup-inventory-summary.json sin rutas absolutas ni usuarios.

param(
  [string]$SetupsPath = "",
  [string]$OutputJson = "C:\Users\Alberto\muntrume-site\public\data\setup-inventory-summary.json",
  [string]$ActiveSeason = "2027S1",
  [string]$ActiveWeek = "W01",
  [int]$MaxHashCandidates = 1500
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = "Continue"

if ([string]::IsNullOrWhiteSpace($SetupsPath)) {
  $myDocs = [Environment]::GetFolderPath("MyDocuments")
  $candidates = @(
    (Join-Path $myDocs "iRacing\setups"),
    (Join-Path $env:USERPROFILE "Documents\iRacing\setups"),
    (Join-Path $env:USERPROFILE "Documentos\iRacing\setups")
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) {
      $SetupsPath = (Resolve-Path -LiteralPath $c).Path
      break
    }
  }
}

if ([string]::IsNullOrWhiteSpace($SetupsPath) -or -not (Test-Path -LiteralPath $SetupsPath)) {
  Write-Host "ERROR: No se encontro la carpeta local de setups de iRacing." -ForegroundColor Red
  exit 1
}

if (-not ("MmtSetupScanner" -as [type])) {
  Add-Type -Language CSharp -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

public class MmtCarStat {
  public string Car;
  public int StoCount;
  public int TracksDetected;
  public int OldBopCount;
  public bool HasActiveWeek;
}

public class MmtScanResult {
  public int TotalSto;
  public int ActiveSeasonTagged;
  public int OldBopTagged;
  public int TracksDetected;
  public int Sha256Sampled;
  public int Sha256DupGroups;
  public int Sha256DupExtra;
  public List<string> EmptyCars = new List<string>();
  public List<MmtCarStat> Cars = new List<MmtCarStat>();
  public Dictionary<string, int> BySeason = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
}

public static class MmtSetupScanner {
  private static readonly Regex SeasonFull = new Regex(@"(20\d{2})\s*[-_ ]?S([1-4])", RegexOptions.IgnoreCase | RegexOptions.Compiled);
  private static readonly Regex SeasonShort = new Regex(@"\b(2[2-9])S([1-4])\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
  private static readonly Regex WeekRe = new Regex(@"\bW(?:eek)?\s*0?(\d{1,2})\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);
  private static readonly Regex SkipTrack = new Regex(@"^(MMT|20\d{2}|S[1-4]|W\d)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

  public static MmtScanResult Scan(string rootDir, string activeSeason, string activeWeek, int maxHash) {
    var res = new MmtScanResult();
    var rootNorm = rootDir.TrimEnd('\\');
    var globalTracks = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    var sizeBuckets = new Dictionary<long, List<string>>();

    foreach (var carDirPath in Directory.GetDirectories(rootNorm)) {
      var carSlug = Path.GetFileName(carDirPath);
      var di = new DirectoryInfo(carDirPath);
      int carCount = 0;
      int carOldBop = 0;
      bool carActiveWeek = false;
      var carTracks = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

      IEnumerable<FileInfo> files;
      try { files = di.EnumerateFiles("*.sto", SearchOption.AllDirectories); }
      catch { continue; }

      foreach (var fi in files) {
        res.TotalSto++;
        carCount++;
        var full = fi.FullName;
        var rel = full.Length > rootNorm.Length ? full.Substring(rootNorm.Length).TrimStart('\\') : fi.Name;
        var parts = rel.Split('\\');
        if (parts.Length >= 3) {
          var trk = parts[1];
          if (!string.IsNullOrEmpty(trk) && !SkipTrack.IsMatch(trk)) {
            carTracks.Add(trk);
            globalTracks.Add(trk);
          }
        }

        string seasonTag = "unknown";
        var m1 = SeasonFull.Match(rel);
        if (m1.Success) {
          seasonTag = m1.Groups[1].Value + "S" + m1.Groups[2].Value;
        } else {
          var m2 = SeasonShort.Match(rel);
          if (m2.Success) seasonTag = "20" + m2.Groups[1].Value + "S" + m2.Groups[2].Value;
        }
        int sc;
        res.BySeason.TryGetValue(seasonTag, out sc);
        res.BySeason[seasonTag] = sc + 1;

        string weekTag = "unknown";
        var mw = WeekRe.Match(rel);
        if (mw.Success) {
          int wn;
          if (int.TryParse(mw.Groups[1].Value, out wn)) weekTag = "W" + wn.ToString("00");
        }

        if (string.Equals(seasonTag, activeSeason, StringComparison.OrdinalIgnoreCase)) {
          res.ActiveSeasonTagged++;
          if (string.Equals(weekTag, activeWeek, StringComparison.OrdinalIgnoreCase)) carActiveWeek = true;
        } else if (seasonTag != "unknown") {
          res.OldBopTagged++;
          carOldBop++;
        }

        long sz = fi.Length;
        if (sz > 0 && sizeBuckets.Count < 150000) {
          List<string> bucket;
          if (!sizeBuckets.TryGetValue(sz, out bucket)) {
            bucket = new List<string>(2);
            sizeBuckets[sz] = bucket;
          }
          if (bucket.Count < 6) bucket.Add(full);
        }
      }

      if (carCount == 0) {
        res.EmptyCars.Add(carSlug);
      } else {
        res.Cars.Add(new MmtCarStat {
          Car = carSlug,
          StoCount = carCount,
          TracksDetected = carTracks.Count,
          OldBopCount = carOldBop,
          HasActiveWeek = carActiveWeek
        });
      }
    }

    res.TracksDetected = globalTracks.Count;

    var hashCounts = new Dictionary<string, int>(StringComparer.Ordinal);
    using (var sha = SHA256.Create()) {
      foreach (var kv in sizeBuckets) {
        if (res.Sha256Sampled >= maxHash) break;
        if (kv.Value.Count < 2) continue;
        foreach (var path in kv.Value) {
          if (res.Sha256Sampled >= maxHash) break;
          try {
            using (var fs = File.OpenRead(path)) {
              var hash = BitConverter.ToString(sha.ComputeHash(fs)).Replace("-", "");
              int hc;
              hashCounts.TryGetValue(hash, out hc);
              hashCounts[hash] = hc + 1;
              res.Sha256Sampled++;
            }
          } catch {}
        }
      }
    }

    foreach (var kv in hashCounts) {
      if (kv.Value > 1) {
        res.Sha256DupGroups++;
        res.Sha256DupExtra += (kv.Value - 1);
      }
    }

    return res;
  }
}
"@
}

$scan = [MmtSetupScanner]::Scan($SetupsPath, $ActiveSeason, $ActiveWeek, $MaxHashCandidates)

$gt3Gt4Missing = New-Object 'System.Collections.Generic.List[string]'
foreach ($c in ($scan.Cars | Sort-Object Car)) {
  if ($c.Car -match "(?i)gt3|gt4|ferrari296|porsche992rgt3|bmwm4gt3|mustanggt3|amggt3|mclaren720s|corvettez06|audi.*r8|lamborghini|aston.*vantage|cayman") {
    if (-not $c.HasActiveWeek) {
      $gt3Gt4Missing.Add($c.Car)
    }
  }
}

$topCars = @()
foreach ($c in ($scan.Cars | Sort-Object StoCount -Descending | Select-Object -First 30)) {
  $topCars += [ordered]@{
    car            = $c.Car
    stoCount       = $c.StoCount
    tracksDetected = $c.TracksDetected
    oldBopCount    = $c.OldBopCount
    hasActiveWeek  = $c.HasActiveWeek
  }
}

$seasonSummary = [ordered]@{}
foreach ($sk in ($scan.BySeason.Keys | Sort-Object -Descending | Select-Object -First 16)) {
  $seasonSummary[$sk] = $scan.BySeason[$sk]
}

$summary = [ordered]@{
  generatedAtUtc          = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  activeSeason            = $ActiveSeason
  activeWeek              = $ActiveWeek
  totalStoFiles           = $scan.TotalSto
  carsWithSetups          = $scan.Cars.Count
  emptyCarFoldersCount    = $scan.EmptyCars.Count
  emptyCarFoldersSample   = @($scan.EmptyCars | Select-Object -First 25)
  tracksDetectedCount     = $scan.TracksDetected
  activeSeasonTaggedCount = $scan.ActiveSeasonTagged
  oldBopTaggedCount       = $scan.OldBopTagged
  sha256SampledFiles      = $scan.Sha256Sampled
  sha256DuplicateGroups   = $scan.Sha256DupGroups
  sha256DuplicateExtra    = $scan.Sha256DupExtra
  gt3Gt4MissingActiveWeek = @($gt3Gt4Missing)
  bySeason                = $seasonSummary
  topCars                 = $topCars
}

$outDir = Split-Path -Parent $OutputJson
if (-not (Test-Path -LiteralPath $outDir)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
$jsonText = $summary | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($OutputJson, $jsonText, (New-Object System.Text.UTF8Encoding($false)))

Write-Host ("ANALISIS SETUPS OK: total_sto=" + $scan.TotalSto + " coches=" + $scan.Cars.Count + " carpetas_vacias=" + $scan.EmptyCars.Count + " dup_sha256_grupos=" + $scan.Sha256DupGroups + " gt3_gt4_sin_semana_activa=" + $gt3Gt4Missing.Count) -ForegroundColor Green
Write-Host ("Resumen exportado (sanitizado, 0 rutas locales): " + $OutputJson) -ForegroundColor Cyan
exit 0
