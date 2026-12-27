// "지니야" as speech-to-text hears it. Korean recognizers spell a short name many ways
// (지은이, 진희, 진이야, 기니야), so the first word is compared by sound, not by letters:
// syllables split into jamo, a final consonant moved onto a following ㅇ/ㅎ syllable the
// way it is pronounced (지은이 → 지으니, 진희 → 지니), then a jamo edit distance where
// similar sounds (ㅣ/ㅢ, ㅑ/ㅏ, ㅈ/ㅉ) cost less. Common words that sound close (진짜,
// 지나, 지금) stay out: the threshold is set from the tests in koreanWake.test.ts.
import type { KoWake } from './language';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** A word as the jamo it is pronounced with (silent ㅇ left out). Non-Hangul is dropped. */
export function sounds(word: string): string[] {
  const syl: string[][] = [];
  for (const ch of word) {
    const k = ch.charCodeAt(0) - 0xac00;
    if (k < 0 || k > 11171) continue;
    syl.push([CHO[Math.floor(k / 588)], JUNG[Math.floor((k % 588) / 28)], JONG[k % 28]]);
  }
  for (let i = 0; i < syl.length - 1; i++) {
    const fin = syl[i][2];
    // 연음: 은+이 → 으니; ㅎ is weak after a consonant too (진희 → 지니).
    if (fin && fin !== 'ㅇ' && fin.length === 1 && (syl[i + 1][0] === 'ㅇ' || syl[i + 1][0] === 'ㅎ')) {
      syl[i + 1][0] = fin;
      syl[i][2] = '';
    }
  }
  const out: string[] = [];
  for (const [c, v, f] of syl) {
    if (c !== 'ㅇ') out.push(c);
    out.push(v);
    if (f) out.push(f);
  }
  return out;
}

// Sounds a recognizer swaps for each other: cheaper than a different sound.
const NEAR: [string, string, number][] = [
  ['ㅣ', 'ㅢ', 0.3], ['ㅣ', 'ㅡ', 0.5], ['ㅣ', 'ㅟ', 0.5], ['ㅑ', 'ㅏ', 0.3], ['ㅑ', 'ㅕ', 0.5],
  ['ㅏ', 'ㅐ', 0.5], ['ㅈ', 'ㅉ', 0.3], ['ㅈ', 'ㅊ', 0.4], ['ㅈ', 'ㄱ', 0.6], ['ㄴ', 'ㅁ', 0.6],
];
function cost(a: string, b: string): number {
  if (a === b) return 0;
  for (const [x, y, c] of NEAR) if ((a === x && b === y) || (a === y && b === x)) return c;
  return 1;
}
function distance(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost(a[i - 1], b[j - 1]));
    prev = row;
  }
  return prev[b.length];
}

const TARGETS: Record<KoWake, string[][]> = {
  jini: ['지니', '지니야'].map(sounds),
  ultron: ['울트론', '울트로나'].map(sounds),
};
// Heard often enough to list outright: they sound too far for the distance alone.
const HEARD: Record<KoWake, string[]> = {
  jini: ['은희', '은희야', '지은아', '지인아', '지은이야'],
  ultron: [],
};
/** Distance per jamo at or under which the first word counts as the wake word. */
export const WAKE_THRESHOLD = 0.21;

/** How far a word sounds from the wake word: 0 is the same sound, 1 nothing alike. */
export function wakeDistance(word: string, w: KoWake = 'jini'): number {
  const s = sounds(word);
  if (!s.length) return 1;
  return Math.min(...TARGETS[w].map((t) => distance(s, t) / Math.max(s.length, t.length)));
}

/**
 * The request after a misheard wake word ("지은이 유튜브 열어줘" → "유튜브 열어줘"), or
 * null when the sentence doesn't start with something that sounds like it. "헤이" or
 * "야" in front is skipped. A wake word alone gives "".
 */
export function afterFuzzyWake(said: string, w: KoWake = 'jini'): string | null {
  const words = said.trim().split(/[\s,.!?~]+/).filter(Boolean);
  let i = 0;
  if (words.length > 1 && /^(헤이|hey|야|저기)$/i.test(words[0])) i = 1;
  const first = words[i];
  if (!first || [...first].length > 4) return null;
  const hit = HEARD[w].includes(first) || wakeDistance(first, w) <= WAKE_THRESHOLD;
  if (!hit) return null;
  return said.trim().replace(new RegExp(`^(?:\\S+[\\s,.!?~]+){${i}}\\S*?${escape(first)}[\\s,.!?~]*`), '');
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
