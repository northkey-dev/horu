import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleHtml, grammarKey, grammarPrompt, parseGrammar } from '../../shared/grammar.ts';

test('the same pattern gets the same key whatever the notation', () => {
  const key = grammarKey('〜てしまう');
  assert.equal(key, 'てしまう');
  for (const v of ['～てしまう', '~てしまう', 'て しまう', '〜 て しまう', '（〜）てしまう', '〜てしまう。']) assert.equal(grammarKey(v), key, v);
  assert.notEqual(grammarKey('〜てある'), key);
  assert.equal(grammarKey('〜わけにはいかない'), 'わけにはいかない');
});

test('parseGrammar keeps good entries, drops broken ones and caps at four', () => {
  const good = { pattern: '〜ちゃう', matched: '食べちゃった', form: 'V-て + しまう', meaning: 'does it completely', explanation: 'Casual form.', level: 'colloquial' };
  const text = 'Here you go:\n```json\n' + JSON.stringify({ translation: 'I ate it all.', patterns: [good, { pattern: '', meaning: 'x' }, { pattern: '〜た', meaning: '' }, good, good, good, good] }) + '\n```';
  const out = parseGrammar(text);
  assert.equal(out.translation, 'I ate it all.');
  assert.equal(out.patterns.length, 4);
  assert.equal(out.patterns[0].pattern, '〜ちゃう');
  assert.equal(parseGrammar('no json here'), undefined);
  assert.equal(parseGrammar('{"translation":"x"}'), undefined);
  assert.deepEqual(parseGrammar('{"translation":"x","patterns":[]}').patterns, []);
});

test('an example marks the pattern and escapes the text', () => {
  const html = exampleHtml('食べちゃった<b>', '食べちゃった', 'I ate <it>', 'Anime · S1E1');
  assert.match(html, /<b>食べちゃった<\/b>/);
  assert.match(html, /&lt;b&gt;/);
  assert.match(html, /I ate &lt;it&gt;/);
  assert.doesNotMatch(exampleHtml('走る', '', '', ''), /class="tr"|class="src"/);
  // A match that is not in the sentence leaves it unmarked.
  assert.doesNotMatch(exampleHtml('走る', '歩く', '', ''), /<b>/);
});

test('the prompt names the sentence, the source and the learner', () => {
  const p = grammarPrompt({ sentence: '行っちゃった', context: ['前の行'], source: 'Anime X' }, 'N4 learner');
  for (const part of ['行っちゃった', 'Anime X', 'N4 learner', '前の行']) assert.ok(p.includes(part), part);
});

import { wordFurigana } from '../../shared/furigana.ts';

test('furigana of a word sits over the kanji, okurigana stays outside', () => {
  assert.equal(wordFurigana('食べる', 'たべる'), '<ruby>食<rt>た</rt></ruby>べる');
  assert.equal(wordFurigana('日本', 'にほん'), '<ruby>日本<rt>にほん</rt></ruby>');
  assert.equal(wordFurigana('これ', 'これ'), 'これ');
  assert.equal(wordFurigana('大きい', 'おおきい'), '<ruby>大<rt>おお</rt></ruby>きい');
  assert.equal(wordFurigana('食べる', ''), '食べる');
  // a form that cannot be aligned still gets the reading over the whole word
  assert.equal(wordFurigana('足; 脚', 'あし'), '<ruby>足; 脚<rt>あし</rt></ruby>');
});
