import type { ReactNode } from 'react';

/**
 * Light markup inside a translated sentence, so a translation can move the bold word:
 * **word** is bold and [[Key]] is a keyboard key. t() gives the sentence, rich() draws it.
 */
export function rich(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\[\[[^\]]+\]\])/).map((part, i) =>
    part.startsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part.startsWith('[[') ? <kbd key={i}>{part.slice(2, -2)}</kbd> : part,
  );
}
