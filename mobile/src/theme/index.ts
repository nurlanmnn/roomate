import { useContext } from 'react';
import { PaperContext } from './surface';
import { getColors, colors as lightColors } from './colors';
import { useTheme as useThemeContext } from '../context/ThemeContext';

export { spacing, radii } from './spacing';
export { display, fontSizes, fontWeights, inputReset, lineHeights, DISPLAY_MAX_FONT_SCALE } from './typography';
export type { ThemeColors } from './colors';
export { shadows } from './shadows';
export {
  springs,
  spring,
  project,
  rubberband,
  PRESS_SCALE,
  useReduceMotion,
  useReduceTransparency,
  LEAVING,
} from './motion';
export type { SpringSpec } from './motion';
export { useTheme } from '../context/ThemeContext';

/** Height of the floating tab bar and its add button. */
export const TAB_BAR_SIZE = 62;
/** On a wide screen a page stops growing here and sits in the middle. */
export const PAGE_MAX_WIDTH = 600;

/**
 * Bottom room a tab screen leaves so its last row can scroll clear of the floating tab bar
 * (bar, home indicator, and a little air).
 */
export const TAB_BAR_HEIGHT = TAB_BAR_SIZE + 50;

export { PaperContext } from './surface';

/** The colours for where a component lies. A component that is itself a sheet asks for `paper`. */
export const useThemeColors = (surface?: 'paper') => {
  const onPaper = useContext(PaperContext);
  const { theme } = useThemeContext();
  return getColors(theme === 'dark', onPaper || surface === 'paper');
};

// Export colors for backward compatibility (light theme)
// This ensures colors is always available even if ThemeContext isn't ready
export const colors = lightColors;
