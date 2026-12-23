// What the drawn shop owner says, and when.
const line = (phrase: number, start: number, ...parts: [text: string, seconds: number][]) => { let t = start; return parts.map(([text, long]) => ({ text, start: t, end: t += long, phrase })); };
export const WORDS = [
  ...line(1, 0.1, ["Hello", 0.35], ["and", 0.15], ["welcome", 0.5]),
  ...line(2, 1.15, ["to", 0.15], ["our", 0.2], ["shop", 0.5]),
  ...line(3, 2.45, ["This", 0.2], ["is", 0.15], ["our", 0.2], ["new", 0.3], ["collection", 0.7]),
  ...line(4, 4.55, ["in", 0.15], ["many", 0.3], ["colours", 0.5]),
  ...line(5, 5.7, ["and", 0.15], ["very", 0.3], ["good", 0.3], ["quality", 0.55]),
  ...line(6, 7.8, ["Come", 0.25], ["and", 0.15], ["visit", 0.35], ["us", 0.2], ["today", 0.5]),
];
/** While the shop owner holds the product up. */
export const HOLDS = { start: 2.35, end: 4.35 };
/** Where the drawn face is, as parts of the picture. */
export const FACE = { x: 0.5, y: 0.363, w: 0.33, h: 0.25 };
