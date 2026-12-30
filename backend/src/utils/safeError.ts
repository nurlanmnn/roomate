/** Error details for logs, with emails, push tokens and session tokens masked. */
export const safeError = (error: unknown): string => {
  const text = error instanceof Error
    ? error.stack || `${error.name}: ${error.message}`
    : typeof error === 'string' ? error : JSON.stringify(error, (key, value) =>
      key === 'pushDevices' ? '[push devices]' : key === 'pushToken' || key === 'token' ? '[push token]' : value) ?? String(error);
  return text
    .replace(/[^\s"'<>:]+@[^\s"'<>,]+/g, '[email]')
    .replace(/((?:pushDevices\.\d+\.token|pushToken|\btoken)[\s"':=]+)[^\s"',}]+/gi, '$1[push token]')
    .replace(/Expo(nent)?PushToken\[[^\]]*\]/g, '[push token]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]')
    .slice(0, 2000);
};
