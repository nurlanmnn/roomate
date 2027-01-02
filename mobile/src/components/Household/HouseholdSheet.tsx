import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Household, householdsApi } from '../../api/householdsApi';
import { useHousehold } from '../../context/HouseholdContext';
import { useInvitation } from '../../context/InviteContext';
import { useLanguage } from '../../context/LanguageContext';
import { useInvite } from '../../hooks/useInvite';
import { display, fontWeights, spacing, useThemeColors } from '../../theme';
import { dedupedFetch, getCached } from '../../utils/queryCache';
import { AppText } from '../AppText';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { Icon } from '../ui/Icon';
import { ListRow, RowIcon } from '../ui/ListRow';
import { HouseholdCard } from './HouseholdCard';

type HouseholdSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSwitch: (household: Household) => void;
  onOpenSettings: () => void;
  onCreate: () => void;
};

/** Everything about the household itself, behind its name on Home: switch, invite, settings, create or join another. */
export const HouseholdSheet: React.FC<HouseholdSheetProps> = ({ visible, onClose, onSwitch, onOpenSettings, onCreate }) => {
  const colors = useThemeColors('paper');
  const { t } = useLanguage();
  const { selectedHousehold, refreshHousehold } = useHousehold();
  const { startJoining } = useInvitation();
  const { share } = useInvite();
  const [households, setHouseholds] = useState<Household[]>([]);
  /** Runs once the sheet is gone: another popup can't open, nor the page be rebuilt, while it is leaving. */
  const next = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    next.current = null;
    void refreshHousehold();
    setHouseholds(getCached<Household[]>('households:list') ?? []);
    dedupedFetch<Household[]>('households:list', () => householdsApi.getHouseholds())
      .then((list) => { if (!cancelled) setHouseholds(list); })
      .catch(() => { /* The open household and the actions below still work. */ });
    return () => { cancelled = true; };
  }, [visible, refreshHousehold]);

  if (!selectedHousehold) return null;

  // The open household is always listed, in its latest form.
  const listed = households.some((h) => h._id === selectedHousehold._id)
    ? households.map((h) => (h._id === selectedHousehold._id ? selectedHousehold : h))
    : [selectedHousehold, ...households];

  const closeThen = (action?: () => void) => {
    next.current = action ?? null;
    onClose();
  };

  const dismissed = () => {
    const action = next.current;
    next.current = null;
    action?.();
  };

  return (
    <BottomSheetModal visible={visible} onClose={onClose} onDismissed={dismissed} closeLabel={t('common.close')}
      avoidKeyboard={false} style={[styles.sheet, { backgroundColor: colors.canvas }]}>
      <View style={styles.header}>
        <AppText accessibilityRole="header" style={[styles.title, { color: colors.text }]} maxFontSizeMultiplier={1.3}>
          {t('household.yourHouseholds')}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={onClose} hitSlop={8}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          <Icon name="close" size={22} color={colors.textSecondary} />
        </Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} bounces={false}>
        {listed.map((household, i) => (
          <HouseholdCard
            key={household._id}
            household={household}
            current={household._id === selectedHousehold._id}
            separator={i < listed.length - 1}
            onPress={() => closeThen(household._id === selectedHousehold._id ? undefined : () => onSwitch(household))}
          />
        ))}
        <View style={styles.actions}>
          {/* The share sheet opens over this one, which stays put behind it. */}
          <ListRow leading={<RowIcon name="share" />} title={t('home.setupInviteTitle')} onPress={() => { void share(); }} />
          <ListRow leading={<RowIcon name="home" />} title={t('settings.householdSettings')} chevron onPress={() => { onClose(); onOpenSettings(); }} />
          <ListRow leading={<RowIcon name="plus" />} title={t('household.createHousehold')} onPress={() => closeThen(onCreate)} />
          <ListRow leading={<RowIcon name="enter" />} title={t('household.joinWithCode')} separator={false} onPress={() => closeThen(startJoining)} />
        </View>
      </ScrollView>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: '85%' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  title: { flex: 1, fontSize: 28, lineHeight: 34, ...display.heavy, letterSpacing: -0.4 },
  close: { width: 44, height: 44, marginRight: -11, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingBottom: spacing.xxxl },
  actions: { marginTop: spacing.xl },
});
