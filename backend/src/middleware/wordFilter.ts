import { NextFunction, Request, Response } from 'express';

/**
 * Stops slurs and strong abuse from being saved where housemates would see them, in the app's
 * five languages. Matches whole words only and errs on the side of letting text through: this is
 * a shopping list too, so "Pute" (turkey in German), "puto" (rice cake), "rape" (monkfish in
 * Spanish), "faggots" (British meatballs) and the like are left out on purpose. Reporting and
 * blocking cover the rest.
 */
const WORDS = new Set((
  // English
  'shit shits shitty bullshit bitch bitches bitchy whore whores slut sluts cunt cunts twat twats ' +
  'asshole assholes arsehole arseholes dickhead dickheads cocksucker cocksuckers pussy pussies ' +
  'nigga niggas niggaz retarded faggot kike kikes gook gooks wetback wetbacks porn porno blowjob blowjobs dildo kys ' +
  // Spanish
  'puta putas hijoputa hijaputa hijueputa coño cabrón cabron cabrones gilipollas mierda maricón ' +
  'maricon maricones pendejo pendejos pendeja pendejas ' +
  // German
  'fotze fotzen hure huren hurensohn arschloch arschlöcher wichser ficken gefickt fickt scheiße ' +
  'scheisse schlampe schlampen missgeburt kanake kanaken nutte nutten schwuchtel spast neger ' +
  // French
  'salope salopes salaud salauds connard connards connasse connasses enculé enculés enculer putain ' +
  'merde bougnoule bougnoules pédé pédés ' +
  // Turkish
  'orospu orospular orospunun siktir siktirgit sikerim sikeyim sikik amcık amına yarrak piç ibne ' +
  'ibneler kahpe pezevenk gavat götveren'
).split(' '));

/** Never part of an innocent word. */
const ANYWHERE = ['fuck'];
const STARTS = ['nigger'];

const PHRASES = [
  'kill yourself', 'kill your self', 'heil hitler', 'hijo de puta', 'chinga tu madre',
  'fils de pute', 'sale pute', 'nique ta mère', 'nique ta mere', 'orospu çocuğu',
];

const LOOKALIKES: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i',
};

const isBadWord = (word: string): boolean =>
  WORDS.has(word) || ANYWHERE.some((w) => word.includes(w)) || STARTS.some((w) => word.startsWith(w));

export function hasOffensiveWord(text: string): boolean {
  // "İ" lowercases to "i" plus a loose dot.
  const lower = text.normalize('NFKC').toLowerCase().replace(/\u0307|[\u200b-\u200d\u2060\ufeff]/g, '');
  const words = (lower.match(/[\p{L}\p{N}@$!]+/gu) ?? [])
    .map((w) => w.replace(/^!+|!+$/g, ''))
    .filter(Boolean);

  const variants = (word: string): string[] => {
    // Only undo look-alikes in words, never in plain numbers.
    const plain = /\p{L}/u.test(word) ? word.replace(/[013457@$!]/g, (c) => LOOKALIKES[c]) : word;
    // "fuuuuck", "shiiiit"
    return [word, plain, plain.replace(/(.)\1{2,}/gu, '$1')];
  };
  if (words.some((w) => variants(w).some(isBadWord))) return true;

  // "f u c k", "s.h.i.t"
  const spelledOut = words.map((w) => ([...w].length === 1 ? w : ' ')).join('').split(' ');
  if (spelledOut.some((w) => w.length > 3 && isBadWord(w))) return true;

  const sentence = ` ${words.join(' ')} `;
  return PHRASES.some((p) => sentence.includes(` ${p} `));
}

/** What people type for others to read. Addresses are left out: real streets have odd names. */
const FIELDS = ['name', 'title', 'description', 'note', 'category', 'method'];

const MESSAGES: Record<string, string> = {
  en: 'Please remove the offensive words and try again.',
  de: 'Bitte entferne die beleidigenden Wörter und versuche es noch einmal.',
  es: 'Quita las palabras ofensivas e inténtalo de nuevo.',
  fr: 'Retire les mots offensants et réessaie.',
  tr: 'Lütfen kaba sözleri çıkarıp tekrar dene.',
};

export function wordFilter(req: Request, res: Response, next: NextFunction): void {
  // Someone reporting abuse has to be able to quote it.
  const isReport = /^\/households\/[^/]+\/reports\/?$/i.test(req.path);
  const body = req.body as Record<string, unknown> | undefined;
  if (isReport || !body || typeof body !== 'object') return next();

  const offensive = FIELDS.some((field) => {
    const value = body[field];
    // Longer text than any field allows is turned down later anyway.
    return typeof value === 'string' && value.length <= 4000 && hasOffensiveWord(value);
  });
  if (!offensive) return next();

  const language = req.acceptsLanguages(Object.keys(MESSAGES)) || 'en';
  res.status(400).json({ error: MESSAGES[language], code: 'OFFENSIVE_WORDS' });
}
