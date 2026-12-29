/** 24-hex id (Mongo ObjectId shape). Reuse it when retrying, so the server saves the record only once. */
export const newClientId = (): string =>
  Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') +
  Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
