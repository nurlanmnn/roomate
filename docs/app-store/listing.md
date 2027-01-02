# App Store listing (English, U.S.)

Source of truth for the App Store Connect product page. Screenshots (6.3" slot, 1206 × 2622; Apple scales them for other iPhones) are in `screenshots/`, in upload order, and the app preview video (886 × 1920, 25 s, silent) is in `preview/`. Both were made on January 2, 2027 from the real app (the receipt look, build 39) in an iPhone simulator with fictional data on a local server. Simulator screenshots leave out the Dynamic Island.

The product page header (3840 × 1646) and the search results picture (3840 × 2560) are in `creative/`, made from `source/header.html` and `source/search.html`. Keep the important parts inside Apple's safe areas: x 1097, y 493, 1646 × 661 for the header; x 836, y 765, 2168 × 1030 for search. The search picture replaces the screenshots and video in search results.

To change a headline or a screen, edit `source/screenshots.html` or replace a file in `source/screens/`, then run `source/render.sh`. It renders and cuts all the pictures, header and search included. The video captions are in `source/captions.html`.

## Subtitle (30, set in App Information)

Split costs & run your home

## Promotional text (170)

Money, shopping and chores for your whole household, in one place. See who owes whom, what to buy and whose turn it is, at a glance.

## Description (4000)

Roomate keeps a shared home running smoothly. Everyone in the household sees the same balance, the same shopping list and the same chore rota, so nobody has to keep score.

SPLIT EVERY BILL
• Add an expense once and split it evenly or by custom amounts
• See exactly who owes whom, person by person
• Settle up and attach a photo of the payment as proof
• Track spending by category and month
• Use the currency your household uses

SHOP TOGETHER
• Keep separate lists, like groceries and the hardware store
• Add items in seconds, with quantities and units
• Tick items off as you shop, so everyone knows what is left

SHARE THE CHORES
• Set up rotating chores so turns move on automatically
• See whose turn it is today
• Keep house events like dinners and meetings on a shared calendar
• Get a reminder when it's your turn or an event is about to start

MADE FOR ANY SHARED HOME
• Flatmates, couples, families or students
• Create a household and invite others with a link
• Belong to more than one household and switch between them
• Light and dark mode
• Available in English, German, Spanish, French and Turkish

Roomate is fair and neutral: it shows the numbers, it doesn't take sides.

## Keywords (100)

roommate,flatmate,split,bills,expenses,chores,shopping list,household,rent,share,iou,settle,house

## URLs

- Support URL: https://roomate-api.vercel.app/legal/support (served by the backend)
- Privacy Policy URL: https://roomate-api.vercel.app/legal/privacy
- Terms of use (linked in the app; not a store field): https://roomate-api.vercel.app/legal/terms
- Marketing URL: none

## Copyright

2026 Nurlan Mammadli

## Category (App Information)

Primary: Lifestyle. Secondary: Finance.

## App Privacy answers (App Privacy section)

Matches `mobile/ios/RoommateApp/PrivacyInfo.xcprivacy` and the privacy policy; change all three together. Everything is linked to the user, used only for App Functionality, and never used for tracking.

| Data type | Why |
|---|---|
| Name, Email address | Account |
| Physical address | Optional household address |
| Photos or videos | Optional profile photo and payment photo |
| Other financial info | Expenses, balances and recorded payments (no card or bank details) |
| Other user content | Shopping lists, events, chores, notes |
| Customer support | Reports about another person, sent from the app |
| User ID, Device ID | Account and push notification token |

## Age rating answers (App Information)

Checked against Apple's definitions on December 30, 2026. The answers alone give 4+, but our terms require people to be at least 13 and Apple wants the rating to match, so in the last step choose "Override to Higher Age Rating" > 13+ (Brazil, Vietnam and Korea show their own label). If the minimum age in the terms changes, change this too.

| Question | Answer | Why |
|---|---|---|
| Parental controls, age assurance | No | None in the app |
| Unrestricted web access | No | Only our own legal pages open |
| User-generated content | Yes | People add names, photos and notes. They stay inside a private household, but answering yes matches the report and block tools |
| Social media | No | No feed, likes or public posts |
| Messaging and chat | No | Notes belong to an expense or event; people can't write to each other |
| Shared location | No | The app never reads the phone's location. The optional household address is typed in |
| Advertising | No | None |
| Dating and relationships | No | None |
| Mature themes, medical, sexual content, violence, gambling, contests, loot boxes | None | Not part of the app |

## Other settings

- Content rights: uses third-party content (address suggestions from Apple Maps, or OpenStreetMap when that is missing), with the right to use it.
- Release: manual, so it goes public only when we choose.
- Mainland China: left out; it needs two extra filings.
- Macs with Apple silicon and Apple Vision Pro: off (Pricing and Availability); the app has not been tested there.

## Export compliance

Only standard HTTPS encryption (`ITSAppUsesNonExemptEncryption` is `false`).

## App Review information

Sign-in required: yes. Use a dedicated demo account in a household with sample data; keep its password only in App Store Connect, never here.

Notes for the reviewer:

> Roomate helps people who share a home keep track of shared expenses, shopping, chores and events. The demo account is already in a household with sample data.
>
> Roomate does not move money. "I paid" only records that someone paid a roommate outside the app. There are no purchases or subscriptions.
>
> To try an invitation: tap the household name at the top of Home, then Invite your roommates. The link opens the app, or a web page with the code when the app is not installed.
>
> Notifications are optional and requested after joining a household. They cover new expenses, payments, events and chore turns, and can be turned off by category in Settings > Notifications.
>
> Content is private to a household that people join by invitation; nothing is public. To report someone: tap a person on Home, then Report. Reports reach us by email and we review them within 24 hours. To block someone (household owner): tap the household name at the top of Home, then Household settings > the ... button next to a member > Remove member > Remove and block. Terms of use, privacy policy and Contact us are in Settings.
>
> Account deletion: Settings > tap the name at the top > Delete account. A household the person owns has to be handed to another member (Household settings > ... > Make owner) or deleted first; the app says which one and opens its settings.
