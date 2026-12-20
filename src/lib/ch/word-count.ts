// RR-485 · one definition of a word for every counter on the site (the Goethe #38 rule, as in AlmiDutch RR-456): a word is
// a whitespace-separated piece with a letter or a digit in it, so a lone dash or a smiley is not a word.
const IS_WORD = /[\p{L}\p{N}]/u;
const realWords = (text: string) => text.split(/\s+/).filter((t) => IS_WORD.test(t));

export function countWords(text: string): number {
  return realWords(text).length;
}

/** The AI feedback floor: at least this many characters of real words (dashes, dots and extra spaces do not count). */
export const MIN_GRADE_CHARS = 20;

/** Characters of the real words, joined by one space: what the AI floor measures. */
export function gradableLength(text: string): number {
  return realWords(text).join(" ").length;
}
