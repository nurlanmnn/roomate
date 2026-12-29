/** The server returns at most this many rows when no page is asked for. */
const UNPAGED_CAP = 500;
const PAGE = 100;

type Page<T> = T[] | { items: T[]; total: number };
const itemsOf = <T,>(page: Page<T>): T[] => (Array.isArray(page) ? page : page.items);

/** Every row, not just the first 500: one request normally, further pages only when needed. */
export async function fetchAll<T extends { _id: string }>(
  request: (page?: { limit: number; skip: number }) => Promise<Page<T>>
): Promise<T[]> {
  const rows = itemsOf(await request());
  if (rows.length < UNPAGED_CAP) return rows;
  const byId = new Map(rows.map((row) => [row._id, row]));
  for (let skip = rows.length; ; skip += PAGE) {
    const next = itemsOf(await request({ limit: PAGE, skip }));
    next.forEach((row) => byId.set(row._id, row));
    if (next.length < PAGE) return [...byId.values()];
  }
}
