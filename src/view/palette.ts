/** Every colour has its own symbol, so the game never depends on colour vision.
 *  None of them looks like an arrow: arrows mean direction. */
export const PALETTE = [
  { name: 'Red', fill: '#ef5350', symbol: 'M-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0Z' }, // circle
  { name: 'Blue', fill: '#4a90f0', symbol: 'M-4.6-4.6H4.6V4.6H-4.6Z' }, // square
  { name: 'Yellow', fill: '#f6c62f', symbol: 'M0-7L1.9-2.5L6.7-2.2L3 .9L4.2 5.7L0 3.1L-4.2 5.7L-3 .9L-6.7-2.2L-1.9-2.5Z' }, // star
  { name: 'Green', fill: '#3dbb74', symbol: 'M-2-6H2V-2H6V2H2V6H-2V2H-6V-2H-2Z' }, // cross
  { name: 'Purple', fill: '#b57bee', symbol: 'M0-6.5L6.5 0L0 6.5L-6.5 0Z' }, // diamond
] as const;
