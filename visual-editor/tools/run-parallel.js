#!/usr/bin/env node
// run-parallel: runs the editor's checks side by side, sized to the machine, instead of one after another.
//
//   node tools/run-parallel.js                       regress (in shards) + animcheck at both phone sizes
//   node tools/run-parallel.js --equiv /tmp/eq-base  ... and the equivalence capture (tools/equiv) as well
//   node tools/run-parallel.js --only regress        one suite: regress | animcheck | equiv
//   options: --cores N (default: this machine's)  --out dir (logs and reports)
//
// How the machine is shared: regress runs on the real clock (its checks wait in real time), so it gets
// about a third of the cores as separate shards and never more than one shard per two cores; animcheck and
// the equivalence capture run on a virtual clock, so a busy machine only slows them, never changes what
// they see, and they get the rest as browser workers. Each headless Chromium takes about 0.3 to 0.5 GB:
// the plan caps workers by memory too (free memory / 0.5 GB).
"use strict";
const os = require("os"), cp = require("child_process"), path = require("path"), fs = require("fs");
const HERE = __dirname;
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const CORES = Number(arg("cores", os.cpus().length));
const MEM_WORKERS = Math.max(1, Math.floor(os.freemem() / (512 * 1024 * 1024)));
const OUT = path.resolve(arg("out", path.join(os.tmpdir(), "run-parallel")));
const ONLY = arg("only") ? String(arg("only")) : null, EQUIV = arg("equiv") ? path.resolve(String(arg("equiv"))) : null;
fs.mkdirSync(OUT, { recursive: true });

const budget = Math.max(2, Math.min(CORES, MEM_WORKERS));
const regressShards = Math.max(1, Math.min(Math.floor(budget / 3), Math.floor(CORES / 2)));
const rest = Math.max(1, budget - regressShards);
const vtSuites = (ONLY ? [ONLY] : ["animcheck", ...(EQUIV ? ["equiv"] : [])]).filter(s => s !== "regress");
const perVt = Math.max(1, Math.floor(rest / Math.max(1, vtSuites.length * 2)));

const runs = [];
if (!ONLY || ONLY === "regress") for (let i = 1; i <= regressShards; i++) runs.push({ name: `regress ${i}/${regressShards}`, args: [path.join(HERE, "regress", "regress.js"), "--shard", `${i}/${regressShards}`] });
if (vtSuites.includes("animcheck")) for (const size of ["412x896", "360x740"]) runs.push({ name: `animcheck ${size}`, args: [path.join(HERE, "animcheck", "animcheck.js"), "--size", size, "--jobs", String(perVt), "--out", path.join(OUT, "animcheck-" + size)] });
if (vtSuites.includes("equiv")) {
  if (!EQUIV) { console.error("--only equiv needs --equiv <dir>"); process.exit(2); }
  for (const size of ["412x896", "360x740"]) runs.push({ name: `equiv ${size}`, args: [path.join(HERE, "equiv", "capture.js"), "--size", size, "--jobs", String(perVt), "--out", EQUIV] });
}

console.log(`${CORES} cores, ${(os.totalmem() / 2 ** 30).toFixed(1)} GB (${(os.freemem() / 2 ** 30).toFixed(1)} GB free): ${regressShards} regress shard(s), ${perVt} browser worker(s) per virtual-clock run, ${runs.length} runs at once`);
const t0 = Date.now();
Promise.all(runs.map(r => new Promise(res => {
  const log = path.join(OUT, r.name.replace(/[^\w]+/g, "-") + ".log"), fd = fs.openSync(log, "w"), s = Date.now();
  const p = cp.spawn(process.execPath, r.args, { cwd: path.join(HERE, ".."), stdio: ["ignore", fd, fd] });
  p.on("exit", code => { fs.closeSync(fd); const tail = fs.readFileSync(log, "utf8").trim().split("\n").slice(-3).join(" | "); console.log(`${code === 0 ? "ok  " : "FAIL"} ${r.name} (${((Date.now() - s) / 1000).toFixed(0)} s): ${tail}`); res({ ...r, code, log }); });
}))).then(rs => {
  const bad = rs.filter(r => r.code !== 0);
  console.log(`${rs.length} runs in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${bad.length} failed. Logs: ${OUT}`);
  process.exit(bad.length ? 1 : 0);
});
