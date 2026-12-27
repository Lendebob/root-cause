// Checks a teacher's text for the usual signs of spam before it is saved. The Firestore rules repeat
// the link and length checks on the server, so a client that skips this file still cannot store a link.

export type SpamKey = 'spam.link' | 'spam.contact' | 'spam.repeat' | 'spam.shout';

/** Web addresses: a scheme, www., or a word followed by a common top-level domain. */
export const LINK = /(https?:|www\.|[a-z0-9-]+\.(com|net|org|ru|io|xyz|info|biz|top|click|shop|site|online|link|app|me|tk|ly|gg)([^a-z]|$))/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const PHONE = /(\+?\d[\s().-]?){9,}/;
const HANDLE = /(^|\s)@[A-Za-z0-9_]{4,}/;
const SAME_CHAR = /(.)\1{5,}/u;
const SAME_WORD = /(^|\s)(\S+)(\s+\2){3,}(\s|$)/iu;

function shouting(text: string): boolean {
  let letters = 0;
  let upper = 0;
  for (const ch of text) {
    const lower = ch.toLowerCase();
    if (lower === ch.toUpperCase()) continue; // not a cased letter: digits, CJK, Devanagari
    letters++;
    if (ch !== lower) upper++;
  }
  return letters >= 16 && upper / letters > 0.6;
}

/** Every sign of spam found in the texts, each once. */
export function spamProblems(texts: string[]): SpamKey[] {
  const found = new Set<SpamKey>();
  for (const text of texts) {
    if (LINK.test(text)) found.add('spam.link');
    if (EMAIL.test(text) || PHONE.test(text) || HANDLE.test(text)) found.add('spam.contact');
    if (SAME_CHAR.test(text) || SAME_WORD.test(text)) found.add('spam.repeat');
    if (shouting(text)) found.add('spam.shout');
  }
  return [...found];
}
