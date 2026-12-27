/**
 * Gemini Live: a real-time voice conversation, the way the owner's phone assistant
 * talks (opencode_mobile_vibe, gemini_live_engine.dart). The PC hands out a one-use
 * key with the setup locked in (/v1/ultron/live/session); this file only moves audio:
 * 16 kHz mic PCM up, 24 kHz speech down, and Gemini's tool calls to a callback.
 *
 * Anything that fails (no key, today's time used up, a dropped socket) ends the
 * session with a reason, and the page falls back to its normal ears and brain.
 */
import { authHeaders } from './api';
import { hub } from './phone';

export type LiveStatus = {
  available: boolean;
  daily_seconds: number;
  used_seconds: number;
  left_seconds: number;
  model?: string;
  has_key?: boolean;
  key_hint?: string; // the key's last 4 characters only
  key_from_env?: boolean;
};
export type LiveEnd = 'stopped' | 'idle' | 'time' | 'no_key' | 'quota' | 'error';
export type LiveCallbacks = {
  /** A piece of what was said; `done` closes that turn's line. */
  onTranscript: (text: string, fromUser: boolean, done: boolean) => void;
  onSpeaking: (speaking: boolean) => void;
  /** Gemini asked for a tool: return what it should read back. */
  onTool: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  onEnd: (reason: LiveEnd, detail?: string) => void;
  /** Mic PCM as it is sent, for the voice check of a "yes". */
  onMic?: (pcm: Int16Array) => void;
};

export async function liveStatus(): Promise<LiveStatus | null> {
  try {
    const r = await fetch(hub() + '/v1/ultron/live', { headers: authHeaders() });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function unb64(s: string): Int16Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return new Int16Array(out.buffer, 0, out.length >> 1);
}

/** Gemini's server messages, read into the few things the page acts on. */
export type LiveEvent =
  | { kind: 'ready' }
  | { kind: 'audio'; pcm: Int16Array }
  | { kind: 'transcript'; text: string; fromUser: boolean }
  | { kind: 'interrupted' }
  | { kind: 'turnComplete' }
  | { kind: 'tool'; calls: { id: string; name: string; args: Record<string, unknown> }[] }
  | { kind: 'goAway' };

export function parseLive(frame: string): LiveEvent[] {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(frame);
  } catch {
    return [];
  }
  const out: LiveEvent[] = [];
  if ('setupComplete' in j) out.push({ kind: 'ready' });
  const c = j.serverContent as Record<string, unknown> | undefined;
  if (c) {
    const input = (c.inputTranscription as { text?: string } | undefined)?.text;
    if (input) out.push({ kind: 'transcript', text: input, fromUser: true });
    const parts = ((c.modelTurn as { parts?: unknown[] } | undefined)?.parts ?? []) as { inlineData?: { data?: string } }[];
    for (const p of parts) if (p.inlineData?.data) out.push({ kind: 'audio', pcm: unb64(p.inlineData.data) });
    const output = (c.outputTranscription as { text?: string } | undefined)?.text;
    if (output) out.push({ kind: 'transcript', text: output, fromUser: false });
    if (c.interrupted) out.push({ kind: 'interrupted' });
    if (c.turnComplete) out.push({ kind: 'turnComplete' });
  }
  const calls = (j.toolCall as { functionCalls?: { id?: string; name?: string; args?: Record<string, unknown> }[] } | undefined)?.functionCalls;
  if (calls?.length)
    out.push({ kind: 'tool', calls: calls.filter((x) => x.name).map((x) => ({ id: String(x.id ?? ''), name: String(x.name), args: x.args ?? {} })) });
  if ('goAway' in j) out.push({ kind: 'goAway' });
  return out;
}

/** One conversation. start() resolves false when it couldn't begin (onEnd says why). */
export class LiveSession {
  private ws: WebSocket | null = null;
  private mic: MediaStream | null = null;
  private inCtx: AudioContext | null = null;
  private outCtx: AudioContext | null = null;
  private proc: ScriptProcessorNode | null = null;
  private playing = new Set<AudioBufferSourceNode>();
  private playAt = 0;
  private started = 0;
  private sessionId = '';
  private timers: number[] = [];
  private lastHeard = 0;
  private ended = false;
  private userTurn = '';
  private botTurn = '';

  constructor(
    private cb: LiveCallbacks,
    /** End after this long with nothing said, so the free time isn't spent on silence. */
    private idleMs = 25000,
  ) {}

  async start(language: string, firstText?: string): Promise<boolean> {
    let grant: { session_id: string; token: string; ws_url: string; setup: object; left_seconds: number };
    try {
      const r = await fetch(hub() + '/v1/ultron/live/session', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ language }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        const code = d?.detail?.code;
        this.finish(code === 'no_key' ? 'no_key' : code === 'quota' ? 'quota' : 'error', code ?? `HTTP ${r.status}`, false);
        return false;
      }
      grant = await r.json();
    } catch (e) {
      this.finish('error', (e as Error).message, false);
      return false;
    }
    this.sessionId = grant.session_id;
    try {
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      this.finish('error', 'mic');
      return false;
    }
    const ws = new WebSocket(`${grant.ws_url}?access_token=${encodeURIComponent(grant.token)}`);
    this.ws = ws;
    const ready = new Promise<boolean>((resolve) => {
      const t = window.setTimeout(() => resolve(false), 10000);
      ws.onopen = () => ws.send(JSON.stringify({ setup: grant.setup }));
      ws.onmessage = async (ev) => {
        const text = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
        for (const e of parseLive(text)) {
          if (e.kind === 'ready') {
            clearTimeout(t);
            resolve(true);
          } else this.onEvent(e);
        }
      };
      ws.onerror = () => resolve(false);
      ws.onclose = (ev) => {
        clearTimeout(t);
        resolve(false);
        if (!this.ended) this.finish('error', `closed ${ev.code} ${ev.reason}`.trim());
      };
    });
    if (!(await ready)) {
      if (!this.ended) this.finish('error', 'Gemini did not answer');
      return false;
    }
    this.started = this.lastHeard = Date.now();
    this.startMic();
    this.timers.push(window.setTimeout(() => this.finish('time'), Math.max(10, grant.left_seconds) * 1000));
    this.timers.push(window.setInterval(() => {
      if (!this.playing.size && Date.now() - this.lastHeard > this.idleMs) this.finish('idle');
    }, 1000));
    if (firstText) ws.send(JSON.stringify({ realtimeInput: { text: firstText } }));
    return true;
  }

  stop(): void {
    this.finish('stopped');
  }

  /** Seconds this conversation has run. */
  get seconds(): number {
    return this.started ? Math.round((Date.now() - this.started) / 1000) : 0;
  }

  private startMic(): void {
    if (!this.mic) return;
    this.inCtx = new AudioContext({ sampleRate: 16000 });
    const src = this.inCtx.createMediaStreamSource(this.mic);
    this.proc = this.inCtx.createScriptProcessor(2048, 1, 1);
    this.proc.onaudioprocess = (ev) => {
      if (this.ws?.readyState !== WebSocket.OPEN) return;
      const f = ev.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 32767;
      this.cb.onMic?.(pcm);
      this.ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: 'audio/pcm;rate=16000' } } }));
    };
    src.connect(this.proc);
    this.proc.connect(this.inCtx.destination);
  }

  private play(pcm: Int16Array): void {
    this.outCtx ??= new AudioContext({ sampleRate: 24000 });
    const ctx = this.outCtx;
    const buf = ctx.createBuffer(1, pcm.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    this.playAt = Math.max(this.playAt, ctx.currentTime);
    node.start(this.playAt);
    this.playAt += buf.duration;
    if (!this.playing.size) this.cb.onSpeaking(true);
    this.playing.add(node);
    node.onended = () => {
      this.playing.delete(node);
      if (!this.playing.size) {
        this.lastHeard = Date.now();
        this.cb.onSpeaking(false);
      }
    };
  }

  private silence(): void {
    for (const n of this.playing) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.playing.clear();
    this.playAt = 0;
    this.cb.onSpeaking(false);
  }

  private onEvent(e: LiveEvent): void {
    if (e.kind === 'audio') this.play(e.pcm);
    else if (e.kind === 'interrupted') this.silence(); // the user talked over it
    else if (e.kind === 'transcript') {
      this.lastHeard = Date.now();
      if (e.fromUser) {
        if (this.botTurn) this.closeBot();
        this.userTurn += e.text;
        this.cb.onTranscript(this.userTurn, true, false);
      } else {
        if (this.userTurn) this.closeUser();
        this.botTurn += e.text;
        this.cb.onTranscript(this.botTurn, false, false);
      }
    } else if (e.kind === 'turnComplete') {
      this.closeUser();
      this.closeBot();
    } else if (e.kind === 'tool') void this.runTools(e.calls);
    else if (e.kind === 'goAway') this.finish('time');
  }

  private closeUser(): void {
    if (this.userTurn) this.cb.onTranscript(this.userTurn, true, true);
    this.userTurn = '';
  }

  private closeBot(): void {
    if (this.botTurn) this.cb.onTranscript(this.botTurn, false, true);
    this.botTurn = '';
  }

  private async runTools(calls: { id: string; name: string; args: Record<string, unknown> }[]): Promise<void> {
    this.closeUser();
    const responses = [];
    for (const c of calls) {
      let response: Record<string, unknown>;
      try {
        response = await this.cb.onTool(c.name, c.args);
      } catch (err) {
        response = { error: (err as Error).message };
      }
      responses.push({ id: c.id, name: c.name, response });
    }
    this.lastHeard = Date.now();
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
  }

  private finish(reason: LiveEnd, detail?: string, record = true): void {
    if (this.ended) return;
    this.ended = true;
    this.timers.forEach((t) => (clearTimeout(t), clearInterval(t)));
    this.closeUser();
    this.closeBot();
    this.silence();
    try {
      this.proc?.disconnect();
    } catch {
      /* gone */
    }
    this.mic?.getTracks().forEach((t) => t.stop());
    void this.inCtx?.close().catch(() => undefined);
    void this.outCtx?.close().catch(() => undefined);
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) this.ws.close();
    if (record && this.sessionId)
      void fetch(hub() + '/v1/ultron/live/end', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ session_id: this.sessionId, seconds: this.seconds }),
      }).catch(() => undefined);
    this.cb.onEnd(reason, detail);
  }
}

/**
 * Why Gemini Live didn't connect, as an English sentence for t(): from the PC's code
 * (no_key, auth, model, google_quota, google_busy, network), a WebSocket close
 * ("closed 1008 ...") or the mic.
 */
export function liveWhy(detail = ''): string {
  const closed = /^closed (\d+)/.exec(detail)?.[1];
  if (detail === 'no_key') return 'there is no GEMINI_API_KEY in cloud-keys.env';
  if (detail === 'auth' || closed === '1008') return 'Google didn’t accept the Gemini key; check GEMINI_API_KEY';
  if (detail === 'model' || closed === '1007') return 'Google didn’t accept the model or its settings (ULTRON_LIVE_MODEL)';
  if (detail === 'google_quota') return 'the Gemini key’s free limit at Google is used up for now';
  if (detail === 'google_busy' || closed === '1011') return 'Google is busy right now';
  if (detail === 'mic') return 'the microphone couldn’t be opened';
  if (detail === 'network' || closed) return 'Google didn’t answer; check the internet';
  return detail || 'an unknown error';
}
