import { afterEach, describe, expect, it } from 'vitest';
import { afterFuzzyWake } from './koreanWake';
import { isKoreanNewChat, isKoreanStop, koreanServerError, wakeOnlyReply } from './language';
import { liveWhy } from './geminiLive';
import { setUiLang, t } from './i18n';

/** One spoken Korean sentence through the steps the voice screen takes, in order. */
function hear(said: string): { kind: 'ignore' } | { kind: 'stop' } | { kind: 'new' } | { kind: 'wake'; request: string } {
  if (isKoreanStop(said)) return { kind: 'stop' };
  if (isKoreanNewChat(said)) return { kind: 'new' };
  const request = afterFuzzyWake(said);
  return request === null ? { kind: 'ignore' } : { kind: 'wake', request };
}

describe('Korean voice flow', () => {
  afterEach(() => setUiLang('en', false));

  it('takes the request after 지니야 and the ways it is misheard', () => {
    for (const name of ['지니야', '진희야', '지니', '은희야', '지은아']) {
      expect(hear(`${name} 유튜브 켜줘`)).toEqual({ kind: 'wake', request: '유튜브 켜줘' });
    }
    expect(hear('헤이 지니야 날씨 알려줘')).toEqual({ kind: 'wake', request: '날씨 알려줘' });
  });

  it('answers the name alone with 네?', () => {
    expect(hear('지니야')).toEqual({ kind: 'wake', request: '' });
    expect(wakeOnlyReply('ko-KR')).toBe('네?');
  });

  it('ignores talk that does not start with the name', () => {
    for (const said of ['유튜브 켜줘', '오늘 점심 뭐 먹지', '진짜 맛있다']) expect(hear(said)).toEqual({ kind: 'ignore' });
  });

  it('stops on a short stop word, but not inside a request', () => {
    for (const said of ['그만', '멈춰', '조용히 해줘', '지니야 그만해', '잠깐요']) expect(hear(said).kind).toBe('stop');
    expect(hear('지니야 그만두는 방법 알려줘').kind).not.toBe('stop');
  });

  it('starts a fresh conversation when asked in Korean', () => {
    for (const said of ['새 대화 시작해 줘', '지니야 새 대화', '대화 지워줘']) expect(hear(said).kind).toBe('new');
  });

  it('never reads an English error or a URL aloud in Korean', () => {
    const said = koreanServerError("Sorry, an error occurred: Client error '404 Not Found' for url 'https://integrate.api.nvidia.com/v1/chat/completions'");
    expect(said).not.toMatch(/https?:|Sorry|Client error/);
    expect(said).toMatch(/[가-힣]/);
  });

  it('has Korean for every reason Gemini Live may not connect', () => {
    setUiLang('ko', false);
    for (const code of ['no_key', 'auth', 'model', 'google_quota', 'google_busy', 'mic', 'network', 'closed 1008 x', 'closed 1007 x', 'closed 1011 x', 'closed 1006 x']) {
      expect(t(liveWhy(code))).toMatch(/[가-힣]/);
    }
  });
});
