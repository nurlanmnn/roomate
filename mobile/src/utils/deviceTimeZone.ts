/** Sent along so the server counts days and months by this phone's clock. */
export const deviceTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
