/** The page at the server's own address. Its styles, script and pictures are in public/site. */
export const renderLandingPage = (publicUrl: string, appStoreId?: string): string => {
  const title = 'Roomate: split bills with your roommates';
  const description = 'Add what you paid and Roomate works out who owes what. Shopping and chores are in there too. For iPhone.';
  const get = `<div class="get">${appStoreId
    ? `<a class="button" href="https://apps.apple.com/app/id${appStoreId}">Get it on the App Store</a>`
    : '<span class="soon">Coming soon to iPhone</span>'}</div>`;
  const bill = (id: string, name: string, amount: string) => `
        <div class="row"><label for="${id}">${name}</label><span class="money">$<input id="${id}" value="${amount}" inputmode="decimal" autocomplete="off" maxlength="12"></span></div>`;
  const phone = (file: string, alt: string) =>
    `<div class="phone"><img src="/site/${file}.webp" width="640" height="1391" loading="lazy" alt="${alt}"></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="theme-color" content="#E3E9F7" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#0D1122" media="(prefers-color-scheme: dark)">${appStoreId ? `
  <meta name="apple-itunes-app" content="app-id=${appStoreId}">` : ''}
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${publicUrl}/site/share.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/site/icon.png">
  <link rel="apple-touch-icon" href="/site/icon.png">
  <link rel="preload" href="/site/gabarito-extrabold.woff" as="font" type="font/woff" crossorigin>
  <link rel="stylesheet" href="/site/home.css">
  <script src="/site/home.js" defer></script>
</head>
<body>
  <main>
    <div class="wrap hero">
      <div class="pitch">
        <div><a class="brand" href="/"><img src="/site/icon.png" alt="" width="36" height="36">Roomate</a></div>
        <h1>Split bills with the people you live with</h1>
        <p>Add what you paid and Roomate works out who owes what. The shopping list and the chores are in there too.</p>
        ${get}
      </div>
      <div class="paper bill">
        <h2>Try it with your bills</h2>${bill('rent', 'Rent', '1,500.00')}${bill('internet', 'Internet', '60.00')}${bill('groceries', 'Groceries', '96.00')}
        <hr class="cut">
        <div class="people"><span>People at home</span><span class="step"><button type="button" aria-label="One person fewer">&minus;</button><output>3</output><button type="button" aria-label="One more person">+</button></span></div>
        <p class="share" aria-live="polite">Your share <strong class="amount">$552.00</strong></p>
      </div>
    </div>

    <section class="bills">
      <div class="wrap">
        <div class="text">
          <h2>Know who owes what</h2>
          <p>Add a bill once and split it evenly or by custom amounts. Everyone at home sees the same balance.</p>
          <p>When someone pays you back, mark it down and the two of you are settled.</p>
        </div>
        <div class="pair">
          ${phone('home', 'The Home screen: Mia owes you $83.00, Leo owes you $49.50, you owe Sam $19.00. You are owed $113.50.')}
          ${phone('person', 'Mia owes you $83.00, with the bills between you listed below.')}
        </div>
      </div>
    </section>

    <div class="wrap rest">
      <section class="paper">
        <h2>One shopping list</h2>
        <p>Anyone can add to it. Tick things off in the shop, then add what you bought as an expense.</p>
        ${phone('shop-tick', 'A shared grocery list with coffee beans ticked off.')}
      </section>
      <section class="paper">
        <h2>Whose turn it is</h2>
        <p>Chores take turns by themselves, next to the dates everyone should know about.</p>
        ${phone('calendar', 'The calendar: today’s chores and who does each one, and a movie night at 8 PM.')}
      </section>
    </div>

    <div class="wrap end">
      <div class="paper slip">
        <div>
          <h2>Start with one bill</h2>
          <p>Make a household, send your roommates the link, and add the first thing you paid for. Roomate is free to use.</p>
          ${get}
        </div>
        <div class="stamp" aria-hidden="true">Settled</div>
      </div>
    </div>
  </main>
  <footer><div class="wrap"><span>Roomate</span><a href="/legal/support">Support</a><a href="/legal/privacy">Privacy</a><a href="/legal/terms">Terms</a></div></footer>
</body>
</html>`;
};
