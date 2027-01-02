import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_BAR_HEIGHT, TAB_BAR_SIZE } from '../theme';

/** `TAB_BAR_HEIGHT`, or more where the bar has to float higher (an iPhone app on iPad). */
export const useTabBarSpace = () => Math.max(TAB_BAR_HEIGHT, useSafeAreaInsets().bottom + TAB_BAR_SIZE + 16);
