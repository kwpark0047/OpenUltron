import { afterEach, describe, expect, it } from 'vitest';
import { messageTime, stampLines } from './msgTime';
import { setUiLang } from './i18n';

describe('messageTime', () => {
  afterEach(() => setUiLang('en', false));
  const now = new Date(2026, 11, 25, 15, 0).getTime();

  it('shows only the time for today, in Korean', () => {
    setUiLang('ko', false);
    expect(messageTime(new Date(2026, 11, 25, 14, 50).getTime(), now)).toBe('오후 2:50');
  });

  it('adds the date for another day', () => {
    setUiLang('ko', false);
    expect(messageTime(new Date(2026, 11, 24, 9, 5).getTime(), now)).toBe('12월 24일 오전 9:05');
  });

  it('uses English when the screen is English', () => {
    setUiLang('en', false);
    expect(messageTime(new Date(2026, 11, 25, 14, 50).getTime(), now)).toBe('2:50 PM');
  });
});

describe('stampLines', () => {
  it('stamps new lines and keeps a streaming reply on its first time', () => {
    type L = { role: string; text: string; at?: number };
    const prev: L[] = [{ role: 'user', text: 'hi', at: 1 }, { role: 'ultron', text: 'He', at: 2 }];
    const next: L[] = [prev[0], { role: 'ultron', text: 'Hello' }, { role: 'system', text: 'x' }];
    expect(stampLines(prev, next, 9).map((l) => l.at)).toEqual([1, 2, 9]);
  });

  it('returns the same array when every line has a time', () => {
    const next = [{ role: 'user', at: 5 }];
    expect(stampLines([], next)).toBe(next);
  });
});
