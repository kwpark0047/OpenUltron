import { describe, expect, it } from 'vitest';
import { parseLive } from './geminiLive';

describe('parseLive', () => {
  it('reads setup, transcripts, audio, turn ends and tool calls', () => {
    expect(parseLive('{"setupComplete":{}}')).toEqual([{ kind: 'ready' }]);
    const pcm = btoa(String.fromCharCode(1, 0, 2, 0));
    const ev = parseLive(JSON.stringify({ serverContent: { inputTranscription: { text: '유튜브 열어' }, modelTurn: { parts: [{ inlineData: { data: pcm } }] }, turnComplete: true } }));
    expect(ev[0]).toEqual({ kind: 'transcript', text: '유튜브 열어', fromUser: true });
    expect(ev[1].kind).toBe('audio');
    expect(ev[1].kind === 'audio' && Array.from(ev[1].pcm)).toEqual([1, 2]);
    expect(ev[2]).toEqual({ kind: 'turnComplete' });
    const tool = parseLive(JSON.stringify({ toolCall: { functionCalls: [{ id: '7', name: 'ultron_do', args: { request: '네' } }] } }));
    expect(tool).toEqual([{ kind: 'tool', calls: [{ id: '7', name: 'ultron_do', args: { request: '네' } }] }]);
  });

  it('ignores what it cannot read', () => {
    expect(parseLive('not json')).toEqual([]);
    expect(parseLive('{"usageMetadata":{}}')).toEqual([]);
  });
});
