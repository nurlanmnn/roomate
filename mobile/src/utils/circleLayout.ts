/**
 * Sizes and places the circles on Home. Kept free of React so it can be tested.
 * An open balance's area follows its amount, within limits, so a large debt can't dwarf everyone.
 * People you owe sit left of you, people who owe you sit right of you. With nothing open, all are equal.
 */
export type CirclePerson = { id: string; name: string; avatar?: string; amount?: number; owedToMe?: boolean; me?: boolean; /** A fixed roommate colour. */ hue?: number };
export type PlacedCircle = CirclePerson & { x: number; y: number; r: number };

const MAX_OPEN = 5;
/** Everyone drawn except you. */
const MAX_OTHERS = 6;
const GAP = 6;
/** Largest open circle, by how many are open. */
const LARGEST = [0, 108, 100, 94, 80, 72];
const SMALLEST_OPEN = 50;
const ME = 46;
const SETTLED = 36;
/** Everyone's size when nothing is open, by how many there are, and the rows they stand in. */
const EQUAL = [0, 96, 84, 76, 72, 56, 56, 46];
const ROWS = [[], [1], [2], [2, 1], [2, 2], [3, 2], [3, 3], [4, 3]];

export const isOpen = (p: CirclePerson) => !p.me && (p.amount ?? 0) >= 0.005;

/** -1 left of you, 1 right of you, 0 anywhere. */
const sideOf = (p: CirclePerson) => (isOpen(p) ? (p.owedToMe ? 1 : -1) : 0);

const pack = (circles: PlacedCircle[]) => {
  const me = circles.find((c) => c.me);
  const hold = () => {
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const a = circles[i];
        const b = circles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 0.01;
        const overlap = a.r + b.r + GAP - distance;
        if (overlap <= 0) continue;
        // The smaller one gives way more.
        const share = b.r / (a.r + b.r);
        a.x -= (dx / distance) * overlap * share;
        a.y -= (dy / distance) * overlap * share;
        b.x += (dx / distance) * overlap * (1 - share);
        b.y += (dy / distance) * overlap * (1 - share);
      }
    }
    if (!me) return;
    for (const c of circles) {
      const side = sideOf(c);
      const least = (c.r + me.r) * 0.5;
      if (side && (c.x - me.x) * side < least) c.x = me.x + side * least;
    }
  };
  for (let step = 0; step < 400; step++) {
    // Pulled together, harder up and down because the space is wide. The pull fades so it comes to rest.
    const pull = step < 260 ? 1 - step / 260 : 0;
    for (const c of circles) {
      c.x -= c.x * 0.03 * pull;
      c.y -= c.y * 0.07 * pull;
    }
    hold();
  }
};

/** Rows, each centred; a shorter row nests into the gaps of the one above. */
const line = (circles: PlacedCircle[]) => {
  const rows = ROWS[circles.length];
  const step = circles[0].r * 2 + GAP;
  const rise = rows.every((n) => n === rows[0]) ? step : step * 0.87;
  let next = 0;
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      circles[next].x = (i - (n - 1) / 2) * step;
      circles[next].y = row * rise;
      next += 1;
    }
  });
};

export const circleLayout = (people: CirclePerson[], width: number, maxHeight: number): { circles: PlacedCircle[]; height: number; hidden: number } => {
  const me = people.filter((p) => p.me);
  const open = people.filter(isOpen).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
  const shown = open.slice(0, MAX_OPEN);
  const settled = people.filter((p) => !p.me && !isOpen(p)).slice(0, MAX_OTHERS - shown.length);
  const largest = shown[0]?.amount ?? 1;
  const drawn = [...shown, ...me, ...settled];
  if (!drawn.length) return { circles: [], height: 0, hidden: 0 };

  const radius = (p: CirclePerson) => {
    if (!shown.length) return EQUAL[drawn.length];
    if (p.me) return ME;
    if (!isOpen(p)) return SETTLED;
    return Math.max(SMALLEST_OPEN, LARGEST[shown.length] * Math.sqrt((p.amount ?? 0) / largest));
  };

  let scale = 1;
  let circles: PlacedCircle[] = [];
  let box = { left: 0, top: 0, width: 0, height: 0 };
  for (let attempt = 0; attempt < 6; attempt++) {
    circles = drawn.map((p, i) => {
      const side = sideOf(p);
      // Turning by the golden angle spreads the start evenly, so nobody begins on top of anyone.
      const angle = i * 2.4 + 0.5;
      return { ...p, r: radius(p) * scale, x: side ? side * (90 + i * 12) : Math.cos(angle) * 40, y: Math.sin(angle) * (side ? 30 : 60) };
    });
    if (shown.length) pack(circles);
    else line(circles);
    const left = Math.min(...circles.map((c) => c.x - c.r));
    const right = Math.max(...circles.map((c) => c.x + c.r));
    const top = Math.min(...circles.map((c) => c.y - c.r));
    const bottom = Math.max(...circles.map((c) => c.y + c.r));
    box = { left, top, width: right - left, height: bottom - top };
    const fit = Math.min(width / box.width, maxHeight / box.height);
    if (fit >= 1) break;
    scale *= Math.min(0.97, fit);
  }
  const offset = (width - box.width) / 2 - box.left;
  return {
    circles: circles.map((c) => ({ ...c, x: c.x + offset, y: c.y - box.top })),
    height: Math.ceil(box.height),
    hidden: open.length - shown.length,
  };
};
