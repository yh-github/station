import type { Session } from '../game/session.ts';
import { EMPTY, type Group } from '../core/types.ts';
import { Loop, queuePath, slotX, STATION, STOP_Y, WIDTH, type Path } from './layout.ts';
import { PALETTE } from './palette.ts';

/** People stand two along and three across. */
const PLACES = [[-5.5, -10], [-5.5, 0], [-5.5, 10], [5.5, -10], [5.5, 0], [5.5, 10]] as const;
const RADIUS = 5.6;
/** Length of queue taken by one group, and distance from the carousel to the first. */
const PITCH = 23;
const HEAD = 33;
const TINT = { left: '#f3f5f7', right: '#8590a0' };
const INK = '#16181c';

interface Person {
  x: number; y: number;
  /** How quickly they catch up with their place. Everyone differs a little. */
  pace: number;
  stride: number;
  hidden: boolean;
}

/** Draws the carousel and queues, and moves every passenger on their own. */
export class Crowd {
  readonly canvas = document.createElement('canvas');
  /** A group to point out, or null. */
  marked: Group | null = null;
  private readonly session: Session;
  private readonly loop: Loop;
  private readonly queues: { left: Path; right: Path };
  private readonly people: Person[][];
  private readonly symbols = PALETTE.map((c) => new Path2D(c.symbol));
  private sprites: HTMLCanvasElement[] = [];
  private scale = 0;

  constructor(session: Session) {
    this.session = session;
    this.loop = new Loop(session.ring.length);
    this.queues = { left: queuePath(this.loop, 'left'), right: queuePath(this.loop, 'right') };
    this.canvas.setAttribute('role', 'img');
    this.people = session.puzzle.colorOf.map((_, g) => PLACES.map((_, i) => {
      const [x, y] = this.place(g, i, 0) ?? [0, 0];
      return { x, y, pace: 8 + Math.random() * 5, stride: Math.random() * 7, hidden: session.aboard.has(g) };
    }));
  }

  /** Where person `i` of a group should be; null once their bus has gone. `time` is in ticks. */
  private place(g: Group, i: number, time: number): readonly [number, number] | null {
    const { session, loop } = this;
    const tile = session.ring.indexOf(g);
    const [along, across] = PLACES[i]!;
    if (tile >= 0) {
      const { x, y } = loop.spot((time - tile) * loop.tile + along, across);
      return [x, y];
    }
    const bus = session.aboard.get(g);
    if (bus !== undefined) {
      const slot = session.stops.indexOf(bus);
      return slot < 0 ? null : [slotX(slot, session.stops.length), STOP_Y - 6];
    }
    const n = session.ring.length;
    const { left } = session.puzzle.level;
    const isLeft = g < n + left.length;
    const nth = isLeft ? g - n - session.fromLeft : g - n - left.length - session.fromRight;
    const s = this.queues[isLeft ? 'left' : 'right'].spot(HEAD + nth * PITCH + along, 9);
    const a = ((s.angle + 90) * Math.PI) / 180;
    return [s.x + Math.cos(a) * across * 0.95, s.y + Math.sin(a) * across * 0.95];
  }

  /** `time` is the clock in ticks, with its fraction; `dt` is seconds of play since the last frame. */
  draw(time: number, dt: number, ticksPerSecond: number): void {
    const ctx = this.prepare();
    if (!ctx) return;
    this.canvas.dataset.gate = String(this.session.clock % this.loop.tiles); // lets tests pick their moment
    this.drawFloor(ctx, time);
    const { colorOf } = this.session.puzzle;
    const riders: Group[] = [];
    this.people.forEach((group, g) => {
      const boarding = this.session.aboard.has(g);
      group.forEach((p, i) => {
        // Aim ahead by the usual lag, so the crowd rides on its tile and not behind it.
        const to = this.place(g, i, time + ticksPerSecond / 10.5);
        if (!boarding) p.hidden = false;
        if (p.hidden) return;
        if (!to) { p.hidden = true; return; }
        const step = 1 - Math.exp(-dt * p.pace);
        const [dx, dy] = [(to[0] - p.x) * step, (to[1] - p.y) * step];
        p.x += dx;
        p.y += dy;
        p.stride += Math.min(Math.hypot(dx, dy) * 0.35, 0.9);
        if (boarding && Math.hypot(to[0] - p.x, to[1] - p.y) < 9) p.hidden = true;
      });
      if (group.some((p) => !p.hidden)) riders.push(g);
    });

    const everyone = riders.flatMap((g) => this.people[g]!.filter((p) => !p.hidden).map((p) => ({ p, sprite: this.sprites[colorOf[g]!]! })));
    everyone.sort((a, b) => a.p.y - b.p.y);
    for (const { p, sprite } of everyone) {
      const hop = Math.abs(Math.sin(p.stride)) * 2;
      ctx.drawImage(sprite, p.x - 8, p.y - 11 - hop, 16, 20);
    }
    for (const g of riders) {
      if (this.session.aboard.has(g)) continue;
      const group = this.people[g]!;
      const x = group.reduce((n, p) => n + p.x, 0) / group.length;
      const y = group.reduce((n, p) => n + p.y, 0) / group.length - 3;
      if (g === this.marked) {
        ctx.beginPath();
        ctx.arc(x, y + 2, 21 + Math.sin(performance.now() / 150) * 2, 0, 7);
        ctx.lineWidth = 4;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = INK;
      ctx.fill(this.symbols[colorOf[g]!]!);
      ctx.restore();
    }
  }

  private drawFloor(ctx: CanvasRenderingContext2D, time: number): void {
    const { loop } = this;
    const band = (width: number, style: string, from: number, to: number, spot: (d: number) => { x: number; y: number }) => {
      ctx.beginPath();
      const steps = Math.ceil(Math.abs(to - from) / 5);
      for (let i = 0; i <= steps; i++) {
        const { x, y } = spot(from + ((to - from) * i) / steps);
        ctx.lineTo(x, y);
      }
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.stroke();
    };
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const side of ['left', 'right'] as const) {
      const path = this.queues[side];
      band(36, '#5a6370', 12, path.length, (d) => path.spot(d, 9));
      band(33, TINT[side], 12, path.length - 1.5, (d) => path.spot(d, 9));
    }
    const lap = loop.tile * loop.tiles;
    band(40, '#5a6370', 0, lap, (d) => loop.spot(d));
    for (let k = 0; k < loop.tiles; k++) {
      const d = (time - k) * loop.tile;
      band(36, k % 2 ? TINT.right : TINT.left, d - loop.tile / 2 + 1, d + loop.tile / 2 - 1, (x) => loop.spot(x));
    }
    // The gate, open towards the stops.
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(loop.cx - 25, loop.cy + loop.r + 17, 50, 4);
    ctx.beginPath();
    ctx.moveTo(loop.cx - 7, loop.cy + loop.r + 22);
    ctx.lineTo(loop.cx + 7, loop.cy + loop.r + 22);
    ctx.lineTo(loop.cx, loop.cy + loop.r + 27);
    ctx.fill();
  }

  /** Describes the crowd for screen readers. */
  describe(): void {
    const { session } = this;
    const { colorOf, level } = session.puzzle;
    const n = session.ring.length;
    const names = (groups: readonly Group[]) => groups.map((g) => (g === EMPTY ? 'empty' : PALETTE[colorOf[g]!]!.name)).join(', ') || 'nobody';
    const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
    this.canvas.setAttribute('aria-label', `Carousel: ${names(session.ring)}. ` +
      `Left queue: ${names(range(n + session.fromLeft, n + level.left.length))}. ` +
      `Right queue: ${names(range(n + level.left.length + session.fromRight, colorOf.length))}.`);
  }

  private prepare(): CanvasRenderingContext2D | null {
    const width = this.canvas.clientWidth;
    if (!width) return null;
    const scale = (width / WIDTH) * Math.min(devicePixelRatio, 3);
    if (scale !== this.scale) {
      this.scale = scale;
      this.canvas.width = Math.round(WIDTH * scale);
      this.canvas.height = Math.round(STATION * scale);
      this.sprites = PALETTE.map((c) => drawPerson(c.fill, scale));
    }
    const ctx = this.canvas.getContext('2d');
    ctx?.setTransform(scale, 0, 0, scale, 0, 0);
    ctx?.clearRect(0, 0, WIDTH, STATION);
    return ctx;
  }
}

/** One little person, drawn once per colour and stamped many times. */
function drawPerson(fill: string, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(16 * scale);
  canvas.height = Math.ceil(20 * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#0003';
  ctx.beginPath(); ctx.ellipse(8, 17.4, 5, 2, 0, 0, 7); ctx.fill();
  const shape = (draw: () => void, dark: boolean) => {
    ctx.beginPath(); draw();
    ctx.fillStyle = fill; ctx.fill();
    if (dark) { ctx.fillStyle = '#0000003d'; ctx.fill(); }
  };
  shape(() => ctx.roundRect(4, 9, 8, 8.5, 3.5), true);
  shape(() => ctx.arc(8, 8, RADIUS, 0, 7), false);
  ctx.strokeStyle = '#00000040'; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.fillStyle = '#ffffff80';
  ctx.beginPath(); ctx.arc(6.2, 5.8, 1.6, 0, 7); ctx.fill();
  return canvas;
}
