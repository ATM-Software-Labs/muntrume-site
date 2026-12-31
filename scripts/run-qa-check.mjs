/**
 * Lanza scripts/qa-check.ps1 con Windows PowerShell 5.1 o PowerShell 7+.
 * Solo lectura. La salida la produce el script .ps1 (PASS/FAIL + 3 pasos).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "scripts", "qa-check.ps1");

function run(cmd, args) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    stdio: "inherit",
    encoding: "utf8",
    env: process.env,
  });
  if (result.error && result.error.code === "ENOENT") {
    return null;
  }
  if (result.status === null) {
    return 1;
  }
  return result.status;
}

const winArgs = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script];
const pwshArgs = ["-NoProfile", "-File", script];

let status = null;
if (process.platform === "win32") {
  status = run("powershell.exe", winArgs);
  if (status === null) {
    status = run("pwsh.exe", pwshArgs);
  }
} else {
  status = run("pwsh", pwshArgs);
  if (status === null) {
    status = run("powershell", winArgs);
  }
}

if (status === null) {
  console.log("FAIL");
  console.log("1. Instalar Windows PowerShell 5.1 o PowerShell 7+.");
  console.log("2. En Windows: powershell -NoProfile -ExecutionPolicy Bypass -File .\\scripts\\qa-check.ps1");
  console.log("3. Con PowerShell 7: pwsh -NoProfile -File ./scripts/qa-check.ps1");
  process.exit(1);
}

process.exit(status);
