import { useCallback } from 'react';
import { Alert, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { getInviteUrl } from '../api/apiClient';
import { Household, householdsApi } from '../api/householdsApi';
import { useHousehold } from '../context/HouseholdContext';
import { useLanguage } from '../context/LanguageContext';

/** Long enough for a normal reply, short enough that the button never feels stuck. */
const REFRESH_WAIT_MS = 1500;

/** Shares or copies the selected household's invite. */
export const useInvite = () => {
  const { t } = useLanguage();
  const { selectedHousehold, setSelectedHousehold } = useHousehold();

  /** The owner may have changed the code since this phone last looked, and an old one lets nobody in. */
  const current = useCallback(async (): Promise<Household | null> => {
    if (!selectedHousehold) return null;
    const fresh = await Promise.race([
      householdsApi.getHousehold(selectedHousehold._id).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), REFRESH_WAIT_MS)),
    ]);
    if (!fresh) return selectedHousehold;
    if (fresh.joinCode !== selectedHousehold.joinCode) setSelectedHousehold(fresh);
    return fresh;
  }, [selectedHousehold, setSelectedHousehold]);

  const share = useCallback(async () => {
    const household = await current();
    if (!household) return;
    try {
      await Share.share({
        message: String(t('householdSettingsScreen.shareMessage', {
          household: household.name,
          link: getInviteUrl(household.joinCode),
          code: household.joinCode,
        })),
      });
    } catch {
      /* dismissed */
    }
  }, [current, t]);

  const copy = useCallback(async () => {
    const household = await current();
    if (!household) return;
    await Clipboard.setStringAsync(household.joinCode);
    Alert.alert(t('common.copied'), t('householdSettingsScreen.codeCopied'));
  }, [current, t]);

  return { share, copy };
};
