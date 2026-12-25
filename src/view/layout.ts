import type { Bus } from '../core/types.ts';

/** Everything is placed in these units, on a board 360 wide. */
export const WIDTH = 360;
export const HEIGHT = 540;
/** Height of the part with the crowd and the stops. */
export const STATION = 252;
export const CELL = 46;
/** Room for the largest lot. Smaller lots are centred in it. */
export const LOT = { x: 42, y: 252, cols: 6, rows: 6 };
export const STOP_Y = 204;
export const ROAD_Y = 240;
/** One step of the carousel. */
/** One turn of the carousel at 100% speed. */
export const TICK_MS = 600;

export type Point = readonly [number, number];
export interface Spot { x: number; y: number; angle: number }

/** Length along a polyline to a position and heading (degrees). */
export class Path {
  readonly length: number;
  private readonly points: readonly Point[];
  private readonly at: number[] = [0];

  constructor(points: readonly Point[]) {
    this.points = points;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      this.at.push(this.at[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.length = this.at.at(-1)!;
  }

  point(d: number): Point {
    d = Math.min(Math.max(d, 0), this.length);
    let i = 1;
    while (i < this.points.length - 1 && this.at[i]! < d) i++;
    const [a, b] = [this.points[i - 1]!, this.points[i]!];
    const t = (d - this.at[i - 1]!) / (this.at[i]! - this.at[i - 1]! || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /** `soft` rounds corners by looking this far both ways. */
  spot(d: number, soft: number): Spot {
    const [a, b] = [this.point(d - soft), this.point(d + soft)];
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
  }
}

/** The carousel: a stadium-shaped loop, clockwise, starting at the gate (bottom centre). */
export class Loop {
  readonly tile: number;
  readonly tiles: number;
  readonly cx = WIDTH / 2;
  readonly cy = 118;
  readonly r = 36;
  private readonly straight: number;

  constructor(tiles: number) {
    this.tiles = tiles;
    this.tile = Math.max(52, (2 * Math.PI * this.r + 16) / tiles);
    this.straight = (this.tile * tiles - 2 * Math.PI * this.r) / 2;
  }

  /** `d` is the distance past the gate; `off` moves outwards. */
  spot(d: number, off = 0): Spot {
    const { r, straight: s, cx, cy } = this;
    const total = this.tile * this.tiles;
    const arc = Math.PI * r;
    d = ((d % total) + total) % total;
    const h = s / 2;
    if (d < h) return { x: cx - d, y: cy + r + off, angle: 180 };
    if (d < h + arc) {
      const a = (d - h) / r;
      return { x: cx - h - Math.sin(a) * (r + off), y: cy + Math.cos(a) * (r + off), angle: 180 + (a * 180) / Math.PI };
    }
    if (d < h + arc + s) return { x: cx - h + (d - h - arc), y: cy - r - off, angle: 0 };
    if (d < h + 2 * arc + s) {
      const a = (d - h - arc - s) / r;
      return { x: cx + h + Math.sin(a) * (r + off), y: cy - Math.cos(a) * (r + off), angle: (a * 180) / Math.PI };
    }
    return { x: cx + total - d, y: cy + r + off, angle: 180 };
  }
}

/** A queue, from where it joins the carousel back to its end. */
export function queuePath(loop: Loop, side: 'left' | 'right'): Path {
  const at = side === 'left' ? loop.tiles / 2 - 1 : loop.tiles / 2 + 1;
  const { x, y } = loop.spot(at * loop.tile);
  const m = (v: number) => (side === 'left' ? v : WIDTH - v);
  return new Path([[x, y], [m(60), y], [m(24), y - 28], [m(24), 20], [m(164), 20]]);
}

export const busLength = (bus: Bus) => bus.len * CELL - 6;
export const slotWidth = (stops: number) => Math.min(112, (WIDTH - 16) / stops - 6);
export const slotX = (slot: number, stops: number) => WIDTH / 2 + (slot - (stops - 1) / 2) * (slotWidth(stops) + 6);
