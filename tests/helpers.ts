import type { Bus, Level } from '../src/core/types.ts';
import { seeded } from '../src/core/random.ts';
import { randomLevel } from '../tools/build.ts';

export const level = (buses: Bus[], crowd: Pick<Level, 'ring' | 'left' | 'right'>, stops = 2): Level =>
  ({ id: 't', name: 't', cols: 6, rows: 6, stops, buses, ...crowd });

export function* randomLevels(count: number, seed: number, busCount = 6): Generator<Level> {
  const rnd = seeded(seed);
  while (count > 0) {
    const l = randomLevel(rnd, { buses: busCount, colors: 3, stops: 2 + rnd(2), tiles: 4, links: rnd(2), gates: rnd(3), shared: rnd(3) });
    if (l) { count--; yield l; }
  }
}
