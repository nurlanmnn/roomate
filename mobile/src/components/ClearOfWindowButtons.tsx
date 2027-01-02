import React from 'react';
import { Dimensions, Keyboard, Platform, useWindowDimensions } from 'react-native';
import { SafeAreaCornerAdaptedInsetsContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';

// An iPad runs this app as an iPhone app, so `Platform.isPad` says no. Its screen gives it away: even
// iPhone Duo's is narrower than the smallest iPad's.
const { width: screenWidth, height: screenHeight } = Dimensions.get('screen');
const ON_IPAD = Platform.OS === 'ios' && Math.min(screenWidth, screenHeight) >= 700;

/** Room for iPadOS's resize and rotate buttons. They lie side by side, or stacked when the iPad is on its side. */
const BESIDE = 80;
const STACKED = 144;

type Props = {
  children: React.ReactNode;
  /** A sheet's button sits right above the keyboard, which covers the lower buttons anyway. */
  sheet?: boolean;
};

const Cleared: React.FC<Props> = ({ children, sheet }) => {
  const insets = React.useContext(SafeAreaInsetsContext);
  const adapted = React.useContext(SafeAreaCornerAdaptedInsetsContext);
  useWindowDimensions(); // Turning the iPad moves the buttons.
  const screen = Dimensions.get('screen');
  const [typing, setTyping] = React.useState(() => Keyboard.isVisible());
  // Only sheets listen: when one closes with its keyboard open, iPadOS may never say the keyboard went away.
  React.useEffect(() => {
    if (!sheet) return;
    const shown = Keyboard.addListener('keyboardWillShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardWillHide', () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, [sheet]);

  const top = Math.max(insets?.top ?? 0, adapted?.vertical.top ?? 0);
  const left = insets?.left ?? 0;
  const right = insets?.right ?? 0;
  const own = insets?.bottom ?? 0;
  const bottom = sheet && typing ? own : Math.max(own, screen.width > screen.height ? STACKED : BESIDE);
  const cleared = React.useMemo(() => ({ top, left, right, bottom }), [top, left, right, bottom]);
  return <SafeAreaInsetsContext.Provider value={cleared}>{children}</SafeAreaInsetsContext.Provider>;
};

/**
 * iPadOS lays its own buttons over an iPhone app's corners, on top of ours: back at the top left, add at the
 * bottom right. This counts them as taken space, like the clock. Goes right inside every SafeAreaProvider;
 * on iPhone it does nothing.
 */
export const ClearOfWindowButtons: React.FC<Props> = ({ children, sheet }) =>
  (ON_IPAD ? <Cleared sheet={sheet}>{children}</Cleared> : <>{children}</>);
