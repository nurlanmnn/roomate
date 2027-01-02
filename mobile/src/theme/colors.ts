/**
 * Quiet list palette: a plain ground, one cobalt accent, ink text. Money is written on
 * receipts: white `paper` lying on a pale blue ground. These are
 * the ground's colours; inside a receipt or a sheet, `paperLight` and `paperDark` take over. Red and green only ever mark the direction of
 * money, and always next to words that say the same thing.
 *
 * `primary` is the interactive tint: safe as text or icon on `background` and `tint`, and as a
 * fill behind `onPrimary`. `tint` is the soft field (settled circles, icon buttons, sheets' chips).
 */
const lightColors = {
  // Ground and surfaces
  background: '#E3E9F7',
  backgroundGradient: ['#E3E9F7', '#E3E9F7'],
  // Quiet list: the ground, fields and round buttons on it, and the floating tab bar.
  canvas: '#E3E9F7',
  paper: '#FFFFFF',
  /** Behind initials: shows on paper and on the ground. */
  initials: '#C8D4F7',
  tint: '#FFFFFF',
  tabBar: '#FFFFFF',
  tabActive: '#E6EBF8',
  surface: '#FFFFFF',
  surfaceAlt: '#F3F5FA',
  surfaceElevated: '#FFFFFF',
  border: '#C1CBE3',
  borderLight: '#CFD7EA',

  // Ink
  text: '#10151F',
  textSecondary: '#535B6B',
  textTertiary: '#5A6275',
  muted: '#5A6275',
  ink: '#10151F',
  onInk: '#FFFFFF',

  // Brand and interactive
  primary: '#1D3BA8',
  primaryDark: '#162E86',
  primaryLight: '#3D5BD0',
  primarySoft: '#CBD6F6',
  primaryUltraSoft: '#EEF1FB',
  onPrimary: '#FFFFFF',

  // Logo: roof and roommate, then you
  logoRoof: '#1D3BA8',
  logoYou: '#93A8FF',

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
  paper: '#1D2544',
  initials: '#2C3A78',
  tint: '#1D2544',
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

const paperLight: ThemeColors = {
  ...lightColors, background: '#FFFFFF', canvas: '#FFFFFF', tint: '#EEF1F9', border: '#D5DAE6', borderLight: '#E4E7EE', primarySoft: '#DCE3F8',
};
const paperDark: ThemeColors = { ...darkColors, background: '#1D2544', canvas: '#1D2544', tint: '#2B3560', border: '#43507F', borderLight: '#36416C' };

export const getColors = (isDark: boolean, onPaper = false): ThemeColors =>
  onPaper ? (isDark ? paperDark : paperLight) : isDark ? darkColors : lightColors;

// Light palette for the few call sites that cannot use the hook.
export const colors = lightColors;
