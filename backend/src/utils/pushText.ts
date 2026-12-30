export const PUSH_LANGUAGES = ['en', 'de', 'es', 'fr', 'tr'] as const;
export type PushLanguage = typeof PUSH_LANGUAGES[number];

export const pushLanguage = (value: unknown): PushLanguage =>
  PUSH_LANGUAGES.includes(value as PushLanguage) ? value as PushLanguage : 'en';

export const isPushTimeZone = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)*$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const pushTimeZone = (value: unknown): string => isPushTimeZone(value) ? value : 'UTC';

export type PushText =
  | { type: 'expense_added'; actor: string; description: string; amount: number; currency?: string }
  | { type: 'settlement_added'; actor: string; amount: number; currency?: string; received: boolean; counterparty?: string }
  | { type: 'event_added' | 'event_updated'; actor: string; title: string; date: Date }
  | { type: 'event_reminder'; title: string; date: Date }
  | { type: 'chore_turn'; name: string }
  | { type: 'debt_reminder'; creditor: string; amount: number; currency?: string }
  | { type: 'household_updated' | 'household_deleted' | 'member_removed' }
  | { type: 'member_added' | 'member_left'; name: string }
  | { type: 'owner_changed'; actor: string; left: boolean };

const locales: Record<PushLanguage, string> = {
  en: 'en-US', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', tr: 'tr-TR',
};

type Copy = {
  expense: (actor: string, description: string, money: string) => string;
  settlement: (actor: string, money: string, received: boolean, counterparty?: string) => string;
  event: (actor: string, title: string, date: string, updated: boolean) => string;
  reminder: (title: string, time: string) => string;
  chore: (name: string) => string;
  debt: (creditor: string, money: string) => string;
  household_updated: string;
  household_deleted: string;
  member_added: (name: string) => string;
  member_removed: string;
  member_left: (name: string) => string;
  owner_changed: (actor: string, left: boolean) => string;
};

const copy: Record<PushLanguage, Copy> = {
  en: {
    expense: (a, d, m) => `${a} added ${d}, ${m}`,
    settlement: (a, m, received, c) => received
      ? `${a} recorded that ${c || 'they'} paid you ${m}`
      : `${a} recorded your payment of ${m}${c ? ` to ${c}` : ''}`,
    event: (a, t, d, updated) => `${a} ${updated ? 'updated' : 'added'} ${t} for ${d}`,
    reminder: (t, d) => `${t} starts at ${d}`,
    chore: (n) => `It's your turn: ${n}`,
    debt: (n, m) => `You owe ${n} ${m}`,
    household_updated: 'The household details have been updated',
    household_deleted: 'The owner deleted the household',
    member_added: (n) => `${n} joined the household`,
    member_removed: 'You have been removed from the household',
    member_left: (n) => `${n} left the household`,
    owner_changed: (a, left) => left ? `${a} left, so you now own the household` : `${a} made you the owner of the household`,
  },
  de: {
    expense: (a, d, m) => `${a} hat ${d} für ${m} hinzugefügt`,
    settlement: (a, m, received, c) => received
      ? `${a} hat erfasst, ${c ? `dass ${c} Ihnen ${m} gezahlt hat` : `Ihnen ${m} gezahlt zu haben`}`
      : `${a} hat Ihre Zahlung von ${m}${c ? ` an ${c}` : ''} erfasst`,
    event: (a, t, d, updated) => `${a} hat ${t} für ${d} ${updated ? 'aktualisiert' : 'hinzugefügt'}`,
    reminder: (t, d) => `${t} beginnt um ${d}`,
    chore: (n) => `Sie sind an der Reihe: ${n}`,
    debt: (n, m) => `Sie schulden ${n} ${m}`,
    household_updated: 'Die Haushaltsdetails wurden aktualisiert',
    household_deleted: 'Der Haushalt wurde vom Eigentümer gelöscht',
    member_added: (n) => `${n} ist dem Haushalt beigetreten`,
    member_removed: 'Sie wurden aus dem Haushalt entfernt',
    member_left: (n) => `${n} hat den Haushalt verlassen`,
    owner_changed: (a, left) => left ? `${a} ist ausgezogen, der Haushalt gehört jetzt Ihnen` : `${a} hat Ihnen den Haushalt übergeben`,
  },
  es: {
    expense: (a, d, m) => `${a} añadió ${d} por ${m}`,
    settlement: (a, m, received, c) => received
      ? `${a} registró ${c ? `que ${c} te pagó` : 'haberte pagado'} ${m}`
      : `${a} registró tu pago de ${m}${c ? ` a ${c}` : ''}`,
    event: (a, t, d, updated) => `${a} ${updated ? 'actualizó' : 'añadió'} ${t} para ${d}`,
    reminder: (t, d) => `${t} empieza a las ${d}`,
    chore: (n) => `Es tu turno: ${n}`,
    debt: (n, m) => `Le debes ${m} a ${n}`,
    household_updated: 'Se actualizaron los detalles del hogar',
    household_deleted: 'El propietario eliminó el hogar',
    member_added: (n) => `${n} se unió al hogar`,
    member_removed: 'Te han eliminado del hogar',
    member_left: (n) => `${n} ha salido del hogar`,
    owner_changed: (a, left) => left ? `${a} ha salido y ahora el hogar es tuyo` : `${a} te ha cedido el hogar`,
  },
  fr: {
    expense: (a, d, m) => `${a} a ajouté ${d} pour ${m}`,
    settlement: (a, m, received, c) => received
      ? `${a} a enregistré ${c ? `que ${c} vous a payé` : 'vous avoir payé'} ${m}`
      : `${a} a enregistré votre paiement de ${m}${c ? ` à ${c}` : ''}`,
    event: (a, t, d, updated) => `${a} a ${updated ? 'mis à jour' : 'ajouté'} ${t} pour le ${d}`,
    reminder: (t, d) => `${t} commence à ${d}`,
    chore: (n) => `C’est votre tour : ${n}`,
    debt: (n, m) => `Vous devez ${m} à ${n}`,
    household_updated: 'Les détails du foyer ont été mis à jour',
    household_deleted: 'Le propriétaire a supprimé le foyer',
    member_added: (n) => `${n} a rejoint le foyer`,
    member_removed: 'Vous avez été retiré du foyer',
    member_left: (n) => `${n} a quitté le foyer`,
    owner_changed: (a, left) => left ? `${a} est parti(e), le foyer vous appartient désormais` : `${a} vous a confié le foyer`,
  },
  tr: {
    expense: (a, d, m) => `${a}, ${m} tutarında ${d} ekledi`,
    settlement: (a, m, received, c) => received
      ? `${a}, ${c ? `${c} tarafından sana yapılan` : 'sana yaptığı'} ${m} tutarındaki ödemeyi kaydetti`
      : `${a}, ${c ? `${c} için yaptığın` : 'yaptığın'} ${m} tutarındaki ödemeyi kaydetti`,
    event: (a, t, d, updated) => `${a}, ${d} için ${t} etkinliğini ${updated ? 'güncelledi' : 'ekledi'}`,
    reminder: (t, d) => `${t} başlıyor, saat ${d}`,
    chore: (n) => `Sıra sende: ${n}`,
    debt: (n, m) => `${n} için ${m} borcun var`,
    household_updated: 'Ev bilgileri güncellendi',
    household_deleted: 'Ev sahibi evi sildi',
    member_added: (n) => `${n} eve katıldı`,
    member_removed: 'Evden çıkarıldın',
    member_left: (n) => `${n} evden ayrıldı`,
    owner_changed: (a, left) => left ? `${a} ayrıldı, evin sahibi artık sizsiniz` : `${a} evin sahipliğini size devretti`,
  },
};

export const pushText = (text: PushText, language: unknown, timeZone: unknown): string => {
  const lang = pushLanguage(language);
  const locale = locales[lang];
  const words = copy[lang];
  const money = (amount: number, currency = 'USD') =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
  const date = (value: Date, withDate: boolean) => new Intl.DateTimeFormat(locale, {
    timeZone: pushTimeZone(timeZone),
    ...(withDate ? { weekday: 'short', month: 'short', day: 'numeric' } as const : {}),
    hour: 'numeric', minute: '2-digit',
  }).format(value);

  switch (text.type) {
    case 'expense_added': return words.expense(text.actor, text.description, money(text.amount, text.currency));
    case 'settlement_added': return words.settlement(text.actor, money(text.amount, text.currency), text.received, text.counterparty);
    case 'event_added':
    case 'event_updated': return words.event(text.actor, text.title, date(text.date, true), text.type === 'event_updated');
    case 'event_reminder': return words.reminder(text.title, date(text.date, false));
    case 'chore_turn': return words.chore(text.name);
    case 'debt_reminder': return words.debt(text.creditor, money(text.amount, text.currency));
    case 'member_added': return words.member_added(text.name);
    case 'member_left': return words.member_left(text.name);
    case 'owner_changed': return words.owner_changed(text.actor, text.left);
    default: return words[text.type];
  }
};
