import { describe, expect, it } from 'vitest';
import { cameraCommand, askedLook, isBlack, lookCommand, lookSaid, shownLook, withImage } from './phone';

describe('cameraCommand', () => {
  it.each([
    ['Ultron, open the front camera.', 'front'],
    ['switch to the rear camera', 'back'],
    ['use both cameras', 'both'],
    ['vision mode', 'on'],
    ['Open the camera please', 'on'],
    ['exit vision mode', 'off'],
    ['turn off the camera', 'off'],
  ])('%s -> %s', (said, want) => expect(cameraCommand(said, 'back')).toBe(want));

  it('flips from the camera in use', () => {
    expect(cameraCommand('flip the camera', 'back')).toBe('front');
    expect(cameraCommand('switch camera', 'front')).toBe('back');
  });

  it.each(['what is in front of the camera', 'which camera should I buy', 'close the door', 'is my vision bad'])(
    'leaves a real question alone: %s',
    (said) => expect(cameraCommand(said, 'back')).toBeNull(),
  );
});

describe('lookCommand', () => {
  it.each([
    ['Switch to humanoid.', 'humanoid'],
    ['Ultron, can you switch to your humanoid form?', 'humanoid'],
    ['change to human version please', 'humanoid'],
    ['go back to humanoid', 'humanoid'],
    ['turn on the hologram', 'humanoid'],
    ['Turn into your humanoid version now', 'humanoid'],
    ['I want you to transform into a humanoid', 'humanoid'],
    ['switch from the orb to humanoid', 'humanoid'],
    ['humanoid', 'humanoid'],
    ['switch from humanoid to orb', 'orb'],
    ['back to the orb', 'orb'],
    ['turn off the humanoid', 'orb'],
    ['exit sentinel mode', 'orb'],
    // what speech recognition made of "orb mode" on a real phone
    ['turn on OB mode', 'orb'],
    ['Turn on orb mode.', 'orb'],
    ['OB mode', 'orb'],
    ['give me the orbmode back', 'orb'],
    ['or mode', 'orb'],
    ['switch to all mode', 'orb'],
    ['go back to orbs', 'orb'],
    ['go back to OB', 'orb'],
    ['orb mode kar do', 'orb'],
    ['orb mode on karo', 'orb'],
    ['ऑर्ब मोड चालू करो', 'orb'],
    ['humanoid mode kar do', 'humanoid'],
    ['human ID mode', 'humanoid'],
    ['turn on android mode', 'humanoid'],
    ['ह्यूमनॉइड मोड', 'humanoid'],
    // the humanoid look is the fairy now
    ['switch to the fairy', 'humanoid'],
    ['fairy mode', 'humanoid'],
    ['turn off the fairy', 'orb'],
    ['요정으로 바꿔줘', 'humanoid'],
    ['지니야 요정 모드', 'humanoid'],
    ['휴머노이드로 바꿔', 'humanoid'],
    ['오브로 돌아가', 'orb'],
    ['원래 모습으로 돌아와', 'orb'],
    ['요정 꺼줘', 'orb'],
    ['오브에서 요정으로 바꿔 줘', 'humanoid'],
    ['요정에서 오브로 바꿔', 'orb'],
  ])('%s -> %s', (said, want) => expect(lookCommand(said)).toBe(want));

  it.each(['are you a humanoid', 'what is the orb', 'search for humanoid robots', 'open the camera', 'are you human', 'close it', 'turn off the lights', 'dark mode', 'turn on silent mode', 'airplane mode', 'all of it', 'or something else', 'go back to all songs', 'turn on battery saver mode', 'और बताओ', 'open Android settings', 'what is a fairy', '요정이 뭐야?', '불 꺼줘', '요정 이야기 찾아줘', '지니야 안녕'])(
    'leaves other requests alone: %s',
    (said) => expect(lookCommand(said)).toBeNull(),
  );
});

it('reads the look the AI chose', () => {
  expect(askedLook('[look:orb]')).toBe('orb');
  expect(askedLook('Of course. [Look: Humanoid]')).toBe('humanoid');
  expect(askedLook('Back to the red orb.')).toBe('orb'); // said without the tag, so nothing had changed
  expect(askedLook('Switching to my humanoid form.')).toBe('humanoid');
  expect(askedLook('Switching to my fairy form.')).toBe('humanoid');
  expect(askedLook('[look: fairy]')).toBe('humanoid');
  expect(askedLook('Take a look: orb weavers are spiders.')).toBeNull();
  expect(askedLook('I can go back to the orb if you like.')).toBeNull();
});

describe('withImage', () => {
  const msgs = [
    { role: 'system', content: 's' },
    { role: 'user', content: 'What is this?' },
  ];
  it('adds the picture to the last question only, without changing the history', () => {
    const out = withImage(msgs, 'data:image/jpeg;base64,x') as { content: unknown }[];
    expect(out[0]).toBe(msgs[0]);
    expect(out[1].content).toMatchObject([{ type: 'text' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,x' } }]);
    expect(msgs[1].content).toBe('What is this?');
  });
  it('sends plain text without a picture', () => expect(withImage(msgs, null)).toBe(msgs));
});

const px = (...rgb: number[]) => new Uint8ClampedArray([5, 4, 6, 255, ...rgb, 255]);

it('knows a camera that is still black from a dark scene', () => {
  expect(isBlack(px(0, 0, 0))).toBe(true);
  expect(isBlack(px(40, 22, 12))).toBe(false); // dark wood
});

it('draws the orb until the humanoid can be seen, and in the camera view', () => {
  expect(shownLook('humanoid', false, false)).toBe('orb');
  expect(shownLook('humanoid', true, false)).toBe('humanoid');
  expect(shownLook('humanoid', true, true)).toBe('orb');
  expect(shownLook('orb', true, false)).toBe('orb');
});

it('says the look change in the voice language', () => {
  expect(lookSaid('humanoid')).toBe('Switching to my fairy form.');
  expect(lookSaid('orb', 'en-US')).toBe('Back to the orb.');
  expect(lookSaid('humanoid', 'ko-KR')).toBe('요정 모습으로 바꿀게요.');
  expect(askedLook(lookSaid('humanoid'))).toBe('humanoid');
});
