---
name: Roomate
description: Household money, shopping and chores as quiet lists on a plain ground, with one picture - the circles.
colors:
  canvas: "#FFFFFF"
  tint: "#EEF1F9"
  tab-bar: "#FFFFFF"
  tab-active: "#E6EBF8"
  border: "#D5DAE6"
  border-light: "#E4E7EE"
  text: "#10151F"
  text-secondary: "#535B6B"
  text-tertiary: "#626A7C"
  primary: "#1D3BA8"
  on-primary: "#FFFFFF"
  primary-soft: "#DCE3F8"
  marigold: "#F2B705"
  owed: "#1F6B45"
  owe: "#C42F17"
  danger: "#C42F17"
  success: "#1F7A4D"
  canvas-dark: "#0D1122"
  tint-dark: "#181E36"
  tab-bar-dark: "#262E4D"
  tab-active-dark: "#38426B"
  border-dark: "#38426B"
  border-light-dark: "#2B3352"
  text-dark: "#FFFFFF"
  text-secondary-dark: "#AAB3D3"
  text-tertiary-dark: "#8C96BB"
  primary-dark: "#93A8FF"
  on-primary-dark: "#0D1122"
  primary-soft-dark: "#1E2A5E"
  marigold-dark: "#FFD84A"
  owed-dark: "#83D9AC"
  owe-dark: "#FF8A76"
  danger-dark: "#FF8A76"
  success-dark: "#5FD39A"
typography:
  screen-title: { fontFamily: "System", fontSize: "28px", fontWeight: 700 }
  section-heading: { fontFamily: "System", fontSize: "20px", fontWeight: 700 }
  row-title: { fontFamily: "System", fontSize: "17px", fontWeight: 400, lineHeight: "22px" }
  row-value: { fontFamily: "System", fontSize: "15px", fontWeight: 400 }
  row-subtitle: { fontFamily: "System", fontSize: "14px", fontWeight: 400, lineHeight: "19px" }
  row-amount: { fontFamily: "System", fontSize: "17px", fontWeight: 600, fontFeature: "tnum" }
rounded:
  field: "14px"
  button: "26px"
  pill: "999px"
spacing:
  xxs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  xxl: "32px"
components:
  list-row: { textColor: "{colors.text}", typography: "{typography.row-title}", padding: "10px 24px", height: "60px" }
  button-primary: { backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", rounded: "{rounded.button}", height: "52px" }
  button-secondary: { backgroundColor: "{colors.tint}", textColor: "{colors.primary}", rounded: "{rounded.button}", height: "52px" }
  header-icon-button: { backgroundColor: "{colors.tint}", textColor: "{colors.text}", rounded: "{rounded.pill}", size: "44px" }
  input: { backgroundColor: "{colors.tint}", textColor: "{colors.text}", rounded: "{rounded.field}" }
---

# Design System: Roomate

Recorded from the code (tokens in `mobile/src/theme/`, components in `mobile/src/components/`). Platform: iOS first, Android later; Expo React Native. Units are points.

## Overview

**Direction: "Quiet list + circles."** Everything is a plain list set straight on the ground. The one picture in the app is **the circles**: one per person, larger the more money is open with them, all the same size when everyone is settled. They took over from the level (a tipping line) in December 2026, which had nothing to say once everyone was even. The direction replaced the "House Number" look (cobalt header plaque, condensed signage numerals, white cards on grey).

- One plain ground. No cards, boxes, shadows or gradients behind content.
- The circles appear on Home, on the welcome screen as a short moving story, and as a single circle before the first household. Nowhere else.
- One accent colour. System typeface for everything.
- The app states facts and never takes sides or nags.

## Colour

Screens read colours through `useThemeColors()`; never hard-code hex.

- **`canvas`**: the ground of every screen. **`tint`**: settled people's circles, inputs, secondary buttons, chips, round icon buttons.
- **`primary`**: links, active tab, filled button, selected day. Text on it is always `onPrimary`, never literal white (it is dark in dark mode).
- **`owed` / `owe`**: green and red mark the direction of money only, always beside words that say the same ("Mina owes you", "To Jonas").
- **`logoRoof` / `logoYou`**: the logo only: cobalt (white on dark) with a periwinkle second dot.
- **`marigold`**: one chart colour. Not interface decoration.
- Dark mode follows the phone. A manual choice in Settings > Appearance is kept.

## Typography

System face throughout, via `AppText`, so Dynamic Type works. Large figures cap growth at `DISPLAY_MAX_FONT_SCALE`. Titles 28 bold, section headings 20 bold in sentence case, rows 17 regular with 14 or 15 secondary text. Day headings inside a list are 14 to 15 semibold in `textSecondary`.

## Layout

- Content is inset `spacing.xl` (24) on both sides; hairlines share that inset.
- Rows are at least 60 high and grow instead of truncating. No separator under the last row of a run.
- Tab screens draw their own title with `ScreenHeader`; pushed screens get `PageHeader` (the app's own back button, not the system's). A page's title is never repeated as a heading beneath it.
- Forms are label on the left, value on the right. Create and edit open as sheets.
- The household lives behind its name on Home (`HouseholdSheet`: switch, invite, settings, create or join). Settings, behind the profile picture, is only about the person and the app.
- Long lists load 30 to 50 rows before offering more.

## Components

- **`Circles`** (Home, `utils/circleLayout.ts`): you in `primary`, open balances in `primarySoft` with name and amount, settled people small in `tint`. Those you owe sit left of you, those who owe you right. Area follows the amount within limits, so nobody is dwarfed or singled out; at most five open balances, the rest are counted under the button. Each circle is its own button with its own spoken sentence. `WelcomeCircles` tells the same story on the welcome screen, and its circles make way for a finger.
- **`ListRow`**, `CheckCircle`, `RowIcon`: the standard row. A tick is its own control outside the row's press area so VoiceOver can reach it.
- **`Group` / `GroupRow`**: the same look for settings-style rows.
- **`FloatingTabBar`**: four icon tabs in a floating pill plus a round "+" that adds whatever the current tab holds (expense, item, event). The highlight glides to the chosen tab and can be slid along the bar; the tab under it opens on release. Tab names are read by VoiceOver.
- **`PrimaryButton`**: 52 high, fully round. One filled button per view; the second is `outline` (tint fill).
- **`ChipRow`**: single choice; the chosen chip is filled.
- **`Amount` / `AmountField`**: money shrinks to fit and is never cut off with an ellipsis.
- **Calendar**: a week strip that opens to a month. Weeks start on Monday, like chore rotations. One dot means something is on.
- **Icons**: our own line set in `components/ui/Icon.tsx` (24-unit grid, one stroke weight); filled only for the active tab. No icon font, no emoji.
- **Forms** (`components/ui/Form.tsx`): title left and Cancel right, the main thing large (`NameField` or an amount), quiet rows (`FormRow`, `FormInputRow`), one button at the bottom. Full pages use `FormScreen`, which keeps that button above the keyboard. Delete sits under the button when editing, never on list rows.
- **Person page** (`PersonScreen`): every person on Home, Money and Settle up opens it. Balance, one payment button ("I paid X" or "X paid me"), and what happened between the two of you.
- Join facts with commas, not middle dots. A single row does not get its own section heading.

## Language, dates and money

- Five languages: en, de, fr, es, tr. Labels use each language's sentence case.
- Dates go through `shortDatePattern` ("Dec 28", "28. Dez.", "28 déc.").
- Money goes through `formatCurrency`, which uses the app's language and the phone's region.

## Accessibility

- AA contrast in both appearances; targets at least 44 by 44.
- Roles, labels and state on every control; headings carry the `header` role.
- Never signal money direction, done or an error by colour alone.
- Motion checks Reduce Motion.
