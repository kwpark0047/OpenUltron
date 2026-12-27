// The small time line under each chat message: "오후 2:50" in Korean, "2:50 PM" in English.
// A message from another day also gets its date, so a scrolled-back history still reads.
import { uiLang } from './i18n';

function locale(): string {
  return uiLang() === 'ko' ? 'ko-KR' : 'en-US';
}

/** The time a message was sent, with the date in front when it isn't today. */
export function messageTime(at: number, now: number = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
  if (sameDay(d, new Date(now))) return time;
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const date = d.toLocaleDateString(locale(), sameYear ? { month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' });
  return `${date} ${time}`;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Lines without a time get the one from the line at the same place before (a reply that is
 *  still streaming keeps the time it started), or now. */
export function stampLines<T extends { at?: number; role: string }>(prev: T[], next: T[], now: number = Date.now()): T[] {
  let changed = false;
  const out = next.map((line, i) => {
    if (line.at) return line;
    changed = true;
    const before = prev[i];
    return { ...line, at: before && before.role === line.role && before.at ? before.at : now };
  });
  return changed ? out : next;
}
