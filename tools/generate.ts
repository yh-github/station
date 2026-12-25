/** Searches for the levels in tools/campaign.ts and writes src/levels/campaign.json.
 *  Usage: npm run generate -- [--seed n] [--tries n] [--polish] ["Level Name" ...]
 *  With names, only those levels are replaced. With --polish, only levels that miss
 *  their brief are searched again, and replaced only by something better. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { compile } from '../src/core/rules.ts';
import { Solver } from '../src/core/solver.ts';
import type { Level } from '../src/core/types.ts';
import { CHAPTER_SIZE, PLAN } from './campaign.ts';
import { judge, meetsBrief, search, type Found } from './search.ts';

const FILE = new URL('../src/levels/campaign.json', import.meta.url);
const idOf = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-');

if (isMainThread) {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { polish: { type: 'boolean' }, seed: { type: 'string', default: '1' }, tries: { type: 'string', default: '2500' } } });
  const unknown = positionals.filter((n) => !PLAN.some((p) => p.name === n));
  if (unknown.length) throw new Error(`Not in the campaign: ${unknown}`);
  const old = new Map((existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) as Level[] : []).map((l) => [l.id, l]));
  const levels = PLAN.map((p) => old.get(idOf(p.name)));
  const current = PLAN.map((p, i) => (values.polish && levels[i] ? judge(levels[i], p) : null));
  const queue = PLAN.flatMap((p, i) => {
    if (values.polish && current[i] && meetsBrief(current[i], p)) return [];
    return !positionals.length || positionals.includes(p.name) ? [i] : [];
  });

  const work = async () => {
    const worker = new Worker(new URL(import.meta.url));
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      const plan = PLAN[i]!;
      const found = await new Promise<Found | null>((resolve, reject) => {
        worker.once('message', resolve).once('error', reject);
        worker.postMessage([i, Number(values.seed) * 1000 + i, Number(values.tries)]);
      });
      worker.removeAllListeners('error');
      if (!found) { console.log(`${i + 1} ${plan.name}: nothing usable; loosen the recipe or raise --tries`); continue; }
      const { level, metrics: m, mechanic, loss } = found;
      if ((current[i]?.loss ?? Infinity) <= loss) { console.log(`${i + 1} ${plan.name}: kept`); continue; }
      levels[i] = { ...level, id: idOf(plan.name), name: plan.name, ...(plan.tip && { tip: plan.tip, teaching: true }) };
      console.log(`${String(i + 1).padStart(2)} ${plan.name.padEnd(22)} ${plan.flavour.padEnd(6)} want ${plan.target.toFixed(1).padStart(4)}` +
        ` got ${m.difficulty.toFixed(1).padStart(4)}  instinct ${m.instinctWin.toFixed(2)} surprises ${m.surprises} lure depth ${m.lureDepth.toFixed(1)} timings ${m.timings} window ${m.window}` +
        ` mechanic ${mechanic.toFixed(1)} loss ${loss.toFixed(1)}`);
    }
    await worker.terminate();
  };
  await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(1, availableParallelism() - 2)) }, work));
  // Within a chapter, teaching levels come first and the rest climb by measured difficulty.
  const difficulty = new Map(levels.flatMap((l) => (l ? [[l.id, new Solver(compile(l)).metrics().difficulty]] : [])));
  const chapter = (l: Level) => Math.floor(PLAN.findIndex((p) => idOf(p.name) === l.id) / CHAPTER_SIZE);
  const found = levels.filter((l) => l !== undefined).sort((a, b) => chapter(a) - chapter(b) ||
    Number(b.teaching ?? false) - Number(a.teaching ?? false) || difficulty.get(a.id)! - difficulty.get(b.id)!);
  writeFileSync(FILE, `[\n${found.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
  if (found.length < PLAN.length) process.exitCode = 1;
} else {
  parentPort!.on('message', ([i, seed, tries]: [number, number, number]) =>
    parentPort!.postMessage(search(PLAN[i]!, seed, tries)));
}
