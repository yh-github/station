import type { Level } from '../core/types.ts';
import campaign from './campaign.json' with { type: 'json' };

export const LEVELS = campaign as Level[];

const SIZE = 12;
export const CHAPTERS = ['First departures', 'Chained buses', 'Bollards', 'Two-colour buses', 'Grand station']
  .map((name, i) => ({ name, from: i * SIZE, to: (i + 1) * SIZE }));
