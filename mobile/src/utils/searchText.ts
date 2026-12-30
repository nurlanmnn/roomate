/** Case and accents don't matter: "creme" finds "Crème", "sut" finds "Süt". */
const plain = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i').replace(/ß/g, 'ss');

/** Every word of the query appears somewhere, in any order. */
export const matchesSearch = (text: string, query: string): boolean => {
  const target = plain(text);
  return plain(query).split(/\s+/).filter(Boolean).every((word) => target.includes(word));
};
