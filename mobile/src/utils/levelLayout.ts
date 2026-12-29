/**
 * Where people sit on the level, and how far it tips. Kept free of React so it can be tested.
 * People you owe sit left of the middle, people who owe you sit right of it.
 */
export type LevelPerson = { id: string; name: string; avatar?: string; amount: number; owedToMe: boolean };
export type PlacedPerson = LevelPerson & { x: number };

const PER_SIDE = 2;
const MIN_RISE = 32;
const MAX_RISE = 104;

/** Largest debts first, at most two a side; `hidden` is how many open balances did not fit. */
export const placePeople = (people: LevelPerson[], width: number): { placed: PlacedPerson[]; hidden: number } => {
  const half = width / 2;
  const open = people.filter((p) => p.amount >= 0.005).sort((a, b) => b.amount - a.amount);
  const largest = open[0]?.amount ?? 1;
  const placed: PlacedPerson[] = [];
  for (const owedToMe of [false, true]) {
    const side = open.filter((p) => p.owedToMe === owedToMe).slice(0, PER_SIDE);
    side.forEach((p, i) => {
      // Alone, distance follows the amount. In a pair, the larger one takes the outside place.
      const reach = side.length === 1 ? 0.34 + 0.26 * (p.amount / largest) : i === 0 ? 0.7 : 0.24;
      placed.push({ ...p, x: Math.round(half + (owedToMe ? 1 : -1) * reach * half) });
    });
  }
  return { placed, hidden: open.length - placed.length };
};

/**
 * How much higher the right end is than the left, in points. Positive when you owe overall.
 * Follows the net as a share of everything open, so a large debt can't make it too steep.
 */
export const levelRise = (people: LevelPerson[]): number => {
  const gross = people.reduce((sum, p) => sum + p.amount, 0);
  const net = people.reduce((sum, p) => sum + (p.owedToMe ? -p.amount : p.amount), 0);
  if (gross < 0.005 || Math.abs(net) < 0.005) return 0;
  return Math.round(Math.sign(net) * (MIN_RISE + (MAX_RISE - MIN_RISE) * (Math.abs(net) / gross)));
};
