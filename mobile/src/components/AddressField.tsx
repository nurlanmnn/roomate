import React from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, View } from 'react-native';
import { Icon, IconName } from './ui/Icon';
import { AppText } from './AppText';
import { FormTextInput } from './FormTextInput';
import { useLanguage } from '../context/LanguageContext';
import { useThemeColors, spacing } from '../theme';
import { geoApi, AddressLocation, AddressSearchResult, AddressSuggestion } from '../api/geoApi';
import { TEXT_LIMITS } from '../constants/limits';

type AddressFieldProps = {
  label: string;
  value: string;
  /** Present when the current text was picked from a suggestion. */
  location: AddressLocation | null | undefined;
  /** Typing clears the location; picking a suggestion sets text and location together. */
  onChange: (text: string, location: AddressLocation | null) => void;
  placeholder?: string;
  /** boxed: a standalone field (sheets). inset: a row inside a `Group`. */
  variant?: 'boxed' | 'inset';
  editable?: boolean;
  /** The field gained or lost focus, e.g. to make room for the suggestions. */
  onFocusChange?: (focused: boolean) => void;
};

const MIN_QUERY = 3;
const DEBOUNCE_MS = 200;
const MAX_SHOWN = 5;

type Status = 'idle' | 'checking' | 'searching' | 'results' | 'empty' | 'failed';

/**
 * Address input that checks what is typed against Apple Maps (or OpenStreetMap when that is missing). Suggestions appear under the
 * field after three characters; picking one fills the field and marks it verified. A typed
 * address that matches nothing can still be saved, and says plainly that it is not verified.
 */
export const AddressField: React.FC<AddressFieldProps> = ({
  label,
  value,
  location,
  onChange,
  placeholder,
  variant = 'boxed',
  editable = true,
  onFocusChange,
}) => {
  const colors = useThemeColors();
  const { t, language } = useLanguage();
  const [focused, setFocused] = React.useState(false);
  const [status, setStatus] = React.useState<Status>('idle');
  const [results, setResults] = React.useState<AddressSuggestion[]>([]);
  const [source, setSource] = React.useState<AddressSearchResult['source']>('osm');
  const requestRef = React.useRef<AbortController | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const inset = variant === 'inset';
  const verified = Boolean(location) && value.trim().length > 0;

  const cancelPending = React.useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    requestRef.current?.abort();
    requestRef.current = null;
  }, []);

  React.useEffect(() => cancelPending, [cancelPending]);

  const search = React.useCallback(
    (query: string) => {
      cancelPending();
      const q = query.trim();
      if (q.length < MIN_QUERY) {
        setStatus('idle');
        setResults([]);
        return;
      }
      setStatus('searching');
      timerRef.current = setTimeout(async () => {
        const controller = new AbortController();
        requestRef.current = controller;
        try {
          const found = await geoApi.searchAddress(q, language, controller.signal);
          if (controller.signal.aborted) return;
          setResults(found.suggestions.slice(0, MAX_SHOWN));
          setSource(found.source);
          setStatus(found.suggestions.length > 0 ? 'results' : 'empty');
        } catch {
          if (controller.signal.aborted) return;
          setResults([]);
          setStatus('failed');
        }
      }, DEBOUNCE_MS);
    },
    [cancelPending, language]
  );

  const handleChangeText = (text: string) => {
    onChange(text, null);
    search(text);
  };

  const handlePick = async (s: AddressSuggestion) => {
    cancelPending();
    const controller = new AbortController();
    requestRef.current = controller;
    Keyboard.dismiss();
    setResults([]);
    onChange(s.label.slice(0, TEXT_LIMITS.address), s.location);
    if (s.location) {
      setStatus('idle');
      return;
    }
    setStatus('checking');
    try {
      const picked = await geoApi.resolveAddress(s);
      // Typed over in the meantime: what is typed now wins.
      if (controller.signal.aborted) return;
      onChange(picked.label.slice(0, TEXT_LIMITS.address), picked.location);
      setStatus('idle');
    } catch {
      if (!controller.signal.aborted) setStatus('failed');
    }
  };

  // The last matches stay up while the next ones load, so the list doesn't blink on every letter.
  const showList = focused && results.length > 0 && (status === 'results' || status === 'searching') && !verified;
  const hasText = value.trim().length > 0;

  let note: { icon: IconName | null; text: string; color: string } | null = null;
  if (verified) {
    note = { icon: 'check-circle', text: t('address.verified'), color: colors.primary };
  } else if (showList) {
    note = null;
  } else if (status === 'checking' || (focused && status === 'searching')) {
    note = { icon: null, text: t('address.searching'), color: colors.textSecondary };
  } else if (status === 'failed' && hasText) {
    note = { icon: 'offline', text: t('address.lookupFailed'), color: colors.textSecondary };
  } else if (status === 'empty' && hasText) {
    note = { icon: 'alert', text: t('address.noMatches'), color: colors.textSecondary };
  } else if (hasText) {
    note = { icon: 'alert', text: t('address.notVerified'), color: colors.textSecondary };
  }

  return (
    <View>
      <FormTextInput
        label={label}
        value={value} maxLength={TEXT_LIMITS.address}
        onChangeText={handleChangeText}
        placeholder={placeholder}
        variant="inset"
        editable={editable}
        autoCapitalize="words"
        autoCorrect={false}
        textContentType="fullStreetAddress"
        autoComplete="street-address"
        returnKeyType="done"
        containerStyle={{ ...(!inset ? styles.standaloneField : {}), ...(note || showList ? styles.tightBottom : {}) }}
        onFocus={() => {
          setFocused(true);
          onFocusChange?.(true);
          if (!verified && value.trim().length >= MIN_QUERY && status === 'idle') search(value);
        }}
        onBlur={() => {
          setFocused(false);
          onFocusChange?.(false);
        }}
      />

      {showList ? (
        <View
          style={[
            styles.list,
            inset ? styles.listInset : styles.listBoxed,
          ]}
          accessibilityLabel={t('address.suggestions')}
        >
          {results.map((s, i) => (
            <Pressable
              key={s.id || s.label}
              onPress={() => void handlePick(s)}
              accessibilityRole="button"
              accessibilityLabel={s.label}
              accessibilityHint={t('address.pickHint')}
              style={({ pressed }) => [
                styles.suggestion,
                !inset && styles.standaloneSuggestion,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={styles.pin}><Icon name="pin" size={18} color={colors.textSecondary} /></View>
              <View style={styles.suggestionText}>
                <AppText style={[styles.line1, { color: colors.text }]} numberOfLines={2}>
                  {s.line1 || s.label}
                </AppText>
                {s.line2 ? (
                  <AppText style={[styles.line2, { color: colors.textSecondary }]} numberOfLines={2}>
                    {s.line2}
                  </AppText>
                ) : null}
              </View>
            </Pressable>
          ))}
          {source === 'osm' ? (
            <AppText style={[styles.attribution, { color: colors.textTertiary }]}>{t('address.attribution')}</AppText>
          ) : null}
        </View>
      ) : null}

      {note ? (
        <View style={[styles.note, inset ? styles.noteInset : styles.noteBoxed]} accessibilityLiveRegion="polite">
          {note.icon ? (
            <Icon name={note.icon} size={15} color={note.color} />
          ) : (
            <ActivityIndicator size="small" color={colors.textSecondary} style={styles.spinner} />
          )}
          <AppText style={[styles.noteText, { color: note.color }]}>{note.text}</AppText>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  standaloneField: {
    paddingHorizontal: 0,
  },
  tightBottom: {
    marginBottom: 0,
  },
  list: {
    overflow: 'hidden',
  },
  listBoxed: {
    marginTop: spacing.xs,
  },
  listInset: {
    // Suggestion pins line up with the field's text column.
    marginHorizontal: spacing.md - spacing.sm,
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    minHeight: 60,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  standaloneSuggestion: { paddingHorizontal: 0 },
  pin: {
    marginTop: 1,
  },
  suggestionText: {
    flex: 1,
    minWidth: 0,
  },
  line1: {
    fontSize: 17,
  },
  line2: {
    fontSize: 14,
    marginTop: 1,
  },
  attribution: {
    fontSize: 10,
    textAlign: 'right',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs + 2,
  },
  noteBoxed: {
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
  noteInset: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  spinner: {
    transform: [{ scale: 0.7 }],
    width: 15,
    height: 15,
  },
  noteText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 16,
  },
});
