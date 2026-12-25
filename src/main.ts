import { loadProgress, saveProgress } from './game/progress.ts';
import { Session } from './game/session.ts';
import { loadSpeed, saveSpeed, SPEED } from './game/settings.ts';
import type { Move } from './core/solver.ts';
import type { Level } from './core/types.ts';
import { CHAPTERS, LEVELS } from './levels/index.ts';
import { offerInstall } from './install.ts';
import { Board } from './view/board.ts';
import { TICK_MS } from './view/layout.ts';
import './style.css';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [stage, title, message, undo, restart, hint, next, menu, list] = [
  $('stage'), $('title'), $('message'), $<HTMLButtonElement>('undo'), $<HTMLButtonElement>('restart'), $<HTMLButtonElement>('hint'),
  $<HTMLButtonElement>('next'), $<HTMLDialogElement>('menu'), $('list')];

const progress = loadProgress();
let index = 0;
let session: Session;
let board: Board;
/** Moves the hint button will take back, while it offers to. */
let rewind = 0;
/** The session version the page last showed. */
let seen = -1;

/** Everything outside the board, derived from the session. */
function refresh(): void {
  seen = session.version;
  const level = LEVELS[index]!;
  const { status } = session;
  if (status === 'won') {
    if (!progress.solved.includes(level.id)) progress.solved.push(level.id);
    if (!progress.aided && !progress.unaided.includes(level.id)) progress.unaided.push(level.id);
  }
  progress.current = level.id;
  progress.moves = session.moves;
  saveProgress(progress);

  const last = index === LEVELS.length - 1;
  title.textContent = `${index + 1}. ${level.name}`;
  document.body.dataset.status = status;
  message.textContent =
    status === 'won' ? (last ? 'Solved. That was the last one.' : 'Solved')
    : status === 'stuck' ? 'No bus can leave. Undo or restart.'
    : session.canUndo ? '' : (level.tip ?? (index < 4 ? 'Hold a bus to see its path.' : ''));
  undo.disabled = restart.disabled = !session.canUndo;
  next.hidden = status !== 'won' || last;
  hint.hidden = status === 'won';
  hint.textContent = 'Hint';
  hint.disabled = session.busy;
  rewind = 0;
}

function open(i: number, moves: readonly Move[] = []): void {
  index = i;
  session = new Session(LEVELS[i]!, moves);
  board = new Board(session);
  board.onTap = (bus) => {
    const no = session.refusal(bus);
    if (!no) session.tap(bus);
    else if (no.reason === 'blocked') board.showBlocked(bus, no.buses, no.gates);
    else if (no.reason === 'noStop') board.showNoStop();
  };
  stage.replaceChildren(board.element);
  refresh();
}

undo.onclick = () => session.undo();
restart.onclick = () => session.restart();
next.onclick = () => { progress.aided = false; open(index + 1); };
hint.onclick = () => {
  if (rewind) {
    while (rewind--) session.undo();
    refresh();
    message.textContent = 'This can still be solved.';
    return;
  }
  const h = session.hint();
  if (!h) return;
  board.clearMarks();
  if (h.kind === 'lost') {
    rewind = h.undo;
    hint.textContent = 'Rewind';
    message.textContent = `Unsolvable from here. ${h.undo === 1 ? 'The last move' : `A move ${h.undo} back`} lost it.`;
  } else if (h.kind === 'solvable') {
    message.textContent = 'Still solvable. Tap again for a clue.';
  } else {
    progress.aided = true;
    saveProgress(progress);
    const group = h.kind === 'move' ? h.group : null;
    board.mark(h.bus, h.kind, group);
    message.textContent = h.kind === 'trap' ? 'Tempting, but this one loses.'
      : group === null ? 'Send this one.' : 'Send this one so the circled group boards first.';
  }
};
function levelButton(level: Level, i: number): HTMLButtonElement {
  const button = document.createElement('button');
  const solved = progress.solved.includes(level.id);
  const unaided = progress.unaided.includes(level.id);
  button.textContent = String(i + 1);
  button.className = unaided ? 'solved unaided' : solved ? 'solved' : '';
  button.setAttribute('aria-label', `Level ${i + 1}, ${level.name}${unaided ? ', solved without clues' : solved ? ', solved' : ''}`);
  if (i === index) button.setAttribute('aria-current', 'true');
  button.onclick = () => {
    menu.close();
    if (i === index && session.status !== 'won') return; // keep the attempt in progress
    progress.aided = false;
    open(i);
  };
  return button;
}
$('levels').onclick = () => {
  list.replaceChildren(...CHAPTERS.map(({ name, from, to }) => {
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = name;
    const grid = document.createElement('div');
    grid.append(...LEVELS.slice(from, to).map((level, i) => levelButton(level, from + i)));
    section.append(heading, grid);
    return section;
  }));
  menu.showModal();
  list.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
};
$('close').onclick = () => menu.close();

const [settings, slider, speedValue, speedReset] = [
  $<HTMLDialogElement>('settings-menu'), $<HTMLInputElement>('speed'), $('speed-value'), $<HTMLButtonElement>('speed-reset')];
let speed = loadSpeed();
function setSpeed(percent: number): void {
  speed = percent;
  slider.value = String(percent);
  slider.setAttribute('aria-valuetext', `${percent}%`);
  speedValue.textContent = `${percent}%`;
  speedReset.disabled = percent === SPEED.default;
  saveSpeed(percent);
}
Object.assign(slider, { min: SPEED.min, max: SPEED.max, step: SPEED.step });
setSpeed(speed);
slider.oninput = () => setSpeed(slider.valueAsNumber);
speedReset.onclick = () => setSpeed(SPEED.default);
$('settings').onclick = () => settings.showModal();
$('settings-close').onclick = () => settings.close();
document.addEventListener('contextmenu', (e) => e.preventDefault());

// The clock. Play pauses with the page, because frames do.
const boost = Number(new URLSearchParams(location.search).get('speed')) || 1; // for tests
let last = performance.now();
let played = 0;
function frame(now: number): void {
  const dt = Math.min(now - last, 100) * boost * speed / 100;
  last = now;
  const ticks = Math.floor((played + dt) / TICK_MS) - Math.floor(played / TICK_MS);
  played += dt;
  for (let i = 0; i < ticks; i++) session.tick();
  board.draw(played, session.clock + (played % TICK_MS) / TICK_MS, dt / 1000);
  if (session.version !== seen) refresh();
  requestAnimationFrame(frame);
}

const saved = LEVELS.findIndex((l) => l.id === progress.current);
open(Math.max(0, saved), saved < 0 ? [] : progress.moves);
offerInstall($<HTMLButtonElement>('install'), $('install-help'));
requestAnimationFrame(frame);
