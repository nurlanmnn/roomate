const CODE = /^[A-Z0-9]{6,12}$/;

/** The code in an invite link: ours over https, or roomate://join/CODE. */
export const codeFromLink = (url: string): string | null => {
  const code = url.match(/^(?:roomate:\/\/|https?:\/\/[^/\s]+\/)join\/([A-Za-z0-9]+)(?:[/?#]|$)/i)?.[1].toUpperCase();
  return code && CODE.test(code) ? code : null;
};

/** The code in whatever someone typed or pasted: "k7m 2pq", a link, or the whole invite message. */
export const parseInviteCode = (text: string): string | null => {
  const link = text.match(/\S+\/join\/[A-Za-z0-9]+/)?.[0];
  if (link) return codeFromLink(link);
  const bare = text.replace(/[\s-]/g, '').toUpperCase();
  const labelled = text.match(/:\s*([A-Z0-9]{6,12})\b/)?.[1];
  return labelled ?? (CODE.test(bare) ? bare : null);
};
