/** Game speed in percent. At 100 the carousel moves one tile every TICK_MS. */
export const SPEED = { min: 40, max: 140, step: 5, default: 80 } as const;

const KEY = 'station.speed';

/** Anything unusable counts as never having chosen. */
export function parseSpeed(text: string | null): number {
  const speed = Number(text ?? NaN);
  return speed >= SPEED.min && speed <= SPEED.max ? speed : SPEED.default;
}

export function loadSpeed(): number {
  try { return parseSpeed(localStorage.getItem(KEY)); } catch { return SPEED.default; }
}

/** The default is not stored, so players who never chose follow it when it changes. */
export function saveSpeed(speed: number): void {
  try {
    if (speed === SPEED.default) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(speed));
  } catch { /* private mode: applies until the page closes */ }
}
