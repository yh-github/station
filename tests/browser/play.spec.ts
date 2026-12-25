import { expect, test, type Page } from '@playwright/test';
import { apply, compile, legalMoves, refusal } from '../../src/core/rules.ts';
import { Solver, type Move } from '../../src/core/solver.ts';
import { DRIVE } from '../../src/game/session.ts';
import { CHAPTERS, LEVELS } from '../../src/levels/index.ts';

const FAST = '/?speed=20';
const solverOf = (i: number) => new Solver(compile(LEVELS[i]!));
const save = (page: Page, level: number, moves: Move[] = []) =>
  page.addInitScript(([current, m]) => {
    if (!localStorage.getItem('station.progress')) {
      localStorage.setItem('station.progress', JSON.stringify({ version: 2, current, moves: m, solved: [] }));
    }
  }, [LEVELS[level]!.id, moves] as const);
const bus = (page: Page, i: number) => page.locator(`[data-bus="${i}"]`);
const tap = (page: Page, i: number) => bus(page, i).tap({ force: true });
/** Hint is unavailable exactly while people are boarding. */
const rest = (page: Page) => expect(page.locator('#hint:disabled')).toHaveCount(0, { timeout: 15_000 });
/** Sends a bus so that its doors open when tile `first` is at the gate. */
async function send(page: Page, { bus: index, first }: Move, tiles: number) {
  await rest(page);
  await page.evaluate(([i, gate]) => new Promise<void>((done) => {
    const canvas = document.querySelector('canvas')!;
    const look = () => {
      if (Number(canvas.dataset.gate) !== gate) return void requestAnimationFrame(look);
      document.querySelector(`[data-bus="${i}"]`)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      requestAnimationFrame(() => requestAnimationFrame(() => done())); // let the page show it is busy
    };
    look();
  }), [index, (first - DRIVE + 2 * tiles) % tiles] as const);
}

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

for (const { name, to } of CHAPTERS) {
  test(`solve the last level of "${name}"`, async ({ page }) => {
    const level = LEVELS[to - 1]!;
    await save(page, to - 1);
    await page.goto(FAST);
    for (const move of solverOf(to - 1).solution()!) await send(page, move, level.ring.length);
    await expect(page.getByRole('status')).toContainText('Solved', { timeout: 15_000 });
    await expect(page.locator('.bus[visibility=visible]')).toHaveCount(0);
    if (to < LEVELS.length) {
      await page.locator('#next').tap();
      await expect(page.locator('h1')).toContainText(LEVELS[to]!.name);
    }
  });
}

test('real taps in quick succession all count, and undo takes them back', async ({ page }) => {
  await page.goto('/');
  const p = compile(LEVELS[0]!);
  const first = legalMoves(p, p.start)[0]!;
  const blocked = LEVELS[0]!.buses.findIndex((_, i) => refusal(p, p.start, i)?.reason === 'blocked');
  await tap(page, blocked);
  await expect(page.locator('.bus.warn')).not.toHaveCount(0);
  await expect(page.locator('#undo')).toBeDisabled();
  await tap(page, first);
  await expect(page.locator('.bus.parked')).toHaveCount(1);
  await page.locator('#undo').tap();
  await expect(page.locator('.bus.parked')).toHaveCount(0);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('holding previews and does not commit', async ({ page }) => {
  const i = LEVELS.findIndex((l) => l.gates && !l.links);
  await save(page, i);
  await page.goto('/');
  const target = LEVELS[i]!.buses.findIndex((b) => b.x > 0 && b.y > 0 && b.x < LEVELS[i]!.cols - 1 && b.y < LEVELS[i]!.rows - 1);
  const box = (await bus(page, target).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.locator('.preview rect').first()).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.preview rect')).toHaveCount(0);
  await expect(page.locator('#undo')).toBeDisabled();
});

test('getting stuck offers a rewind to a solvable position', async ({ page }) => {
  const n = 7;
  const solver = solverOf(n);
  const { puzzle } = solver;
  const moves: Move[] = [];
  for (let s = puzzle.start; ; ) {
    const legal = legalMoves(puzzle, s);
    if (!legal.length) break;
    const move = legal.find((m) => !solver.winningMoves(s).includes(m)) ?? legal[0]!;
    moves.push({ bus: move, first: 0 });
    s = apply(puzzle, s, move, 0).state;
  }
  await save(page, n, moves);
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('No bus can leave');
  await page.locator('#hint').tap();
  await expect(page.locator('#hint')).toHaveText('Rewind');
  await page.locator('#hint').tap();
  await expect(page.getByRole('status')).toContainText('can still be solved');
  await expect(page.locator('#hint')).toHaveText('Hint');
});

test('hints escalate and are remembered', async ({ page }) => {
  await page.goto(FAST);
  const status = page.getByRole('status');
  for (let i = 0; i < LEVELS[0]!.buses.length; i++) {
    await rest(page);
    await page.locator('#hint').tap();
    await expect(status).toContainText('Still solvable');
    for (let n = 0; n < 2 && !(await status.textContent())!.startsWith('Send this one'); n++) await page.locator('#hint').tap();
    await page.locator('.bus:has(.marker[visibility=visible])').first().tap({ force: true });
  }
  await expect(status).toContainText('Solved', { timeout: 15_000 });
  await page.locator('#levels').tap();
  await expect(page.locator('#list .solved')).toHaveCount(1);
  await expect(page.locator('#list .unaided')).toHaveCount(0);
});

test('progress survives a reload in the middle of a level', async ({ page }) => {
  await save(page, 5);
  await page.goto(FAST);
  const solution = solverOf(5).solution()!;
  const tiles = LEVELS[5]!.ring.length;
  for (const move of solution.slice(0, 2)) await send(page, move, tiles);
  await rest(page);
  await page.reload();
  for (const move of solution.slice(2)) await send(page, move, tiles);
  await expect(page.getByRole('status')).toContainText('Solved', { timeout: 15_000 });
  await page.locator('#levels').tap();
  await expect(page.locator('#list .unaided')).toHaveCount(1);
});

test('the speed setting changes the carousel at once and is remembered', async ({ page }) => {
  await page.goto('/');
  const slider = page.locator('#speed');
  /** Milliseconds between two turns of the carousel. */
  const turn = () => page.evaluate(() => new Promise<number>((done) => {
    const canvas = document.querySelector('canvas')!;
    const turns: number[] = [];
    let gate = canvas.dataset.gate;
    const look = (now: number) => {
      if (canvas.dataset.gate !== gate) { gate = canvas.dataset.gate; turns.push(now); }
      if (turns.length === 2) done(turns[1]! - turns[0]!); else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }));
  await page.locator('#settings').tap();
  await slider.fill('40');
  await expect(page.locator('#speed-value')).toHaveText('40%');
  expect(await turn()).toBeGreaterThan(1300); // 1500 expected
  await slider.fill('120');
  expect(await turn()).toBeLessThan(700); // 500 expected
  await page.screenshot({ path: test.info().outputPath('settings.png') });
  await page.locator('#settings-close').tap();
  await page.reload();
  await expect(slider).toHaveValue('120');
  await page.locator('#settings').tap();
  await page.locator('#speed-reset').tap();
  await expect(slider).toHaveValue('80');
  await page.reload();
  await expect(slider).toHaveValue('80');
});

test('every lot fits the screen with thumb-sized buses', async ({ page }) => {
  const size = page.viewportSize()!;
  await save(page, 56);
  await page.goto('/');
  for (let i = 0; i < LEVELS[56]!.buses.length; i++) {
    const box = (await bus(page, i).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(45);
    expect(box.y + box.height).toBeLessThan(size.height);
  }
  for (const id of ['#undo', '#restart', '#hint']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
});

test('works offline once opened, and can be installed', async ({ page, context }) => {
  await page.goto('/');
  const manifest = await page.locator('link[rel=manifest]').getAttribute('href');
  const { icons, display } = await (await page.request.get(manifest!)).json();
  expect(display).toBe('standalone');
  for (const icon of icons) expect((await page.request.get(icon.src)).headers()['content-type']).toBe('image/png');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await tap(page, legalMoves(compile(LEVELS[0]!), compile(LEVELS[0]!).start)[0]!);
  await expect(page.locator('.bus.parked')).toHaveCount(1);
});
