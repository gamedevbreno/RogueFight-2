// Simula em lote: node tools/sim/run.mjs [--runs 1000] [--skill medio] [--classes swordsman,mage,archer,fighter]
//   [--seed 1] [--variant tools/sim/variantes/x.json] [--out arquivo.json] [--workers 6]
//   [--difficulty 0] [--meta tudo]  (--meta: todos os desbloqueios permanentes no máximo)
// Uma variante troca trechos do código só no pacote da simulação: [{ file, from, to, why }].
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function bundle(variant, dir) {
  const { build } = await import("vite");
  const used = new Set();
  const swap = {
    name: "variant",
    enforce: "pre",
    transform(code, id) {
      const path = id.replaceAll("\\", "/");
      let out = code.replaceAll("\r\n", "\n");
      variant.forEach((change, i) => {
        if (!path.endsWith("/" + change.file)) return;
        if (out.split(change.from).length !== 2) throw new Error(`Trecho não é único em ${change.file}: ${change.from}`);
        out = out.replace(change.from, () => change.to);
        used.add(i);
      });
      return out;
    },
  };
  await build({
    root, configFile: false, logLevel: "warn", plugins: [swap],
    build: {
      ssr: join(root, "tools/sim/simulate.ts"), outDir: dir, emptyOutDir: false, minify: false, copyPublicDir: false,
      rolldownOptions: { output: { entryFileNames: "sim.mjs" } },
    },
  });
  if (used.size !== variant.length) throw new Error("A variante tem troca em arquivo que a simulação não usa");
  return pathToFileURL(join(dir, "sim.mjs")).href;
}

function runAll(file, jobs, count, options) {
  const workers = [];
  return new Promise((done, fail) => {
    const finished = [];
    let next = 0;
    const feed = (worker) => { if (next < jobs.length) worker.postMessage(jobs[next++]); };
    for (let i = 0; i < Math.min(count, jobs.length); i++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { bundle: file, options } });
      workers.push(worker);
      worker.on("error", fail);
      worker.on("message", (job) => {
        finished.push(job);
        if (finished.length === jobs.length) done(finished);
        else feed(worker);
      });
      feed(worker);
    }
  }).finally(() => Promise.all(workers.map((w) => w.terminate())));
}

const pct = (n, total) => ((100 * n) / total).toFixed(1).replace(".", ",") + "%";
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const top = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const table = (head, rows) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");

function summarize(results) {
  const n = results.length, count = (f) => results.filter(f).length;
  const floors = results.map((r) => r.floor).sort((a, b) => a - b);
  const times = results.map((r) => r.time).sort((a, b) => a - b);
  const wins = results.filter((r) => r.end === "vitoria").map((r) => r.time).sort((a, b) => a - b);
  const killers = {}, damage = {}, picks = {}, offers = {}, bought = {}, first = {};
  const add = (into, from) => { for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v; };
  for (const r of results) {
    if (r.killer) add(killers, { [r.killer]: 1 });
    add(damage, r.damage); add(picks, r.picked); add(offers, r.offered); add(bought, r.bought);
    if (r.firstPick) (first[r.firstPick] ??= []).push(r);
  }
  const byFloor = Array.from({ length: 20 }, (_, i) => {
    const reached = results.filter((r) => r.floor > i);
    const cleared = reached.filter((r) => r.floor > i + 1 || r.end === "vitoria");
    const mean = (f) => reached.reduce((s, r) => s + (f(r) ?? 0), 0) / (reached.length || 1);
    return {
      floor: i + 1, reached: reached.length, died: reached.length - cleared.length,
      time: mean((r) => r.floorTimes[i]), damage: mean((r) => r.floorDamage[i]),
    };
  });
  return {
    n, wins: count((r) => r.end === "vitoria"), limit: count((r) => r.end === "limite"),
    past5: count((r) => r.floor > 5), past10: count((r) => r.floor > 10), floorMedian: quantile(floors, 0.5),
    floorMean: floors.reduce((a, b) => a + b, 0) / n,
    timeMean: times.reduce((a, b) => a + b, 0) / n, timeMedian: quantile(times, 0.5), winTime: quantile(wins, 0.5),
    byFloor, killers: top(killers), damage: top(damage), picks: top(picks), offers, bought: top(bought),
    first: Object.entries(first).map(([id, rs]) => ({
      id, n: rs.length, floor: rs.reduce((s, r) => s + r.floor, 0) / rs.length,
      wins: rs.filter((r) => r.end === "vitoria").length,
    })).sort((a, b) => b.floor - a.floor),
  };
}

function print(classId, s) {
  const deaths = s.killers.reduce((sum, [, v]) => sum + v, 0), hurt = s.damage.reduce((sum, [, v]) => sum + v, 0);
  console.log(`\n## ${classId}: ${s.n} runs\n`);
  console.log(`Vitórias ${pct(s.wins, s.n)} · passou do mini-boss ${pct(s.past5, s.n)}, do andar 10 ${pct(s.past10, s.n)} · andar mediano ${s.floorMedian}, ` +
    `médio ${s.floorMean.toFixed(2)} · tempo médio ${clock(s.timeMean)}, vitória ${clock(s.winTime)} · sem fim ${s.limit}\n`);
  console.log(table(["andar", "chegaram", "morrem nele", "tempo", "dano recebido (vidas)"], s.byFloor.map((f) =>
    [f.floor, f.reached, f.reached ? pct(f.died, f.reached) : "-", clock(f.time), f.damage.toFixed(2)])));
  console.log("\nGolpe fatal: " + s.killers.slice(0, 8).map(([k, v]) => `${k} ${pct(v, deaths)}`).join(", "));
  console.log("Dano total: " + s.damage.slice(0, 8).map(([k, v]) => `${k} ${pct(v, hurt)}`).join(", "));
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => { const i = args.indexOf("--" + name); return i < 0 ? fallback : args[i + 1]; };
  const runs = Number(opt("runs", 1000)), firstSeed = Number(opt("seed", 1)), skill = opt("skill", "medio");
  const classes = opt("classes", "swordsman,mage,archer,fighter").split(",");
  const workers = Number(opt("workers", Math.max(1, Math.floor(availableParallelism() / 2))));
  const options = { difficulty: Number(opt("difficulty", 0)), meta: opt("meta", undefined) };
  const variantFile = opt("variant", null);
  const variant = variantFile ? JSON.parse(readFileSync(variantFile, "utf8")) : [];
  const dir = mkdtempSync(join(tmpdir(), "rf2-sim-"));
  try {
    const file = await bundle(variant, dir);
    const jobs = [];
    for (const classId of classes) for (let i = 0; i < runs; i += 20) {
      jobs.push({ classId, skill, seeds: Array.from({ length: Math.min(20, runs - i) }, (_, k) => firstSeed + i + k) });
    }
    const finished = await runAll(file, jobs, workers, options);
    const data = {};
    for (const classId of classes) {
      const results = finished.filter((j) => j.classId === classId).flatMap((j) => j.results).sort((a, b) => a.seed - b.seed);
      data[classId] = summarize(results);
      print(classId, data[classId]);
    }
    const out = opt("out", null);
    if (out) {
      mkdirSync(dirname(resolve(out)), { recursive: true });
      writeFileSync(out, JSON.stringify({ runs, firstSeed, skill, ...options, variant, classes: data }, null, 1) + "\n");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (!isMainThread) {
  const { simulateRun } = await import(workerData.bundle);
  parentPort.on("message", (job) => {
    parentPort.postMessage({ ...job, results: job.seeds.map((s) => simulateRun(s, job.classId, job.skill, workerData.options)) });
  });
} else {
  await main();
}
