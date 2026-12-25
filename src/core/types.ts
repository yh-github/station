/** Level data and game state. Pure data: no DOM, no behaviour. */

export type Dir = 'up' | 'down' | 'left' | 'right';

/** Index into the palette. The core only ever compares colours for equality. */
export type Color = number;

export interface Bus {
  /** Cell of the front of the bus; the body extends backwards from it. */
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  /** Length in cells, which is also the number of seats. */
  readonly len: number;
  readonly color: Color;
  /** A shared bus keeps its rear floor(len / 2) seats for this second colour. */
  readonly color2?: Color;
}

/** Bollards block a cell while up. All of them flip after every move. */
export interface Gate {
  readonly x: number;
  readonly y: number;
  readonly open: boolean;
}

export interface Level {
  /** Stable forever: saved progress refers to it. */
  readonly id: string;
  readonly name: string;
  /** The one idea of the level. For designers; it gives the solution away. */
  readonly thesis?: string;
  /** One-line onboarding text, only on teaching levels. */
  readonly tip?: string;
  readonly teaching?: boolean;
  readonly cols: number;
  readonly rows: number;
  readonly stops: number;
  readonly buses: readonly Bus[];
  /** Groups of passengers on the carousel, one per tile; EMPTY for none. The gate passes the
   *  tiles in this order. Even tiles are refilled from the left queue, odd ones from the right. */
  readonly ring: readonly Color[];
  /** Waiting groups, first to enter first. */
  readonly left: readonly Color[];
  readonly right: readonly Color[];
  /** Pairs of buses that leave together. */
  readonly links?: readonly (readonly [number, number])[];
  readonly gates?: readonly Gate[];
}

export const EMPTY = -1;

/** A group of passengers: its index in ring, then left, then right. */
export type Group = number;

export interface ParkedBus {
  readonly bus: number;
  /** Free seats for the bus's first and second colour. One seat holds one group. */
  readonly left: readonly [number, number];
}

/**
 * A calm moment: nobody on the carousel can board and no tile can be refilled.
 * The carousel may turn for as long as the player likes without changing this.
 */
export interface State {
  /** Bit i is set once bus i has left the lot. */
  readonly gone: number;
  /** Moves made. Bollards depend on whether it is odd. */
  readonly turn: number;
  /** The group on each tile, or EMPTY. */
  readonly ring: readonly Group[];
  /** How many groups have entered from each queue. */
  readonly fromLeft: number;
  readonly fromRight: number;
  /** Buses at the stops, in order of arrival. */
  readonly parked: readonly ParkedBus[];
}

/** What happens after doors open, stamped with the number of tiles that have passed the gate since. */
export type GameEvent = { readonly tick: number } & (
  | { readonly type: 'boarded'; readonly tile: number; readonly group: Group; readonly bus: number }
  | { readonly type: 'entered'; readonly tile: number; readonly group: Group; readonly side: 'left' | 'right' }
  | { readonly type: 'busDeparted'; readonly bus: number }
);

export type Status = 'playing' | 'won' | 'stuck';
