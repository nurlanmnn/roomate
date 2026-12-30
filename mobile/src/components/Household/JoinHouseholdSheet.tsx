import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, View } from 'react-native';
import { Household, householdsApi, InvitePreview } from '../../api/householdsApi';
import { useInvitation } from '../../context/InviteContext';
import { useLanguage } from '../../context/LanguageContext';
import { fontWeights, spacing, useThemeColors } from '../../theme';
import { authErrorMessage } from '../../utils/authErrorMessage';
import { parseInviteCode } from '../../utils/inviteCode';
import { AppText } from '../AppText';
import { BottomSheetModal } from '../ui/BottomSheetModal';
import { FormFooter, FormHeader, NameField } from '../ui/Form';

type Found = InvitePreview & { code: string };

/** Enter a code (or arrive with one from a link), see whose household it is, then join. */
export const JoinHouseholdSheet: React.FC<{ visible: boolean; onJoined: (household: Household) => void }> = ({ visible, onJoined }) => {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { pendingCode, stopJoining } = useInvitation();
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Replies to a sheet that was closed, or to an earlier code, are dropped. */
  const attempt = useRef(0);

  const code = parseInviteCode(text);

  const explain = useCallback((error: unknown) => {
    const response = (error as { response?: { status?: number; data?: { code?: string } } })?.response;
    if (response?.data?.code === 'BLOCKED') return t('household.blockedFromJoining');
    if (response?.data?.code === 'EMAIL_UNVERIFIED') return t('household.confirmEmailFirst');
    const status = response?.status;
    return status === 404 || status === 400 ? t('household.invalidCode') : authErrorMessage(error, t);
  }, [t]);

  const look = useCallback(async (wanted: string) => {
    const mine = ++attempt.current;
    setBusy(true);
    setProblem(null);
    try {
      const preview = await householdsApi.previewInvite(wanted);
      if (mine !== attempt.current) return;
      Keyboard.dismiss();
      setFound({ ...preview, code: wanted });
    } catch (error) {
      if (mine === attempt.current) setProblem(explain(error));
    } finally {
      if (mine === attempt.current) setBusy(false);
    }
  }, [explain]);

  // Each opening starts over, with the link's code already being looked up.
  useEffect(() => {
    if (!visible) return;
    setFound(null);
    setProblem(null);
    setBusy(false);
    setText(pendingCode ?? '');
    if (pendingCode) void look(pendingCode);
    return () => { attempt.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pendingCode]);

  const close = () => {
    Keyboard.dismiss();
    stopJoining();
  };

  const join = async () => {
    if (!found) return;
    const mine = ++attempt.current;
    setBusy(true);
    setProblem(null);
    try {
      const household = await householdsApi.joinHousehold({ joinCode: found.code });
      // Joined on the server even if the sheet was closed meanwhile, so follow through.
      stopJoining();
      onJoined(household);
    } catch (error) {
      if (mine !== attempt.current) return;
      setProblem(explain(error));
      setBusy(false);
    }
  };

  const members = found
    ? found.memberCount === 1 ? t('household.memberCountOne') : t('household.memberCount', { count: found.memberCount })
    : '';

  return (
    <BottomSheetModal visible={visible} closeLabel={t('common.close')} onClose={close}>
      <FormHeader title={found?.alreadyMember ? t('household.alreadyMember') : t('household.joinHousehold')} onCancel={close} />
      {found ? (
        <View style={styles.found} accessible>
          <AppText style={[styles.name, { color: colors.text }]} maxFontSizeMultiplier={1.4}>{found.name}</AppText>
          <AppText style={[styles.members, { color: colors.textSecondary }]}>{members}</AppText>
        </View>
      ) : busy && pendingCode ? (
        <View style={styles.looking}><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <NameField
          label={t('householdSettingsScreen.inviteCode')}
          value={text}
          onChangeText={(value) => {
            attempt.current += 1;
            setBusy(false);
            setProblem(null);
            // A pasted message or link becomes just its code.
            setText(/\/join\/|:/.test(value) ? parseInviteCode(value) ?? value : value.toUpperCase());
          }}
          placeholder={t('household.enterCode')}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          returnKeyType="go"
          onSubmitEditing={(e) => {
            const typed = parseInviteCode(e.nativeEvent.text);
            if (typed) void look(typed);
          }}
        />
      )}
      {problem ? (
        <AppText accessibilityRole="alert" style={[styles.problem, { color: colors.danger }]}>{problem}</AppText>
      ) : null}
      {found ? (
        <FormFooter title={found.alreadyMember ? t('household.openHousehold') : t('household.joinHousehold')} onPress={join} loading={busy} />
      ) : (
        <FormFooter title={t('common.continue')} onPress={() => { if (code) void look(code); }} loading={busy} disabled={!code} />
      )}
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  found: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  name: { fontSize: 24, lineHeight: 30, fontWeight: fontWeights.semibold, letterSpacing: -0.2 },
  members: { fontSize: 17, lineHeight: 22, marginTop: spacing.xxs },
  looking: { minHeight: 60, justifyContent: 'center' },
  problem: { fontSize: 15, lineHeight: 20, paddingHorizontal: spacing.xl, paddingBottom: spacing.xs },
});
