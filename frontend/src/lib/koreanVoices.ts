/**
 * Six natural Korean voices for the Korean voice mode: three male, three female.
 *
 * The PC reads them with Microsoft Edge's free neural voices (the same service the
 * Ultron voice already uses), without the metallic effect. Edge has three Korean
 * voices, so the other three are the same voices with a different pitch and pace.
 * The ids and numbers must match KOREAN_PRESETS in src/ultron/ultron_voice.py.
 *
 * Without the PC (a browser voice or the phone's own voice) the closest local voice
 * is used, with the same pitch and pace where the platform allows it.
 */
export type KoVoiceId = 'ko-m1' | 'ko-m2' | 'ko-m3' | 'ko-f1' | 'ko-f2' | 'ko-f3';

export type KoVoice = {
  id: KoVoiceId;
  name: string; // shown in Settings (Korean: the voices only speak Korean)
  about: string;
  male: boolean;
  edge: string; // Edge neural voice on the PC
  match: RegExp; // the same voice among the browser's voices, when it has it
  pitch: number; // browser speechSynthesis pitch, 1 = normal
  rate: number; // multiplies the speaking speed in Settings
};

export const KO_VOICES: KoVoice[] = [
  { id: 'ko-m1', name: '남자 1 · 인준', about: '차분하고 또렷한 기본 목소리', male: true, edge: 'ko-KR-InJoonNeural', match: /InJoon/i, pitch: 1, rate: 1 },
  { id: 'ko-m2', name: '남자 2 · 현수', about: '밝고 친근한 젊은 목소리', male: true, edge: 'ko-KR-HyunsuMultilingualNeural', match: /Hyunsu/i, pitch: 1, rate: 1 },
  { id: 'ko-m3', name: '남자 3 · 중후한', about: '낮고 느긋한 무게감 있는 목소리', male: true, edge: 'ko-KR-InJoonNeural', match: /InJoon/i, pitch: 0.8, rate: 0.92 },
  { id: 'ko-f1', name: '여자 1 · 선희', about: '부드럽고 또렷한 기본 목소리', male: false, edge: 'ko-KR-SunHiNeural', match: /SunHi/i, pitch: 1, rate: 1 },
  { id: 'ko-f2', name: '여자 2 · 상냥한', about: '밝고 경쾌한 목소리', male: false, edge: 'ko-KR-SunHiNeural', match: /SunHi/i, pitch: 1.2, rate: 1.06 },
  { id: 'ko-f3', name: '여자 3 · 차분한', about: '낮고 안정된 목소리', male: false, edge: 'ko-KR-SunHiNeural', match: /SunHi/i, pitch: 0.88, rate: 0.94 },
];

export const DEFAULT_KO_VOICE: KoVoiceId = 'ko-m1';

/** What the preview button says. */
export const KO_SAMPLE = '안녕하세요, 저는 울트론이에요. 오늘은 무엇을 도와드릴까요?';

export const koVoice = (id: string | undefined): KoVoice => KO_VOICES.find((v) => v.id === id) ?? KO_VOICES[0];

// Korean voices that browsers and Windows ship, by the name's gender: a male voice must
// never fall back to a female one (that made male 1 and 3 sound like female 1).
const FEMALE = /SunHi|Heami|JiMin|SeoHyeon|SoonBok|YuJin|Yuna|Google|female|여성|여자/i;
const MALE = /InJoon|Hyunsu|BongJin|GookMin|\bmale\b|남성|남자/i;

/** The browser voice for a Korean voice: the same Edge voice if the browser has it, else one of the same gender, else any Korean one. */
export function browserKoVoice(id: string | undefined, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const want = koVoice(id);
  const korean = voices.filter((v) => /^ko[-_]/i.test(v.lang));
  const natural = (v: SpeechSynthesisVoice) => /Natural|Online/i.test(v.name);
  const same = korean.filter((v) => (want.male ? MALE.test(v.name) && !FEMALE.test(v.name) : FEMALE.test(v.name)));
  return (
    korean.find((v) => want.match.test(v.name)) ||
    same.find(natural) ||
    same[0] ||
    korean.find(natural) ||
    korean[0]
  );
}
