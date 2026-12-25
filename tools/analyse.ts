/** Prints each level with its solver metrics. Usage: npm run analyse [-- file.json] */
import { readFileSync } from 'node:fs';
import { busCells, compile } from '../src/core/rules.ts';
import { Solver } from '../src/core/solver.ts';
import type { Level } from '../src/core/types.ts';

const COLORS = 'RBYGP';
const ARROW = { up: '^', down: 'v', left: '<', right: '>' };
const file = process.argv[2] ?? new URL('../src/levels/campaign.json', import.meta.url);
const levels = JSON.parse(readFileSync(file, 'utf8')) as Level[];

const crowd = (colors: readonly number[]) => colors.map((c) => COLORS[c] ?? '.').join('');

levels.forEach((level, n) => {
  const grid = Array.from({ length: level.rows }, () => Array<string>(level.cols).fill(' . '));
  level.buses.forEach((bus, i) => busCells(bus).forEach(([x, y], k) => {
    grid[y]![x] = COLORS[k >= bus.len - (bus.color2 === undefined ? 0 : Math.floor(bus.len / 2)) ? bus.color2! : bus.color]! + i.toString(36) + (k ? ' ' : ARROW[bus.dir]);
  }));
  level.gates?.forEach((g) => { grid[g.y]![g.x] = g.open ? ' + ' : ' - '; });
  const solver = new Solver(compile(level));
  const m = solver.metrics();
  console.log(`\n#${n + 1} ${level.id} ${level.name}  stops ${level.stops}  ring ${crowd(level.ring)}  left ${crowd(level.left)}  right ${crowd(level.right)}`);
  console.log(grid.map((r) => '  ' + r.join('')).join('\n'));
  console.log(`  links ${JSON.stringify(level.links ?? [])}  difficulty ${m.difficulty.toFixed(1)}  random ${m.randomWin.toFixed(5)}` +
    `  instinct ${m.instinctWin.toFixed(3)}  surprises ${m.surprises}  opening lure ${m.openingLure}  lure depth ${m.lureDepth.toFixed(1)}` +
    `  timings ${m.timings}  window ${m.window}  states ${m.states}  solution ${solver.solution()?.map((s) => `${s.bus.toString(36)}@${s.first}`).join(' ')}`);
});
