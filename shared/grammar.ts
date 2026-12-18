import { escapeHtml } from './furigana.ts';

// Grammar from a sentence: the AI names the patterns in it, the learner picks one, and Horu makes (or extends) a
// card in Anki: one card per pattern, and every sentence that shows it is an example on that card.

export type GrammarPoint = {
  /** The pattern as a textbook lists it, 〜 for the open part: 〜てしまう */
  pattern: string;
  /** The text of the sentence where it shows: 食べちゃった */
  matched: string;
  /** How it is built: V-て + しまう */
  form: string;
  meaning: string;
  explanation: string;
  /** N5 … N1, or "colloquial" for spoken forms no textbook level covers */
  level: string;
};
export type GrammarInput = { sentence: string; context: string[]; source: string };
export type GrammarResult = { translation: string; patterns: GrammarPoint[] };

export const GRAMMAR_SCHEMA = {
  type: 'object',
  properties: {
    translation: { type: 'string', description: 'Natural English translation of the whole sentence' },
    patterns: {
      type: 'array',
      description: 'The grammar patterns worth a flashcard, at most four, or an empty list',
      items: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'The pattern in textbook notation with 〜 for the open part, e.g. 〜てしまう' },
          matched: { type: 'string', description: 'The exact text of the sentence where the pattern shows' },
          form: { type: 'string', description: 'How it is built, e.g. V-て + しまう' },
          meaning: { type: 'string', description: 'Short English meaning' },
          explanation: { type: 'string', description: '1-2 sentences, at most 40 words' },
          level: { type: 'string', description: 'N5, N4, N3, N2, N1 or colloquial' },
        },
        required: ['pattern', 'matched', 'form', 'meaning', 'explanation', 'level'],
        additionalProperties: false,
      },
    },
  },
  required: ['translation', 'patterns'],
  additionalProperties: false,
};

export function grammarPrompt(input: GrammarInput, profile: string): string {
  return [
    'You pick the grammar points of a Japanese sentence for a learner\'s flashcards.',
    '',
    `Learner: ${profile.trim()}`,
    `Source: ${input.source}`,
    input.context.length ? `Surrounding lines:\n${input.context.map((l) => `  ${l}`).join('\n')}` : '',
    `Sentence: ${input.sentence}`,
    '',
    'Return JSON with:',
    '- translation: natural English translation of the sentence (use the context, keep the tone)',
    '- patterns: 0 to 4 grammar patterns of the sentence that are worth a flashcard for this learner. Skip everything an',
    '  N5 learner knows (です/ます, the particles は が を に で, 〜から, the plain past, the て form) unless it is used in an unusual way. Prefer patterns above',
    '  the learner\'s level, contracted or casual speech (〜ちゃう, 〜じゃん, 〜てる, 〜やがる), sentence endings and role',
    '  language. One entry per pattern, each with:',
    '  - pattern: the pattern as a textbook lists it, with 〜 for the open part, for example 〜てしまう, 〜ばかりだ,',
    '    〜わけにはいかない. Always the same notation for the same pattern, so the same pattern gets the same card.',
    '  - matched: the exact text of the sentence where the pattern shows (a substring), for example 食べちゃった',
    '  - form: how it is built, short, for example "V-て + しまう"',
    '  - meaning: short English meaning, at most 10 words',
    '  - explanation: 1-2 English sentences, at most 40 words: use and nuance; for a casual form, the textbook form it',
    '    comes from. Plain text, no markdown.',
    '  - level: N5, N4, N3, N2 or N1 (the JLPT level of the pattern), or "colloquial" for spoken forms no textbook level covers',
    '',
    'Write complete, well-formed English sentences regardless of any other style preferences.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** Reads the answer, which may wrap the JSON in prose or a code block. Entries without a pattern or meaning are dropped. */
export function parseGrammar(text: string): GrammarResult | undefined {
  const match = /\{[\s\S]*\}/.exec(text);
  if (!match) return undefined;
  try {
    const data = JSON.parse(match[0]) as { translation?: unknown; patterns?: unknown };
    if (!Array.isArray(data.patterns)) return undefined;
    const patterns: GrammarPoint[] = [];
    for (const p of data.patterns as Record<string, unknown>[]) {
      if (typeof p?.pattern !== 'string' || !p.pattern.trim() || typeof p.meaning !== 'string' || !p.meaning.trim()) continue;
      patterns.push({
        pattern: p.pattern.trim(),
        matched: String(p.matched ?? '').trim(),
        form: String(p.form ?? '').trim(),
        meaning: p.meaning.trim(),
        explanation: String(p.explanation ?? '').trim(),
        level: String(p.level ?? '').trim() || 'colloquial',
      });
    }
    return { translation: String(data.translation ?? ''), patterns: patterns.slice(0, 4) };
  } catch {
    return undefined;
  }
}

/**
 * What makes two patterns the same card: 〜てしまう, ～てしまう and て しまう all give てしまう. Width, spaces, the
 * wave dash and brackets do not count.
 */
export function grammarKey(pattern: string): string {
  return pattern
    .normalize('NFKC')
    .replace(/[~〜～\s・・「」『』()\[\]{}…。、,.]+/g, '')
    .toLowerCase();
}

/** One example on the card: the sentence with the pattern in bold, its translation and where it is from. */
export function exampleHtml(sentence: string, matched: string, translation: string, source: string): string {
  const escaped = escapeHtml(sentence);
  const m = matched ? escapeHtml(matched) : '';
  const shown = m && escaped.includes(m) ? escaped.replace(m, `<b>${m}</b>`) : escaped;
  return `<div class="ex"><div class="jp">${shown}</div>${translation ? `<div class="tr">${escapeHtml(translation)}</div>` : ''}${source ? `<div class="src">${escapeHtml(source)}</div>` : ''}</div>`;
}
