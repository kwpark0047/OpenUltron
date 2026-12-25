import { describe, expect, it } from 'vitest';
import { browserKoVoice, KO_VOICES, koVoice } from './koreanVoices';

const voice = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;

describe('Korean voices', () => {
  it('has three male and three female voices with distinct ids', () => {
    expect(KO_VOICES.filter((v) => v.male)).toHaveLength(3);
    expect(KO_VOICES.filter((v) => !v.male)).toHaveLength(3);
    expect(new Set(KO_VOICES.map((v) => v.id)).size).toBe(6);
  });

  it('falls back to the first voice for an unknown id', () => expect(koVoice('nope').id).toBe('ko-m1'));

  it('picks the same Edge voice in the browser when it is there', () => {
    const list = [voice('Microsoft Ryan Online (Natural)', 'en-GB'), voice('Microsoft InJoon Online (Natural)', 'ko-KR'), voice('Microsoft SunHi Online (Natural)', 'ko-KR')];
    expect(browserKoVoice('ko-f2', list)?.name).toMatch(/SunHi/);
    expect(browserKoVoice('ko-m3', list)?.name).toMatch(/InJoon/);
    expect(browserKoVoice('ko-m2', list)?.lang).toBe('ko-KR'); // no Hyunsu here: any Korean voice
    expect(browserKoVoice('ko-m1', [voice('Daniel', 'en-GB')])).toBeUndefined();
  });

  it('never gives a male voice a female one when a male one is there', () => {
    const list = [voice('Microsoft SunHi Online (Natural)', 'ko-KR'), voice('Microsoft Hyunsu Online (Natural)', 'ko-KR'), voice('Microsoft Heami', 'ko-KR')];
    expect(browserKoVoice('ko-m1', list)?.name).toMatch(/Hyunsu/); // no InJoon: the other male voice
    expect(browserKoVoice('ko-m3', list)?.name).toMatch(/Hyunsu/);
    expect(browserKoVoice('ko-f3', list)?.name).toMatch(/SunHi/);
  });
});
