import { describe, expect, it } from 'vitest';
import { afterFuzzyWake, wakeDistance, WAKE_THRESHOLD } from './koreanWake';

describe('지니야, as speech-to-text hears it', () => {
  it.each(['지니야', '지니', '진이야', '지니아', '지은이', '진희', '진희야', '은희', '은희야', '기니야', '지니얌'])('wakes on %s', (word) => {
    expect(afterFuzzyWake(`${word} 유튜브 열어줘`)).toBe('유튜브 열어줘');
  });

  it.each(['진짜', '지나', '지금', '지난', '진심', '지원', '진행', '은행', '지연', '정희', '지혜', '이니'])('stays asleep on %s', (word) => {
    expect(wakeDistance(word)).toBeGreaterThan(WAKE_THRESHOLD);
    expect(afterFuzzyWake(`${word} 유튜브 열어줘`)).toBeNull();
  });

  it('skips 헤이 in front and keeps a bare wake word as an empty request', () => {
    expect(afterFuzzyWake('헤이 진희, 날씨 어때?')).toBe('날씨 어때?');
    expect(afterFuzzyWake('지은이.')).toBe('');
  });

  it('only looks at the first word', () => {
    expect(afterFuzzyWake('오늘 진희 만났어')).toBeNull();
  });

  it('can do the same for 울트론', () => {
    expect(afterFuzzyWake('울트롱 안녕', 'ultron')).toBe('안녕');
    expect(afterFuzzyWake('진희 안녕', 'ultron')).toBeNull();
  });
});
