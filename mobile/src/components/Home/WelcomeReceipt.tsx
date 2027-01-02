import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { Paper, ReceiptCut, ReceiptLine, SettledStamp } from '../ui/Receipt';
import { spring, springs, useReduceMotion } from '../../theme';
import { useLanguage } from '../../context/LanguageContext';

/** A sample month between four people. */
const BILLS = [['groceries', 48], ['utilities', 96], ['subscriptions', 30]] as const;
const PEOPLE = 4;
const LINE_MS = 750;
/** The stamp waits for the total to be read, then stays. */
const STAMP_MS = 1300;
const HOLD_MS = 3600;
const LAST = BILLS.length + 1;

const Written: React.FC<{ shown: boolean; still: boolean; children: React.ReactNode }> = ({ shown, still, children }) => {
  const ink = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => {
    if (still) ink.setValue(shown ? 1 : 0);
    else Animated.spring(ink, spring(springs.ui, { toValue: shown ? 1 : 0, restDisplacementThreshold: 0.01, restSpeedThreshold: 0.01 })).start();
  }, [shown, still, ink]);
  return (
    <Animated.View style={{ opacity: ink, transform: [{ translateY: ink.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }}>
      {children}
    </Animated.View>
  );
};

/** The welcome screen's picture: bills are written down, your share adds up, and it is stamped. Then again. */
export const WelcomeReceipt: React.FC<{ currency: string }> = ({ currency }) => {
  const { t } = useLanguage();
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const [step, setStep] = useState(0);
  const now = reduceMotion ? LAST : step;

  useEffect(() => {
    if (reduceMotion || !focused) return;
    const wait = step === LAST ? HOLD_MS : step === BILLS.length ? STAMP_MS : LINE_MS;
    const timer = setTimeout(() => setStep((s) => (s === LAST ? 0 : s + 1)), wait);
    return () => clearTimeout(timer);
  }, [step, reduceMotion, focused]);

  const share = BILLS.slice(0, now).reduce((sum, [, cost]) => sum + cost, 0) / PEOPLE;
  return (
    <Paper>
      {/* The ink steps back under the stamp, so both can be read. */}
      <View style={now === LAST && styles.stamped}>
      {BILLS.map(([category, cost], i) => (
        <Written key={category} shown={now > i} still={reduceMotion}>
          <ReceiptLine label={t(`categories.${category}`)} value={cost} currency={currency} />
        </Written>
      ))}
      <ReceiptCut />
      <ReceiptLine label={t('home.yourShare')} value={share} currency={currency} total />
      </View>
      {now === LAST ? (
        <View style={styles.stamp} pointerEvents="none">
          <SettledStamp label={t('home.settledShort')} land={!reduceMotion} delay={0} />
        </View>
      ) : null}
    </Paper>
  );
};

const styles = StyleSheet.create({
  stamped: { opacity: 0.3 },
  stamp: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
});
