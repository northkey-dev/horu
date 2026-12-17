// Splits shared text into the sentences worth mining: what an iOS Shortcut sends from the Share sheet.

const JAPANESE = /[぀-ヿ㐀-鿿]/;

/** Sentences of a text, split after 。！？ and at line breaks; only those with Japanese, at most `max`, each cut at 400 characters. */
export function splitSentences(text: string, max = 30): string[] {
  const parts = text
    .replace(/\r/g, '')
    .split(/\n+/)
    .flatMap((line) => line.match(/[^。！？!?]+[。！？!?]*[」』）)]*/g) ?? []);
  return parts
    .map((p) => p.trim().slice(0, 400))
    .filter((p) => p && JAPANESE.test(p))
    .slice(0, max);
}

/** Where the sentence that contains [start, end) of a text begins and ends; a closing bracket stays with its sentence. */
export function sentenceRange(text: string, start: number, end: number): { from: number; to: number } {
  let from = 0;
  for (const m of text.matchAll(/[。！？!?]+[」』）)]*|\n+/g)) {
    const i = m.index + m[0].length;
    if (i <= start) from = i;
    else if (i >= end) return { from, to: i };
  }
  return { from, to: text.length };
}

/** The sentence around [start, end), with up to two sentences before it as context. */
export function sentenceAround(text: string, start: number, end: number): { text: string; context: string[] } {
  const { from, to } = sentenceRange(text, start, end);
  return { text: text.slice(from, to).trim(), context: splitSentences(text.slice(0, from), Infinity).slice(-2) };
}
