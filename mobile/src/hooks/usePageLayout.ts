import { useMemo } from 'react';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAGE_MAX_WIDTH } from '../theme';

/**
 * Where a page's content goes. On a normal iPhone that is the whole width. iPhone Duo keeps its clock
 * in a strip down the right side: the page stays left of it, the tab bar goes into it, and on the big
 * inner screen the page is a column in the middle.
 */
export const usePageLayout = () => {
  const { width } = useSafeAreaFrame();
  const { top, left, right } = useSafeAreaInsets();
  const spare = Math.max(0, (width - left - right - PAGE_MAX_WIDTH) / 2);
  const marginLeft = left + spare;
  const marginRight = right + spare;
  return useMemo(() => ({
    /**
     * For a scroll view's content, so the sides still scroll. The layout does the centring itself: while a phone
     * folds, pages get their new width before these numbers change, and wide margins would squash them.
     */
    column: {
      width: '100%', maxWidth: PAGE_MAX_WIDTH + left + right, alignSelf: 'center', paddingLeft: left, paddingRight: right,
    } as const,
    /** Side margins for what stays put: headers, bars, sheets. */
    gutter: { marginLeft, marginRight },
    /** What is left between them. */
    width: width - marginLeft - marginRight,
    /** Width of the strip with the clock, when there is one wide enough for buttons. */
    rail: top === 0 && right >= 70 ? right : 0,
  }), [width, marginLeft, marginRight, top, left, right]);
};
