/**
 * Quiet list palette: a plain ground, one cobalt accent, ink text. Colour belongs to people: each
 * roommate has one (`people`, through `usePersonColor`) and you are cobalt. Red and green only ever
 * mark the direction of money, and always next to words that say the same thing.
 *
 * `primary` is the interactive tint: safe as text or icon on `background` and `tint`, and as a
 * fill behind `onPrimary`. `tint` is the soft field (settled circles, icon buttons, sheets' chips).
 */
const lightColors = {
  // Ground and surfaces
  background: '#FFFFFF',
  backgroundGradient: ['#FFFFFF', '#FFFFFF'],
  // Quiet list: plain ground, the soft field, and the floating tab bar.
  canvas: '#FFFFFF',
  tint: '#EEF1F9',
  tabBar: '#FFFFFF',
  tabActive: '#E6EBF8',
  surface: '#FFFFFF',
  surfaceAlt: '#F3F5FA',
  surfaceElevated: '#FFFFFF',
  border: '#D5DAE6',
  borderLight: '#E4E7EE',

  // Ink
  text: '#10151F',
  textSecondary: '#535B6B',
  textTertiary: '#626A7C',
  muted: '#626A7C',
  ink: '#10151F',
  onInk: '#FFFFFF',

  // Brand and interactive
  primary: '#1D3BA8',
  primaryDark: '#162E86',
  primaryLight: '#3D5BD0',
  primarySoft: '#DCE3F8',
  primaryUltraSoft: '#EEF1FB',
  onPrimary: '#FFFFFF',

  // Logo: roof and roommate, then you
  logoRoof: '#1D3BA8',
  logoYou: '#93A8FF',

  // Roommates: one colour each, read with onPerson. None is the red or green of money.
  people: ['#FF9F5A', '#F5A3CF', '#6FCFC4', '#FFD15C', '#C3A6FF', '#8CC8FF', '#C9DB6B', '#E0B48C'],
  onPerson: '#10151F',
  personYou: '#1D3BA8',
  onPersonYou: '#FFFFFF',

  // Charts only
  marigold: '#F2B705',

  // Secondary hues kept for charts and category coding
  accent: '#3D5BD0',
  accentDark: '#1D3BA8',
  accentLight: '#7C93E4',
  accentSoft: '#DCE3F8',
  accentUltraSoft: '#EEF1FB',
  teal: '#3E4A63',
  tealSoft: '#E1E5EE',
  tealUltraSoft: '#F0F2F7',

  // States
  danger: '#C42F17',
  dangerSoft: '#FBE4DF',
  warning: '#8F6100',
  warningSoft: '#FDF3CF',
  warningUltraSoft: '#FEF9E6',
  success: '#1F7A4D',
  successSoft: '#DDF1E6',

  // Balance direction (always paired with a sign and a word, never colour alone)
  owed: '#1F6B45',
  owe: '#C42F17',

  shadow: 'rgba(16, 21, 31, 0.08)',
  shadowStrong: 'rgba(16, 21, 31, 0.16)',
};

const darkColors: typeof lightColors = {
  background: '#0D1122',
  backgroundGradient: ['#0D1122', '#0D1122'],
  canvas: '#0D1122',
  tint: '#181E36',
  tabBar: '#262E4D',
  tabActive: '#38426B',
  surface: '#0D1122',
  surfaceAlt: '#181E36',
  surfaceElevated: '#1E2540',
  border: '#38426B',
  borderLight: '#2B3352',

  text: '#FFFFFF',
  textSecondary: '#AAB3D3',
  textTertiary: '#8C96BB',
  muted: '#8C96BB',
  ink: '#FFFFFF',
  onInk: '#0D1122',

  primary: '#93A8FF',
  primaryDark: '#7C98FF',
  primaryLight: '#A3B7FF',
  primarySoft: '#1E2A5E',
  primaryUltraSoft: '#161F47',
  onPrimary: '#0D1122',

  logoRoof: '#FFFFFF',
  logoYou: '#93A8FF',

  // Roommates: one colour each, read with onPerson. None is the red or green of money.
  people: ['#FF9F5A', '#F5A3CF', '#6FCFC4', '#FFD15C', '#C3A6FF', '#8CC8FF', '#C9DB6B', '#E0B48C'],
  onPerson: '#10151F',
  personYou: '#3D5BD0',
  onPersonYou: '#FFFFFF',

  marigold: '#FFD84A',

  accent: '#A3B7FF',
  accentDark: '#7C98FF',
  accentLight: '#C4D1FF',
  accentSoft: '#1E2A5E',
  accentUltraSoft: '#161F47',
  teal: '#AAB3D3',
  tealSoft: '#252E57',
  tealUltraSoft: '#161D40',

  danger: '#FF8A76',
  dangerSoft: '#4A1D18',
  warning: '#F5C451',
  warningSoft: '#3A3212',
  warningUltraSoft: '#2A2510',
  success: '#5FD39A',
  successSoft: '#143D2B',

  owed: '#83D9AC',
  owe: '#FF8A76',

  shadow: 'rgba(0, 0, 0, 0.3)',
  shadowStrong: 'rgba(0, 0, 0, 0.5)',
};

export type ThemeColors = typeof lightColors;

export const getColors = (isDark: boolean): ThemeColors => {
  return isDark ? darkColors : lightColors;
};

// Light palette for the few call sites that cannot use the hook.
export const colors = lightColors;
