/**
 * Which of the roommate colours each person gets. Kept free of React so it can be tested.
 * It follows from the household's members alone, so every phone shows the same person in the same
 * colour, and nobody shares one until there are more people than colours.
 */
export const hashId = (id: string) => {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  // Ids made one after another differ only at the end: mix that into every bit.
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return (hash ^ (hash >>> 13)) >>> 0;
};

export const personHues = (ids: string[], count: number): Map<string, number> => {
  const hues = new Map<string, number>();
  const taken = new Set<number>();
  for (const id of ids) {
    if (hues.has(id)) continue;
    let hue = hashId(id) % count;
    if (taken.size < count) while (taken.has(hue)) hue = (hue + 1) % count;
    taken.add(hue);
    hues.set(id, hue);
  }
  return hues;
};
