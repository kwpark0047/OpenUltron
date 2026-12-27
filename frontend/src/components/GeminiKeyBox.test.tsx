import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { setUiLang } from '../lib/i18n';
import { GeminiKeyBox, KEY_PAGE, keyShapeProblem } from './GeminiKeyBox';

const info = { available: true, daily_seconds: 600, used_seconds: 0, left_seconds: 600, has_key: true, key_hint: '••••WXYZ', key_from_env: false };

describe('GeminiKeyBox', () => {
  afterEach(() => setUiLang('en', false));

  it('takes a pasted key, also the whole line from cloud-keys.env', () => {
    expect(keyShapeProblem('AIzaSyTESTKEY1234567890abcdefghijkWXYZ')).toBe('');
    expect(keyShapeProblem(' GEMINI_API_KEY="AIzaSyTESTKEY1234567890abcdefghijkWXYZ" ')).toBe('');
    expect(keyShapeProblem('')).toBe('Paste the key first.');
    expect(keyShapeProblem('AIza Sy TEST')).toContain('no spaces');
    expect(keyShapeProblem('short')).toContain('doesn’t look like');
  });

  it('shows only the last 4 characters, in a hidden field, in Korean', () => {
    setUiLang('ko', false);
    const html = renderToStaticMarkup(<GeminiKeyBox info={info} onChange={() => {}} onChecked={() => {}} />);
    expect(html).toContain('키: 저장됨 (••••WXYZ)');
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(html).toContain(KEY_PAGE);
    expect(html).toContain('저장하고 확인');
  });

  it('says when no key is saved', () => {
    const html = renderToStaticMarkup(<GeminiKeyBox info={{ ...info, has_key: false, key_hint: '' }} onChange={() => {}} onChecked={() => {}} />);
    expect(html).toContain('Key: none yet');
    expect(html).not.toContain('Remove the key');
  });
});
