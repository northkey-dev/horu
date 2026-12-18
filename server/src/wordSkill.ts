import path from 'node:path';
import { DATA_DIR, writeJsonAtomic } from './config.ts';
import { readJsonKeepingDamaged } from './jsonFile.ts';
import { applyAnki } from '../../shared/ankiSkill.ts';
import { mergeSkill, type Skill, type SkillMap } from '../../shared/kanjiSkill.ts';

// Learn mode's word progress (shared/wordSkill.ts), like kanji-skill.json: the phone is where the learning happens,
// the laptop keeps a copy that is part of the backup, and a second phone picks it up from here.

const FILE = path.join(DATA_DIR, 'word-skill.json');
let skill: SkillMap = readJsonKeepingDamaged<SkillMap>(FILE, () => ({}));

export const getWordSkill = (): SkillMap => skill;

const JP = /[぀-ヿ㐀-鿿々〆ー]/;

/** Only well-formed entries for Japanese words (up to 30 characters) get in. */
function clean(input: unknown): SkillMap {
  const out: SkillMap = {};
  if (!input || typeof input !== 'object') return out;
  for (const [w, v] of Object.entries(input as Record<string, Record<string, unknown>>)) {
    if (!w || [...w].length > 30 || !JP.test(w) || !v || typeof v !== 'object') continue;
    const num = (x: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
    const at = /^\d{4}-\d{2}-\d{2}$/.test(String(v.at)) ? String(v.at) : '';
    const entry: Skill = { box: num(v.box, 9), at, right: num(v.right, 100000), wrong: num(v.wrong, 100000) };
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v.due))) entry.due = String(v.due);
    out[w] = entry;
  }
  return out;
}

export function mergeIntoWordSkill(input: unknown): SkillMap {
  skill = mergeSkill(skill, clean(input));
  writeJsonAtomic(FILE, skill);
  return skill;
}

/** What Anki knows about its cards (shared/ankiSkill.ts `applyAnki`). */
export function applyAnkiWordSkill(entries: unknown): SkillMap {
  skill = applyAnki(skill, clean(entries));
  writeJsonAtomic(FILE, skill);
  return skill;
}
