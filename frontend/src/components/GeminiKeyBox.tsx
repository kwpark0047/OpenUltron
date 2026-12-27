/**
 * Settings > Gemini Live: the Gemini API key, typed or pasted here instead of edited in
 * cloud-keys.env. The PC stores it and answers only whether a key is set and its last
 * 4 characters; the field empties itself as soon as the key is sent, so the key isn't
 * left on the screen. Saving checks the key with Google straight away.
 */
import { useState } from 'react';
import { authHeaders } from '../lib/api';
import { liveWhy, type LiveStatus } from '../lib/geminiLive';
import { t } from '../lib/i18n';
import { hub } from '../lib/phone';

/** Where a free Gemini API key is made. */
export const KEY_PAGE = 'https://aistudio.google.com/apikey';

/**
 * What is wrong with the pasted text, as an English sentence for t(), or '' when it
 * looks like a key. The PC checks again; this only answers before the round trip.
 */
export function keyShapeProblem(text: string): string {
  let key = text.trim().replace(/^['"]|['"]$/g, '');
  if (/^GEMINI_API_KEY=/i.test(key)) key = key.slice(key.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '');
  if (!key) return 'Paste the key first.';
  if (/\s/.test(key)) return 'A key has no spaces. Copy only the key.';
  if (key.length < 20 || key.length > 200 || !/^[A-Za-z0-9_.-]+$/.test(key)) return 'That doesn’t look like a Gemini API key.';
  return '';
}

type Props = {
  info: LiveStatus | null;
  /** The PC's new status after a save or a removal. */
  onChange: (status: LiveStatus) => void;
  /** Called after a save with the connection check's result line (already in the UI language). */
  onChecked: (line: string, ok: boolean) => void;
};

export function GeminiKeyBox({ info, onChange, onChecked }: Props) {
  const [key, setKey] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false); // the second press of "Remove"

  const save = async () => {
    const problem = keyShapeProblem(key);
    if (problem) return setNote(t(problem));
    const sent = key;
    setKey(''); // off the screen before anything else happens
    setShown(false);
    setBusy(true);
    setNote(t('Saving and checking with Google…'));
    try {
      const r = await fetch(hub() + '/v1/ultron/live/key', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ key: sent }),
      });
      if (r.status === 403) return setNote(t('The owner lock is on: only the owner’s window can change the key.'));
      if (r.status === 400) return setNote(t('That doesn’t look like a Gemini API key.'));
      if (!r.ok) return setNote(t('The PC couldn’t save the key ({status}).', { status: r.status }));
      const d = await r.json();
      onChange(d);
      const ok = !!d.check?.ok;
      setNote(t('Key saved.'));
      onChecked(ok ? t('Gemini Live can connect.') : t('Gemini Live can’t connect: {why}.', { why: t(liveWhy(d.check?.code)) }), ok);
    } catch {
      setNote(t('The PC didn’t answer. Is Ultron running?'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!sure) return setSure(true);
    setSure(false);
    setBusy(true);
    try {
      const r = await fetch(hub() + '/v1/ultron/live/key', { method: 'DELETE', headers: authHeaders() });
      if (r.status === 403) return setNote(t('The owner lock is on: only the owner’s window can change the key.'));
      if (!r.ok) return setNote(t('The PC couldn’t remove the key ({status}).', { status: r.status }));
      onChange(await r.json());
      setNote(t('Key removed. Ultron listens with the browser’s speech recognition now.'));
    } catch {
      setNote(t('The PC didn’t answer. Is Ultron running?'));
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setKey(text.trim());
      setNote('');
    } catch {
      setNote(t('The browser didn’t allow pasting. Click the box and press Ctrl+V.'));
    }
  };

  return (
    <div className="gk">
      <style>{GK_CSS}</style>
      <p className="jv-hint">
        {info?.has_key
          ? t('Key: saved ({hint})', { hint: info.key_hint || '••••' })
          : t('Key: none yet')}
      </p>
      {info?.key_from_env && (
        <p className="jv-hint">{t('A GEMINI_API_KEY is set in Windows’ environment variables. That one is used, so a key saved here takes effect only after it is removed there.')}</p>
      )}
      <label>
        {info?.has_key ? t('New Gemini API key') : t('Gemini API key')}
        <span className="gk-row">
          <input
            type={shown ? 'text' : 'password'}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setNote('');
            }}
            onKeyDown={(e) => e.key === 'Enter' && !busy && void save()}
            placeholder="AIza…"
            autoComplete="off"
            spellCheck={false}
            aria-label={t('Gemini API key')}
            disabled={busy}
          />
          <button type="button" className="jv-reset" onClick={() => setShown(!shown)} disabled={busy || !key} aria-pressed={shown}>
            {shown ? t('Hide') : t('Show')}
          </button>
          <button type="button" className="jv-reset" onClick={() => void paste()} disabled={busy}>
            {t('Paste')}
          </button>
        </span>
      </label>
      <span className="gk-row">
        <button type="button" className="jv-reset" onClick={() => void save()} disabled={busy || !key.trim()}>
          {t('Save and check')}
        </button>
        {info?.has_key && !info.key_from_env && (
          <button type="button" className="jv-reset" onClick={() => void remove()} disabled={busy}>
            {sure ? t('Remove the key for sure') : t('Remove the key')}
          </button>
        )}
        {sure && (
          <button type="button" className="jv-reset" onClick={() => setSure(false)}>
            {t('Cancel')}
          </button>
        )}
      </span>
      {note && <p className="jv-hint" role="status">{note}</p>}
      <details className="gk-help">
        <summary>{t('How to get a free key')}</summary>
        <ol>
          <li>
            {t('Open Google AI Studio and sign in with your Google account:')}{' '}
            <a href={KEY_PAGE} target="_blank" rel="noopener noreferrer">
              aistudio.google.com/apikey
            </a>
          </li>
          <li>{t('Press “Create API key” and copy the key.')}</li>
          <li>{t('Paste it above and press “Save and check”. No restart is needed.')}</li>
        </ol>
        <p className="jv-hint">{t('The key is stored only on this PC, in cloud-keys.env. Don’t share it with anyone.')}</p>
      </details>
    </div>
  );
}

const GK_CSS = `
.gk{display:flex;flex-direction:column;gap:8px}
.gk-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.gk-row input{flex:1;min-width:0;height:40px;padding:0 10px;border:1px solid var(--line,#345);border-radius:10px;background:#0a1a22;color:var(--text,#fff);font-size:15px;font-family:ui-monospace,monospace}
.gk-row .jv-reset{flex:none;margin:0}
.gk-help summary{cursor:pointer}
.gk-help ol{margin:6px 0 0 18px;padding:0}
.gk-help a{color:var(--acc,#6cf);text-decoration:underline}
`;
