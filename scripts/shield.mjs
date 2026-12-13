import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const scan = spawnSync(process.execPath, [
  "node_modules/ecc-agentshield/dist/index.js", "scan", "--path", ".", "--format", "json"
], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
if (scan.error || ![0, 1, 2].includes(scan.status)) throw Error("AgentShield could not run");
const { findings } = JSON.parse(scan.stdout);
if (scan.status && !findings.length) throw Error("AgentShield failed without a report");
const lines = readFileSync("package-lock.json", "utf8").split(/\r?\n/);
const actionable = findings.filter(f => !(
  f.file === "package-lock.json" &&
  f.title === "Hardcoded Azure storage account key" &&
  /^\s*"integrity": "sha512-[A-Za-z0-9+/]{86}==",?$/.test(lines[f.line - 1])
));
console.log("AgentShield findings:", actionable.length, "| npm SHA-512 false positives:", findings.length - actionable.length);
for (const f of actionable) {
  console.log(f.severity, f.file, f.line, f.title);
  if (["critical", "high"].includes(f.severity)) process.exitCode = 1;
}

