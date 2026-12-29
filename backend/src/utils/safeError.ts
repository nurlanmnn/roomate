/** Error details for logs, with emails, push tokens and session tokens masked. */
export const safeError = (error: unknown): string => {
  const text = error instanceof Error
    ? error.stack || `${error.name}: ${error.message}`
    : typeof error === 'string' ? error : JSON.stringify(error) ?? String(error);
  return text
    .replace(/[^\s"'<>:]+@[^\s"'<>,]+/g, '[email]')
    .replace(/Expo(nent)?PushToken\[[^\]]*\]/g, '[push token]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .slice(0, 2000);
};
