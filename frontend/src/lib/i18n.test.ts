import { afterEach, describe, expect, it } from 'vitest';
import { setUiLang, t, uiLang } from './i18n';
import { ko } from './locales/ko';
import { ignoredNote, isIgnoredNote } from './voiceCheck';

describe('t (screen language)', () => {
  afterEach(() => setUiLang('en', false));

  it('shows the English text in English', () => {
    setUiLang('en', false);
    expect(uiLang()).toBe('en');
    expect(t('Settings')).toBe('Settings');
  });

  it('shows the Korean text in Korean', () => {
    setUiLang('ko', false);
    expect(t('Settings')).toBe('설정');
    expect(t('New chat')).toBe('새 대화');
  });

  it('falls back to English when a text has no translation', () => {
    setUiLang('ko', false);
    expect(t('Some text nobody translated')).toBe('Some text nobody translated');
  });

  it('fills {names} in both languages', () => {
    setUiLang('en', false);
    expect(t('Step {n} of {total}', { n: 2, total: 6 })).toBe('Step 2 of 6');
    setUiLang('ko', false);
    expect(t('Step {n} of {total}', { n: 2, total: 6 })).toBe('6단계 중 2단계');
  });

  it('keeps every {name} of the English text in the Korean one', () => {
    for (const [en, kr] of Object.entries(ko)) {
      const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(names(kr), en).toBe(names(en));
      const marks = (s: string) => `${(s.match(/\*\*/g) ?? []).length}/${(s.match(/\[\[/g) ?? []).length}`;
      expect(marks(kr), en).toBe(marks(en));
    }
  });

  it('still shows the "ignored" notes in the transcript when they are Korean', () => {
    setUiLang('ko', false);
    const short = ignoredNote('네', { owner: false, short: true });
    const other = ignoredNote('보내줘', { owner: false, short: false });
    expect(short).toContain('따르지 않았어요');
    expect(isIgnoredNote(short)).toBe(true);
    expect(isIgnoredNote(other)).toBe(true);
    expect(isIgnoredNote('안녕하세요')).toBe(false);
  });
});
