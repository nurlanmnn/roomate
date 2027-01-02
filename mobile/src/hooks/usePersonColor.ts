import { useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useHousehold } from '../context/HouseholdContext';
import { useThemeColors } from '../theme';
import { hashId, personHues } from '../utils/personHue';

export type PersonColor = { fill: string; ink: string };

/**
 * The colour that follows a person through the app. You are always the brand's cobalt.
 * `household` is for lists of other households; everywhere else it is the selected one.
 */
export const usePersonColor = (household?: { members: { _id: string }[] }) => {
  const { user } = useAuth();
  const { selectedHousehold } = useHousehold();
  const colors = useThemeColors();
  const members = (household ?? selectedHousehold)?.members;
  const me = user?._id;
  const hues = useMemo(() => personHues((members ?? []).map((m) => m._id), colors.people.length), [members, colors]);
  return useCallback((id?: string): PersonColor => {
    if (id && id === me) return { fill: colors.personYou, ink: colors.onPersonYou };
    // Someone who left.
    const hue = hues.get(id ?? '') ?? hashId(id ?? '') % colors.people.length;
    return { fill: colors.people[hue], ink: colors.onPerson };
  }, [hues, me, colors]);
};
