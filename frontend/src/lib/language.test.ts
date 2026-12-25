import { describe, expect, it } from 'vitest';
import { isHindi, isKorean, isKoreanNewChat, isKoreanStop, KOREAN_WAKE, replyIn, koreanServerError, koreanWake, wakeOnlyReply } from './language';

describe('isHindi (which voice reads it)', () => {
  it.each(['आज मौसम अच्छा है', 'YouTube Music खोल दिया, sir', 'नमस्ते'])('Hindi: %s', (t) => expect(isHindi(t)).toBe(true));
  it.each(['The word is नमस्ते, it means hello to you', 'Good morning, sir', '12:30', ''])('not Hindi: %s', (t) => expect(isHindi(t)).toBe(false));
});

describe('replyIn', () => {
  it.each(['What is the weather today?', 'Call me tomorrow', 'Switch to humanoid', 'Play Tum Hi Ho by Arijit Singh on the speaker'])('English: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in English only/),
  );
  it.each(['आज मौसम कैसा है', 'aaj mausam kaisa hai', 'mujhe batao kya time hua', 'kya hai'])('Hindi: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in simple Hindi/),
  );
  it('leaves a language chosen in Settings alone', () => {
    expect(replyIn('What is the weather?', 'hi-IN')).toBe('');
    expect(replyIn('What is the weather?', 'pt-BR')).toBe('');
    expect(replyIn('What is the weather?', 'ko-KR')).toBe('');
  });
  it('answers Korean in the language it was said in', () =>
    expect(replyIn('오늘 날씨 어때?', 'en-IN')).toMatch(/language of the user/));
  it('says nothing about numbers alone', () => expect(replyIn('12', 'en-IN')).toBe(''));
});

describe('Korean', () => {
  it.each(['오늘 날씨 어때?', '네', 'YouTube 열어 줘', 'ㅋㅋ'])('Korean: %s', (t) => expect(isKorean(t)).toBe(true));
  it.each(['Good morning, sir', 'नमस्ते', '12:30', ''])('not Korean: %s', (t) => expect(isKorean(t)).toBe(false));

  it.each(['멈춰', '그만', '그만해', '잠깐', '조용히 해', '울트론 멈춰', '그만해, 울트론'])('stops: %s', (t) =>
    expect(isKoreanStop(t)).toBe(true),
  );
  it.each(['그만 보고 싶은 영화 틀어 줘', '잠깐 메일 좀 읽어 줘', '날씨 알려 줘'])('does not stop: %s', (t) =>
    expect(isKoreanStop(t)).toBe(false),
  );

  it.each(['새 대화', '새 대화 시작해', '울트론, 새 채팅 시작해 줘', '이 대화 잊어버려'])('new chat: %s', (t) =>
    expect(isKoreanNewChat(t)).toBe(true),
  );
  it.each(['새 대화 시작해서 날씨 알려 줘', '대화 내용 요약해 줘'])('not a new chat: %s', (t) =>
    expect(isKoreanNewChat(t)).toBe(false),
  );

  it('hears the name said in Korean', () => {
    const wake = new RegExp(KOREAN_WAKE);
    expect(wake.test('울트론아 오늘 날씨 어때')).toBe(true);
    expect(wake.test('울트런, 음악 꺼 줘')).toBe(true);
    expect(wake.test('오늘 날씨 어때')).toBe(false);
    expect('울트론아, 오늘 날씨 어때'.replace(new RegExp(`^.*?${KOREAN_WAKE}[,.!?]?\\s*`), '')).toBe('오늘 날씨 어때');
  });
});

describe('Korean server errors and the wake-only reply', () => {
  it('turns the NVIDIA 404 line into Korean without the URL', () => {
    const raw = "Sorry, an error occurred: Client error '404 Not Found' for url 'https://integrate.api.nvidia.com/v1/chat/completions'";
    const ko = koreanServerError(raw);
    expect(ko).toContain('404');
    expect(ko).not.toContain('http');
  });
  it('leaves an ordinary reply alone', () => {
    expect(koreanServerError('안녕하세요.')).toBe('안녕하세요.');
  });
  it('answers only the name with 네? in Korean', () => {
    expect(wakeOnlyReply('ko-KR')).toBe('네?');
    expect(wakeOnlyReply('en-US')).toBe('Yes?');
  });
  it.each(['얼트롬 내 말 들려?', '네 올초론.'])('hears the wake word in: %s', (said) => {
    expect(new RegExp(KOREAN_WAKE).test(said)).toBe(true);
  });
});

describe('the Korean wake word', () => {
  it('defaults to 지니야 and its spoken forms', () => {
    const wake = new RegExp(koreanWake(undefined));
    for (const said of ['지니야 유튜브 열어줘', '지니, 날씨 어때', '헤이 지니 음악 틀어', '진이야 안녕']) expect(wake.test(said)).toBe(true);
    expect(wake.test('울트론 안녕')).toBe(false);
  });
  it('can still be 울트론', () => {
    expect(new RegExp(koreanWake('ultron')).test('울트론 안녕')).toBe(true);
  });
  it('strips 지니야 before the request', () => {
    expect('지니야, 유튜브 열어줘'.replace(new RegExp(`^.*?${koreanWake('jini')}[,.!?]?\\s*`), '')).toBe('유튜브 열어줘');
  });
  it('stops with either name', () => {
    expect(isKoreanStop('지니야 그만')).toBe(true);
  });
});
