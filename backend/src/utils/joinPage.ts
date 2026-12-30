const translations = {
  en: {
    heading: "You're invited to a household on Roomate",
    open: 'Open in Roomate',
    instructions: "Don't have the app yet? Install Roomate on your iPhone, then come back and open this link again, or enter this code:",
    invalid: "This link isn't right. Please check your invite link and try again.",
  },
  de: {
    heading: 'Sie sind zu einem Haushalt auf Roomate eingeladen',
    open: 'In Roomate öffnen',
    instructions: 'Sie haben die App noch nicht? Installieren Sie Roomate auf Ihrem iPhone. Kehren Sie dann zurück und öffnen Sie diesen Link erneut oder geben Sie diesen Code ein:',
    invalid: 'Dieser Link ist nicht richtig. Bitte prüfen Sie Ihren Einladungslink und versuchen Sie es erneut.',
  },
  es: {
    heading: 'Te han invitado a un hogar en Roomate',
    open: 'Abrir en Roomate',
    instructions: '¿Aún no tienes la app? Instala Roomate en tu iPhone, luego vuelve y abre este enlace de nuevo, o introduce este código:',
    invalid: 'Este enlace no es correcto. Revisa tu enlace de invitación e inténtalo de nuevo.',
  },
  fr: {
    heading: 'Vous êtes invité à rejoindre un foyer sur Roomate',
    open: 'Ouvrir dans Roomate',
    instructions: "Vous n’avez pas encore l’application ? Installez Roomate sur votre iPhone, puis revenez ouvrir ce lien ou saisissez ce code :",
    invalid: 'Ce lien est incorrect. Vérifiez votre lien d’invitation et réessayez.',
  },
  tr: {
    heading: 'Roomate’te bir eve davet edildiniz',
    open: 'Roomate’te aç',
    instructions: 'Uygulama henüz yüklü değil mi? iPhone’unuza Roomate’i yükleyin, ardından geri dönüp bu bağlantıyı yeniden açın veya şu kodu girin:',
    invalid: 'Bu bağlantı doğru değil. Lütfen davet bağlantınızı kontrol edip tekrar deneyin.',
  },
};

export const renderJoinPage = (code: string | null, language: string): string => {
  const lang = Object.prototype.hasOwnProperty.call(translations, language)
    ? language as keyof typeof translations
    : 'en';
  const copy = translations[lang];
  const joinCode = code && /^[A-Za-z0-9]{6,12}$/.test(code) ? code.toUpperCase() : null;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${joinCode ? copy.heading : copy.invalid}</title>
  <style>
    :root { color-scheme: light dark; --bg: #ffffff; --text: #0e1220; --primary: #1D3BA8; --button-text: #ffffff; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.6; }
    main { width: 100%; max-width: 32rem; margin: 0 auto; padding: 4rem 1.5rem; text-align: center; }
    h1 { margin: 0 0 2rem; font-size: clamp(1.75rem, 6vw, 2.5rem); line-height: 1.2; }
    .button { display: block; padding: 1rem 1.5rem; border-radius: 0.75rem; background: var(--primary); color: var(--button-text); font-weight: 600; text-decoration: none; }
    .button:focus-visible { outline: 3px solid var(--text); outline-offset: 4px; }
    p { margin: 2rem 0 1rem; }
    .code { display: block; font-size: clamp(1.5rem, 6vw, 2.5rem); font-weight: 700; letter-spacing: 0.08em; overflow-wrap: anywhere; user-select: all; -webkit-user-select: all; }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #0e1220; --text: #f1f5f9; --primary: #8ea2ff; --button-text: #0e1220; }
    }
  </style>
</head>
<body>
  <main>
    ${joinCode ? `<h1>${copy.heading}</h1>
    <a class="button" href="roomate://join/${joinCode}">${copy.open}</a>
    <p>${copy.instructions}</p>
    <span class="code">${joinCode}</span>` : `<h1>${copy.invalid}</h1>`}
  </main>
</body>
</html>`;
};
