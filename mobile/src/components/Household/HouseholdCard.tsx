import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { ListRow } from '../ui/ListRow';
import { useThemeColors } from '../../theme';
import { useLanguage } from '../../context/LanguageContext';
import { Household } from '../../api/householdsApi';

interface HouseholdCardProps {
  household: Household;
  /** The household the app is showing now. */
  current: boolean;
  separator?: boolean;
  onPress: () => void;
}

/** One household in the picker: its name, who lives there, and a tick on the open one. */
export const HouseholdCard: React.FC<HouseholdCardProps> = ({ household, current, separator, onPress }) => {
  const colors = useThemeColors();
  const { t } = useLanguage();
  const members = household.members ?? [];
  const countLabel = members.length === 1 ? t('household.memberCountOne') : t('household.memberCount', { count: members.length });

  return (
    <ListRow
      title={household.name}
      subtitle={household.address || countLabel}
      separator={separator}
      onPress={onPress}
      accessibilityLabel={[household.name, countLabel, household.address].filter(Boolean).join(', ')}
      accessibilityState={{ selected: current }}
      trailing={
        <View style={styles.trailing}>
          <View style={styles.stack}>
            {members.slice(0, 3).map((m, i) => (
              <View key={m._id ?? i} style={[styles.stackItem, i > 0 && styles.overlap, { borderColor: colors.canvas }]}>
                <Avatar userId={m._id} household={household} name={m.name} uri={m.avatarUrl} size={28} />
              </View>
            ))}
          </View>
          <View style={styles.tick}>{current ? <Icon name="check" color={colors.primary} /> : null}</View>
        </View>
      }
    />
  );
};

const styles = StyleSheet.create({
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderRadius: 16 },
  overlap: { marginLeft: -10 },
  tick: { width: 22 },
});
