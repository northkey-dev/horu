import test from 'node:test';
import assert from 'node:assert/strict';
import { csvFields, mergeJlptLists, parseJlptList, parseKanjiData, parseKanjiVG } from '../../shared/learnData.ts';

const XML = `<kanjivg xmlns:kvg='http://kanjivg.tagaini.net'>
<kanji id="kvg:kanji_06728">
<g id="kvg:06728" kvg:element="木">
	<path id="kvg:06728-s1" kvg:type="㇐" d="M19.5,39.86c2.45,0.57,5.23,0.8,8.04,0.57"/>
	<path id="kvg:06728-s2" kvg:type="㇑" d="M51.75,10.5c1.19,1.19,2,3,2,5"/>
</g>
</kanji>
<kanji id="kvg:kanji_0672a">
<g id="kvg:0672a" kvg:element="未">
	<g id="kvg:0672a-g1">
		<path id="kvg:0672a-s3" d="M3,3"/>
	</g>
	<path id="kvg:0672a-s1" d="M1,1"/>
	<path id="kvg:0672a-s2" d="M2,2"/>
</g>
</kanji>
<kanji id="kvg:kanji_06728-Kaisho">
<g id="kvg:06728-Kaisho"><path id="kvg:06728-Kaisho-s1" d="M9,9"/></g>
</kanji>
<kanji id="kvg:kanji_03042">
<g id="kvg:03042"><path id="kvg:03042-s1" d="M5,5"/></g>
</kanji>
</kanjivg>`;

test('parseKanjiVG: strokes in number order, only kept kanji, no variant drawings', () => {
  const s = parseKanjiVG(XML, (k) => k === '木' || k === '未');
  assert.deepEqual(Object.keys(s), ['木', '未']);
  assert.equal(s['木'].length, 2);
  assert.equal(s['木'][0], 'M19.5,39.86c2.45,0.57,5.23,0.8,8.04,0.57');
  assert.deepEqual(s['未'], ['M1,1', 'M2,2', 'M3,3']);
});

test('parseKanjiData: JLPT level, frequency and strokes, 0 when missing', () => {
  const d = parseKanjiData(JSON.stringify({ 一: { strokes: 1, freq: 2, jlpt_new: 5 }, 丙: { strokes: 5, freq: null, jlpt_new: null } }));
  assert.deepEqual(d['一'], [5, 2, 1]);
  assert.deepEqual(d['丙'], [0, 0, 5]);
});

test('csvFields: quoted commas and doubled quotes', () => {
  assert.deepEqual(csvFields('会う,あう,"to meet, to see",JLPT,x'), ['会う', 'あう', 'to meet, to see', 'JLPT', 'x']);
  assert.deepEqual(csvFields('a,"say ""hi""",c'), ['a', 'say "hi"', 'c']);
});

test('parseJlptList and mergeJlptLists: a word once, at its easiest level', () => {
  const n5 = 'expression,reading,meaning,tags,guid\n会う,あう,"to meet, to see",JLPT_N5,a\n';
  const n4 = 'expression,reading,meaning,tags,guid\r\n会う,あう,"to meet",JLPT_N4,b\r\n届ける,とどける,to deliver,JLPT_N4,c\r\n\r\n';
  assert.deepEqual(parseJlptList(n4, 4)[1], ['届ける', 'とどける', 'to deliver', 4]);
  const all = mergeJlptLists({ 4: n4, 5: n5 });
  assert.deepEqual(all, [
    ['会う', 'あう', 'to meet, to see', 5],
    ['届ける', 'とどける', 'to deliver', 4],
  ]);
});
