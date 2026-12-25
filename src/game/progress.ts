import type { Move } from '../core/solver.ts';

/** Progress saved on this device. Playing must work when storage does not. */
export interface Progress {
  readonly version: 2;
  /** Level being played, and the moves made in it so far. */
  current: string | null;
  moves: Move[];
  solved: string[];
  /** Solved without being shown a trap or a move. */
  unaided: string[];
  /** Whether the attempt in progress has had such a hint. */
  aided: boolean;
}

const KEY = 'station.progress';
const fresh = (): Progress => ({ version: 2, current: null, moves: [], solved: [], unaided: [], aided: false });

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string') : []);

/** Accepts anything, including saves from before a field existed. Version 1 was the prototype
 *  without the carousel; its levels are gone, so it is not migrated. */
export function parseProgress(text: string | null): Progress {
  try {
    const p = JSON.parse(text ?? 'null') as Partial<Progress> | null;
    if (p?.version !== 2) return fresh();
    return {
      version: 2,
      current: typeof p.current === 'string' ? p.current : null,
      moves: Array.isArray(p.moves) ? p.moves : [],
      solved: strings(p.solved),
      unaided: strings(p.unaided),
      aided: p.aided === true,
    };
  } catch {
    return fresh();
  }
}

export function loadProgress(): Progress {
  try { return parseProgress(localStorage.getItem(KEY)); } catch { return fresh(); }
}

export function saveProgress(p: Progress): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: play on, unsaved */ }
}
