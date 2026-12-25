/** Hindi words people type or say in Latin letters. None of them is an English word. */
const HINGLISH =
  /\b(kya|kyu|kyun|kyon|hai|hain|nahi|nahin|mujhe|mera|meri|mere|tum|tumhara|aap|aapka|kaise|kaisa|kaun|kahan|kab|karo|karna|kar|raha|rahi|rahe|batao|bata|chahiye|accha|acha|theek|thik|haan|abhi|yaar|bhai|kitna|kitne|aur|mein|hoon|gaya|dikhao|chalao|kholo|bolo|suno|aaj|kal|mausam)\b/gi;

/** Is this sentence Hindi? One Hindi name in an English sentence doesn't make it Hindi. */
export function isHindi(text: string): boolean {
  const words = text.match(/[\p{L}\p{M}]+/gu) ?? [];
  const deva = words.filter((w) => /[\u0900-\u097f]/.test(w)).length;
  return deva > 0 && deva >= words.length / 3;
}

/** Is there Korean in this text? One Hangul letter is enough: an English voice cannot read any of it. */
export function isKorean(text: string): boolean {
  return /[\uac00-\ud7a3\u3131-\u318e]/.test(text);
}

/** "울트론", the name said in Korean, with what Korean adds after it when calling someone (아, 야, 님). */
export const KOREAN_WAKE = '(?:울트론|울트런|울뜨론|얼트론)(?:아|야|님)?';

/** Korean stop words: saying just one of these while Ultron talks stops it, with no reply. */
const KOREAN_STOP = new RegExp(`^\\s*(${KOREAN_WAKE}[\\s,]*)?(멈춰|그만|잠깐|조용히?|스톱)(\\s*(해|해요|해줘|해 줘|하세요))?[\\s.!,]*(${KOREAN_WAKE})?[\\s.!]*$`);
export const isKoreanStop = (said: string) => KOREAN_STOP.test(said);

/** "새 대화 시작해", "대화 잊어버려": a fresh conversation, said in Korean. */
const KOREAN_NEW_CHAT = new RegExp(`^\\s*(${KOREAN_WAKE}[\\s,]*)?(새\\s*(대화|채팅)(\\s*시작)?|(이|지금)?\\s*대화\\s*(잊어|지워))\\S*(\\s*(줘|요|주세요))?[\\s.!]*$`);
export const isKoreanNewChat = (said: string) => KOREAN_NEW_CHAT.test(said);

/** Added to the rules for one answer: the language of what was just said, so earlier talk in another one doesn't decide. */
export function replyIn(said: string, lang: string): string {
  if (!/^en/.test(lang)) return ''; // Hindi, Portuguese and Korean are chosen in Settings
  const words = said.match(/[\p{L}\p{M}]+/gu) ?? [];
  if (!words.length) return '';
  const hinglish = said.match(HINGLISH)?.length ?? 0;
  if (isHindi(said) || (hinglish >= 2 && hinglish >= words.length / 4) || (hinglish === 1 && words.length <= 3))
    return ' The user just spoke Hindi: answer this in simple Hindi, in Devanagari script.';
  if (words.some((w) => /[^\p{Script=Latin}\p{M}\u0900-\u097f]/u.test(w))) return ' Answer in the language of the user’s last message.';
  return ' The user just spoke English: answer this in English only, whatever language was used earlier.';
}
