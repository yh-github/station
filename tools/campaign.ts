import type { Recipe } from './build.ts';
import type { Flavour, Slot } from './search.ts';

/** The campaign's design: what each level should be, before the search finds it. */
export interface Plan extends Slot { readonly name: string; readonly tip?: string }

interface Chapter {
  readonly names: readonly string[];
  /** Teaching levels open the chapter; the search only has to make them small and gentle. */
  readonly teach: readonly { tip: string; recipe: Recipe; target: number; flavour?: Flavour }[];
  /** Difficulty of the first and last riddle. Each chapter starts below the previous peak. */
  readonly climb: readonly [number, number];
  readonly extras: Recipe extends infer R ? Partial<R> : never;
  /** Hand-drawn lots, by position in the chapter. */
  readonly drawn: Readonly<Record<number, Recipe>>;
}

const CHAPTERS: Chapter[] = [
  {
    names: ['First Out', 'Two Stops', 'After You', 'Wrong Turn', 'Four Lanes', 'Hold the Door', 'Early Bird',
      'Rush Hour', 'Roundabout', 'Second Thoughts', 'Shunting Yard', 'Last Bus Home'],
    teach: [
      { tip: 'Tap a bus to send it out. Its road must be clear.', target: 0, recipe: { cols: 4, rows: 4, buses: 3, colors: 2, stops: 2, tiles: 6 } },
      { tip: 'People board as they come round. Mind the stops.', target: 0.7, recipe: { cols: 5, rows: 4, buses: 5, colors: 3, stops: 2, tiles: 4 } },
      { tip: 'A bus takes whoever comes round next. Timing can matter.', target: 1.4, flavour: 'timing', recipe: { cols: 5, rows: 5, buses: 5, colors: 3, stops: 2, tiles: 6 } },
      { tip: 'Light tiles refill from the left, dark from the right.', target: 2, flavour: 'timing', recipe: { cols: 5, rows: 5, buses: 6, colors: 4, stops: 2, tiles: 6 } },
    ],
    climb: [2.7, 7],
    extras: {},
    drawn: {
      4: { buses: 9, colors: 4, stops: 3, tiles: 4, lot: `
        a a a>b b b>
        c c>d d>e e>
        f f f>g g g>
        h h>. i i i>` },
      8: { buses: 9, colors: 4, stops: 3, tiles: 4, lot: `
        . a a a>. b
        c^. d^. . b
        c . d e e>bv
        c f<f . g .
        . . . . gv.
        i i>. . j j>` },
    },
  },
  {
    names: ['Coupled', 'Plus One', 'Package Deal', 'Better Half', 'Caravan', 'Tandem', 'Strings Attached',
      'Double Booking', 'Mirror Mirror', 'Joined at the Bumper', 'Chain Reaction', 'Weakest Link'],
    teach: [{ tip: 'Chained buses leave together and need two stops.', target: 1, recipe: { cols: 5, rows: 5, buses: 5, colors: 3, stops: 2, tiles: 4, links: 1 } }],
    climb: [2.5, 7.6],
    extras: { links: 1 },
    drawn: {
      4: { buses: 9, colors: 4, stops: 3, tiles: 6, links: 2, lot: `
        a<a b<b c<c
        d<d d e<e e
        . f<f g<g .
        h<h h i<i i ` },
      8: { buses: 12, colors: 5, stops: 3, tiles: 6, links: 2, lot: `
        a^b<b c c>d^
        a . . . . d
        e<e f^g^h h>
        . . f g . .
        i^j<j k k>l^
        i . . . . l ` },
    },
  },
  {
    names: ['Ups and Downs', 'Odd One Out', 'Even Keel', 'Mind the Gap', 'Checkpoint', 'Off Beat', 'Borrowed Time',
      'Every Other', 'Toll Road', 'Out of Step', 'Wait for It', 'Perfect Timing'],
    teach: [{ tip: 'Bollards rise and fall after every move.', target: 1, recipe: { cols: 5, rows: 5, buses: 4, colors: 3, stops: 2, tiles: 4, gates: 1 } }],
    climb: [3, 8.2],
    extras: { gates: 2 },
    drawn: {
      4: { buses: 9, colors: 4, stops: 3, tiles: 6, lot: `
        a b c d e f
        avb cvd evf
        . bv. dv. fv
        + - + - + -
        g<g . h h>.
        . i i i>. . ` },
      8: { buses: 9, colors: 4, stops: 3, tiles: 4, lot: `
        a a a>+ b b>
        c c>. - d d>
        . e e>+ f f>
        g g g>- . .
        h h>. + i i>` },
    },
  },
  {
    names: ['Room for Two', 'Odd Couple', 'Split Fare', 'Full Moon', 'Pinwheel', 'Half Empty', 'Mixed Company',
      'Waiting on a Friend', 'Rank and File', 'Two Minds', 'Common Ground', 'Standing Room Only'],
    teach: [{ tip: 'A two-colour bus waits for both colours.', target: 1, recipe: { cols: 5, rows: 5, buses: 4, colors: 3, stops: 2, tiles: 4, shared: 1 } }],
    climb: [3.5, 8.8],
    extras: { shared: 3 },
    drawn: {
      4: { buses: 8, colors: 4, stops: 3, tiles: 4, shared: 3, lot: `
        . a a a>. b
        . . . . . b
        . . d d>. bv
        c^e<e . f^.
        c h h>. f .
        c . . g<g g ` },
      8: { buses: 8, colors: 5, stops: 3, tiles: 4, shared: 3, lot: `
        a^b^c^d^
        a b c d
        g^b i^d
        g h^i j^
        . h . j ` },
    },
  },
  {
    names: ['Interchange', 'Cross Purposes', 'Tangled Lines', 'Domino Theory', 'Crossroads', 'House of Cards', 'Night Shift',
      'Loose Ends', 'Grand Concourse', 'Best Laid Plans', 'The Long Game', 'End of the Line'],
    teach: [],
    climb: [4.2, 9.6],
    extras: {},
    drawn: {
      4: { buses: 8, colors: 4, stops: 3, tiles: 6, links: 1, shared: 2, lot: `
        . . a^b . .
        . . a bv. .
        c c>+ . d d>
        e<e . - f<f
        . . g^h . .
        . . g hv. .` },
      8: { buses: 11, colors: 5, stops: 3, tiles: 6, links: 1, shared: 2, lot: `
        a^b<b c c>d^
        a . + - . d
        e e>f^g^h h>
        . - f g + .
        i<i j<j k k>` },
    },
  },
];
export const CHAPTER_SIZE = 12;

const FLAVOURS: Flavour[] = ['lure', 'garden', 'timing', 'needle'];
/** The last chapter mixes the mechanics in pairs. */
const MIXES: Partial<Recipe>[] = [{ links: 1, gates: 2 }, { gates: 2, shared: 2 }, { links: 1, shared: 2 }];

export const PLAN: Plan[] = CHAPTERS.flatMap((chapter, c) => chapter.names.map((name, i): Plan => {
  const teach = chapter.teach[i];
  if (teach) return { name, tip: teach.tip, target: teach.target, flavour: teach.flavour ?? 'lure', ...teach.recipe };
  const first = chapter.teach.length;
  const t = (i - first) / (CHAPTER_SIZE - 1 - first);
  const target = chapter.climb[0] + t * (chapter.climb[1] - chapter.climb[0]);
  const flavour = FLAVOURS[(i + c) % 4]!;
  const drawn = chapter.drawn[i];
  if (drawn) return { name, target, flavour, ...drawn };
  // Alternate roomy lots with small, tight ones: few buses, but only two stops.
  const tight = i % 3 === 0 && t < 0.7;
  const extras = c === 4 ? MIXES[i % 3]! : chapter.extras;
  const more = t > 0.6 && c < 4 ? Object.fromEntries(Object.entries(extras).map(([k, n]) => [k, (n as number) + 1])) : extras;
  return {
    name, target, flavour,
    cols: tight || t < 0.3 ? 5 : 6, rows: tight || t < 0.3 ? 5 : 6,
    buses: tight ? 7 + Math.round(t * 2) : 6 + Math.round(t * 4) + (c === 4 && t < 0.5 ? 1 : 0),
    colors: t < 0.2 ? 3 : t < 0.65 ? 4 : 5,
    stops: tight || t < 0.15 ? 2 : 3,
    tiles: tight || t < 0.35 ? 4 : i % 2 || t < 0.6 ? 6 : 8,
    clump: 1 + (i % 3),
    ...more,
  };
}));
