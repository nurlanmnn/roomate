import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  TextInput,
  View,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
  Platform,
  Modal,
  Animated,
  PanResponder,
  Dimensions,
} from 'react-native';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Amount } from '../../components/ui/Amount';
import { AmountField } from '../../components/ui/AmountField';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { useHousehold } from '../../context/HouseholdContext';
import { useAuth } from '../../context/AuthContext';
import { expensesApi, Expense, ExpenseShare, PairwiseBalance } from '../../api/expensesApi';
import { expenseTemplatesApi, ExpenseTemplate } from '../../api/expenseTemplatesApi';
import { PrimaryButton } from '../../components/PrimaryButton';
import { formatCurrency } from '../../utils/formatCurrency';
import { useHouseholdCurrency } from '../../utils/useHouseholdCurrency';
import { getCurrencyOption } from '../../constants/currencies';
import { Avatar } from '../../components/ui/Avatar';
import { useThemeColors, useTheme, project, spring, springs, useReduceMotion, fontWeights, spacing } from '../../theme';
import { EXPENSE_CATEGORIES, getCategoryById, getExpenseCategoryLabel } from '../../constants/expenseCategories';
import { Icon } from '../../components/ui/Icon';
import { FormScreen, FormHeader, NameField, FormRow, FormInputRow, FormFooter } from '../../components/ui/Form';
import { AppText } from '../../components/AppText';
import { BottomSheetModal } from '../../components/ui/BottomSheetModal';
import { useLanguage } from '../../context/LanguageContext';
import { invalidateCache, updateCached } from '../../utils/queryCache';
import { toBcp47Locale } from '../../utils/dateLocales';
import { cleanAmountInput, parseAmount, parseCents, splitEvenly } from '../../utils/money';
import { newClientId } from '../../utils/clientId';

/** Mirrors the snapshot shape cached by ExpensesScreen — keep in sync. */
type ExpensesSnapshot = {
  expenses: Expense[];
  total: number;
  balances: PairwiseBalance[];
  mode: boolean;
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const EDGE_SWIPE_WIDTH = 24; // iOS-like left edge swipe region

type CreateExpenseRoute = { params?: { expense?: Expense; prefill?: { description?: string; category?: string } } };

export const CreateExpenseScreen: React.FC<{ navigation: any; route: CreateExpenseRoute }> = ({ navigation, route }) => {
  const { selectedHousehold } = useHousehold();
  const { user } = useAuth();
  const colors = useThemeColors();
  const { theme } = useTheme();
  const { t, language } = useLanguage();
  const intlLocale = useMemo(() => toBcp47Locale(language), [language]);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  // On iOS this screen is a sheet: its top is already below the status bar, and the keyboard
  // maths needs the gap above it.
  const currency = useHouseholdCurrency();
  const currencySymbol = getCurrencyOption(currency).symbol;
  const editingExpense: Expense | undefined = route?.params?.expense;
  const isEditing = !!editingExpense;
  const [description, setDescription] = useState(() => isEditing ? '' : route?.params?.prefill?.description ?? '');
  const defaultsHouseholdRef = useRef<string | null>(null);
  const [totalAmount, setTotalAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [date, setDate] = useState(new Date());
  const [category, setCategory] = useState<string>(() => isEditing ? '' : route?.params?.prefill?.category ?? '');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
  const [splitMethod, setSplitMethod] = useState<'even' | 'manual'>('even');
  const [manualShares, setManualShares] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  // Blocks a second tap before the button re-renders; the id makes a retry safe.
  const submittingRef = useRef(false);
  const clientIdRef = useRef(newClientId());
  const [templates, setTemplates] = useState<ExpenseTemplate[]>([]);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [showEditTemplateModal, setShowEditTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ExpenseTemplate | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);
  const [activePicker, setActivePicker] = useState<'paidBy' | 'split' | 'date' | 'category' | null>(null);

  // Prefill when editing
  useEffect(() => {
    if (!editingExpense || !selectedHousehold) return;

    setDescription(editingExpense.description || '');
    setTotalAmount(editingExpense.totalAmount ? String(editingExpense.totalAmount) : '');
    setPaidBy(
      typeof (editingExpense.paidBy as any) === 'string'
        ? (editingExpense.paidBy as any)
        : (editingExpense.paidBy as any)?._id || ''
    );
    setDate(new Date(editingExpense.date));

    const matchedCategory = EXPENSE_CATEGORIES.find(
      (c) => c.name === editingExpense.category || c.id === editingExpense.category
    );
    setCategory(matchedCategory?.id || '');

    const participantIds = editingExpense.participants.map((p: any) =>
      typeof p === 'string' ? p : p._id
    );
    // Fallback: ensure we include any share userIds (in case participants array is partial)
    const shareIds = editingExpense.shares
      .map((s: any) => (typeof s.userId === 'string' ? s.userId : s.userId?._id))
      .filter(Boolean) as string[];
    const allIds = Array.from(new Set([...(participantIds || []), ...shareIds]));
    setSelectedParticipants(allIds);

    setSplitMethod(editingExpense.splitMethod);
    if (editingExpense.splitMethod === 'manual') {
      const sharesMap: Record<string, string> = {};
      editingExpense.shares.forEach((s) => {
        const uid = typeof s.userId === 'string' ? s.userId : (s.userId as any)?._id;
        if (uid) {
          sharesMap[uid] = s.amount.toString();
        }
      });
      setManualShares(sharesMap);
    } else {
      setManualShares({});
    }
  }, [editingExpense, selectedHousehold]);

  // Swipe-to-dismiss for the Load Template modal (matches iOS "swipe back" feel)
  const templateModalTranslateX = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // Reset translation whenever the modal is opened
    if (showTemplatesModal) {
      templateModalTranslateX.setValue(0);
    }
  }, [showTemplatesModal, templateModalTranslateX]);

  const animateTemplateTo = (toValue: number, velocity = 0, onComplete?: () => void) => {
    if (reduceMotionRef.current) {
      templateModalTranslateX.setValue(toValue);
      onComplete?.();
      return;
    }
    Animated.spring(templateModalTranslateX, spring(velocity ? springs.momentum : springs.ui, { toValue, velocity, useNativeDriver: false }))
      .start(({ finished }) => { if (finished) onComplete?.(); });
  };

  const dismissTemplatesModal = (velocity = 0) => {
    animateTemplateTo(SCREEN_WIDTH, velocity, () => setShowTemplatesModal(false));
  };

  const templatesModalPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (evt) => {
        // Only start tracking if touch begins near the left edge (iOS back gesture)
        const x = evt.nativeEvent.pageX ?? evt.nativeEvent.locationX ?? 9999;
        return x <= EDGE_SWIPE_WIDTH;
      },
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        const x0 = evt.nativeEvent.pageX ?? 9999;
        if (x0 > EDGE_SWIPE_WIDTH) return false;
        const { dx, dy } = gestureState;
        // Horizontal intent only; avoid fighting vertical scroll
        return dx > 10 && Math.abs(dy) < 10;
      },
      onPanResponderGrant: () => {
        templateModalTranslateX.stopAnimation();
        templateModalTranslateX.extractOffset();
      },
      onPanResponderMove: (_evt, gestureState) => {
        const dx = Math.max(0, gestureState.dx); // only allow swipe right
        templateModalTranslateX.setValue(dx);
      },
      onPanResponderRelease: (_evt, gestureState) => {
        templateModalTranslateX.flattenOffset();
        const velocity = gestureState.vx * 1000;
        const landing = gestureState.dx + project(velocity);
        if (landing > SCREEN_WIDTH / 2) {
          dismissTemplatesModal(velocity);
        } else {
          animateTemplateTo(0, velocity);
        }
      },
      onPanResponderTerminate: () => {
        templateModalTranslateX.flattenOffset();
        animateTemplateTo(0);
      },
    })
  ).current;

  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.canvas },
    scrollView: { flex: 1 },
    emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl },
    scrollContent: { paddingBottom: spacing.xxl },
    formValue: { flexShrink: 1, maxWidth: '65%', fontSize: 17, lineHeight: 22, textAlign: 'right', color: colors.textSecondary },
    avatars: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.xxs, maxWidth: '50%' },
    morePeople: { fontSize: 15, color: colors.textSecondary },
    templateLinks: { marginTop: spacing.xl, marginHorizontal: spacing.xl },
    templateLink: { minHeight: 60, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    templateLinkText: { fontSize: 17, lineHeight: 22, color: colors.primary },
    textClose: { minHeight: 44, minWidth: 44, flexShrink: 1, justifyContent: 'center' },
    textCloseLabel: { fontSize: 17, color: colors.primary },
    templateFormSheet: { height: '80%', backgroundColor: colors.canvas },
    templateFormContent: { paddingBottom: spacing.lg },
    manualAmountInput: {
      flex: 1, minWidth: 72, minHeight: 44, fontWeight: fontWeights.semibold, fontSize: 24,
      fontVariant: ['tabular-nums'], color: colors.text, textAlign: 'right', paddingVertical: spacing.xs,
    },
    manualShareName: { flexShrink: 1, maxWidth: '55%', fontSize: 17, color: colors.text },
    manualShareCurrency: { fontSize: 14, color: colors.textSecondary },
    remainingLabel: { fontSize: 14, color: colors.textSecondary, flexShrink: 1 },
    selectableRow: {
      minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
    },
    rowName: { fontSize: 17, color: colors.text, flex: 1, minWidth: 0 },
    rowNameSelected: { color: colors.primary, fontWeight: fontWeights.semibold },
    selectAllText: { color: colors.primary, fontWeight: fontWeights.semibold, fontSize: 15 },
    participantsHeaderRow: {
      gap: spacing.sm, flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center',
      justifyContent: 'space-between', marginBottom: spacing.sm,
    },
    participantHeading: { fontSize: 20, fontWeight: fontWeights.bold, color: colors.text },
    sharesTitle: { fontSize: 20, fontWeight: fontWeights.bold, marginBottom: spacing.sm, color: colors.text },
    manualShareRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    remaining: { marginTop: spacing.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
    modalContent: { flex: 1, paddingHorizontal: spacing.xl },
    emptyTemplates: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: spacing.xxl },
    emptyTemplatesText: { fontSize: 20, fontWeight: fontWeights.bold, color: colors.text, marginTop: spacing.md, textAlign: 'center' },
    emptyTemplatesSubtext: { fontSize: 14, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
    templateCard: { minHeight: 60, paddingVertical: spacing.md },
    templateCardHeader: { gap: spacing.xs, alignItems: 'flex-start', marginBottom: spacing.xs },
    templateCardName: { fontSize: 17, fontWeight: fontWeights.semibold, color: colors.text },
    templateCategoryText: { fontSize: 14, color: colors.textSecondary },
    templateCardDescription: { fontSize: 14, color: colors.textSecondary, marginBottom: spacing.sm },
    templateCardFooter: { marginTop: spacing.xs },
    templateCardInfo: { fontSize: 14, color: colors.textSecondary },
    templateCardContainer: { marginHorizontal: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    templateCardActions: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md },
    templateActionButton: { flexShrink: 1, minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, paddingVertical: spacing.xs },
    templateActionText: { flexShrink: 1, fontSize: 15, color: colors.primary },
    saveTemplateModalDescription: { paddingHorizontal: spacing.xl, fontSize: 14, color: colors.textSecondary, marginBottom: spacing.lg, lineHeight: 20 },
    pickerSheet: { maxHeight: '86%', paddingBottom: Math.max(insets.bottom, spacing.md), backgroundColor: colors.canvas },
    pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
    pickerTitle: { flex: 1, fontSize: 20, fontWeight: fontWeights.bold, color: colors.text },
    pickerClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    pickerBody: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
    pickerDone: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
    segment: { marginBottom: spacing.lg },
    segmentOption: {
      flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm, minHeight: 60,
      alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
    },
    segmentText: { flex: 1, fontSize: 17, color: colors.text },
    segmentTextActive: { color: colors.primary, fontWeight: fontWeights.semibold },
    categoryRow: { paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', minHeight: 60, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    categoryIcon: { width: 24, alignItems: 'center', justifyContent: 'center' },
    categoryLabel: { flex: 1, fontSize: 17, color: colors.text },
  }), [colors, insets.bottom]);

  useEffect(() => {
    if (isEditing || !selectedHousehold || !user || defaultsHouseholdRef.current === selectedHousehold._id) return;
    defaultsHouseholdRef.current = selectedHousehold._id;
    setPaidBy(user._id);
    setSelectedParticipants(selectedHousehold.members.map(member => member._id));
  }, [selectedHousehold, user, isEditing]);

  useEffect(() => {
    if (selectedHousehold) {
      loadTemplates();
    }
  }, [selectedHousehold]);

  const loadTemplates = async () => {
    if (!selectedHousehold) return;
    setLoadingTemplates(true);
    try {
      const data = await expenseTemplatesApi.getTemplates(selectedHousehold._id);
      setTemplates(data);
    } catch (error) {
      if (__DEV__) console.error('Failed to load templates:', error);
    } finally {
      setLoadingTemplates(false);
    }
  };

  const closeSaveTemplateModal = () => {
    setShowSaveTemplateModal(false);
    setTemplateName('');
  };

  const closeEditTemplateModal = () => {
    setShowEditTemplateModal(false);
    setEditingTemplate(null);
    setTemplateName('');
  };

  const handleLoadTemplate = (template: ExpenseTemplate) => {
    setDescription(template.description || '');
    setCategory(template.category || '');
    setSplitMethod(template.splitMethod);
    setSelectedParticipants(template.defaultParticipants.map(p => p._id));
    
    if (template.splitMethod === 'manual' && template.defaultShares) {
      const shares: Record<string, string> = {};
      template.defaultShares.forEach(share => {
        if (share.amount !== undefined) {
          shares[share.userId] = share.amount.toString();
        }
      });
      setManualShares(shares);
    } else {
      setManualShares({});
    }

    // Set paidBy to current user if they're in participants, otherwise first participant
    const participantIds = template.defaultParticipants.map(p => p._id);
    if (user && participantIds.includes(user._id)) {
      setPaidBy(user._id);
    } else if (participantIds.length > 0) {
      setPaidBy(participantIds[0]);
    }

    setShowTemplatesModal(false);
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      Alert.alert(t('common.error'), t('alerts.enterTemplateName'));
      return;
    }

    if (!description.trim() || selectedParticipants.length === 0) {
      Alert.alert(t('common.error'), t('alerts.fillDescriptionAndParticipants'));
      return;
    }

    try {
      const defaultShares = splitMethod === 'manual' 
        ? selectedParticipants.map(userId => ({
            userId,
            amount: parseAmount(manualShares[userId]),
          }))
        : undefined;

      await expenseTemplatesApi.createTemplate({
        householdId: selectedHousehold?._id,
        name: templateName.trim(),
        description: description.trim(),
        category: category || undefined,
        splitMethod,
        defaultParticipants: selectedParticipants,
        defaultShares,
      });

      Alert.alert(t('common.success'), t('expenses.templateSaved'));
      closeSaveTemplateModal();
      await loadTemplates();
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
    }
  };

  const handleEditTemplate = (template: ExpenseTemplate) => {
    setEditingTemplate(template);
    setTemplateName(template.name);
    // Close templates modal first, then open edit modal after a short delay
    setShowTemplatesModal(false);
    setTimeout(() => {
      setShowEditTemplateModal(true);
    }, 100);
  };

  const handleUpdateTemplate = async () => {
    if (!editingTemplate || !templateName.trim()) {
      Alert.alert(t('common.error'), t('alerts.enterTemplateName'));
      return;
    }

    try {
      await expenseTemplatesApi.updateTemplate(editingTemplate._id, {
        name: templateName.trim(),
      });
      Alert.alert(t('common.success'), t('expenses.templateUpdated'));
      closeEditTemplateModal();
      await loadTemplates();
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
    }
  };

  const handleDeleteTemplate = (template: ExpenseTemplate) => {
    Alert.alert(
      t('expenses.deleteTemplate'),
      t('alerts.deleteTemplateConfirm', { name: template.name }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            setDeletingTemplateId(template._id);
            try {
              await expenseTemplatesApi.deleteTemplate(template._id);
              await loadTemplates();
            } catch (error: any) {
              Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
            } finally {
              setDeletingTemplateId(null);
            }
          },
        },
      ]
    );
  };


  const toggleParticipant = (memberId: string) => {
    if (selectedParticipants.includes(memberId)) {
      setSelectedParticipants(selectedParticipants.filter(id => id !== memberId));
      const newShares = { ...manualShares };
      delete newShares[memberId];
      setManualShares(newShares);
    } else {
      setSelectedParticipants([...selectedParticipants, memberId]);
    }
  };

  const allMemberIds = useMemo(
    () => (selectedHousehold ? selectedHousehold.members.map(m => m._id) : []),
    [selectedHousehold]
  );

  const allSelected = useMemo(() => {
    if (allMemberIds.length === 0) return false;
    if (selectedParticipants.length !== allMemberIds.length) return false;
    const selectedSet = new Set(selectedParticipants);
    return allMemberIds.every(id => selectedSet.has(id));
  }, [allMemberIds, selectedParticipants]);

  const toggleSelectAll = () => {
    if (!selectedHousehold) return;
    if (allSelected) {
      setSelectedParticipants([]);
      setManualShares({});
      return;
    }
    setSelectedParticipants(allMemberIds);
  };

  const totalCents = parseCents(totalAmount);

  /** Whole cents still to assign; only counts the people currently selected. */
  const getRemainingCents = (): number =>
    totalCents - selectedParticipants.reduce((sum, id) => sum + parseCents(manualShares[id]), 0);

  const handleSubmit = async () => {
    if (!selectedHousehold || !user || submittingRef.current) return;

    if (!description.trim() || totalCents <= 0 || !paidBy || selectedParticipants.length === 0) {
      Alert.alert(t('common.error'), t('alerts.fillRequiredFields'));
      return;
    }

    let shares: ExpenseShare[] = [];
    if (splitMethod === 'even') {
      shares = splitEvenly(totalCents, selectedParticipants);
    } else {
      shares = selectedParticipants.map(userId => ({
        userId,
        amount: parseAmount(manualShares[userId]),
      }));

      const remainingCents = getRemainingCents();
      if (remainingCents !== 0) {
        Alert.alert(t('common.error'), t('alerts.sharesMustMatch', { amount: formatCurrency(remainingCents / 100, currency) }));
        return;
      }
    }

    submittingRef.current = true;
    setLoading(true);
    try {
      const saved = isEditing && editingExpense
        ? await expensesApi.updateExpense(editingExpense._id, {
            description,
            totalAmount: totalCents / 100,
            paidBy,
            participants: selectedParticipants,
            splitMethod,
            shares,
            date: date.toISOString(),
            category: category ? getCategoryById(category)?.name : undefined,
          })
        : await expensesApi.createExpense({
            clientId: clientIdRef.current,
            householdId: selectedHousehold._id,
            description,
            totalAmount: totalCents / 100,
            paidBy,
            participants: selectedParticipants,
            splitMethod,
            shares,
            date: date.toISOString(),
            category: category ? getCategoryById(category)?.name : undefined,
          });

      // Patch any cached ExpensesScreen snapshots so the list reflects the
      // change the moment we pop back — subscribers on that screen update
      // state synchronously instead of waiting for the focus-refetch.
      // Balances can't be recomputed here (the server derives them from all
      // expenses), so the patched snapshots are marked stale: the focus
      // refetch on ExpensesScreen then hits the network and brings fresh
      // balances instead of serving the patched snapshot for up to 30s.
      const patchSnapshot = (prev: ExpensesSnapshot): ExpensesSnapshot => {
        if (isEditing && editingExpense) {
          return {
            ...prev,
            expenses: prev.expenses.map((e) => (e._id === saved._id ? saved : e)),
          };
        }
        // New expense — prepend so it shows at the top of the default
        // newest-first list.
        const alreadyThere = prev.expenses.some((e) => e._id === saved._id);
        if (alreadyThere) return prev;
        return {
          ...prev,
          expenses: [saved, ...prev.expenses],
          total: prev.total + 1,
        };
      };
      updateCached<ExpensesSnapshot>(`expenses:${selectedHousehold._id}:page0`, patchSnapshot, { markStale: true });
      updateCached<ExpensesSnapshot>(`expenses:${selectedHousehold._id}:full`, patchSnapshot, { markStale: true });

      // Home dashboard aggregates (spending totals, insights) need the server
      // to recompute — drop so the next focus refetches fresh numbers.
      invalidateCache(`expenses:${selectedHousehold._id}:summary`);
      invalidateCache(`home:dashboard:${selectedHousehold._id}`);
      invalidateCache(`settle-up:${selectedHousehold._id}`);
      invalidateCache(`household:${selectedHousehold._id}:transaction-count`);
      navigation.goBack();
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('alerts.somethingWentWrong'));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const header = (
    <View style={{ paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <FormHeader title={isEditing ? t('expenses.editExpense') : t('expenses.addExpense')}
        onCancel={() => navigation.goBack()} />
    </View>
  );

  if (!selectedHousehold) {
    return (
      <SanctuaryScreenShell edges={['bottom']} innerStyle={styles.container}>
        {header}
        <View style={styles.emptyContainer}>
          <AppText>{t('alerts.selectHousehold')}</AppText>
        </View>
      </SanctuaryScreenShell>
    );
  }

  const remaining = getRemainingCents() / 100;
  const canSubmit = splitMethod === 'even' || remaining === 0;
  const paidByMember = selectedHousehold.members.find((member) => member._id === paidBy);
  const selectedCategory = category ? getCategoryById(category) : undefined;
  const participantCount = selectedParticipants.length;
  const participantLabel =
    participantCount === 1 ? t('expenses.participant') : t('expenses.participantPlural');
  const splitSummary = `${splitMethod === 'even' ? t('expenses.splitEvenly') : t('expenses.splitManually')}, ${participantCount} ${participantLabel}`;

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
      {header}
      <FormScreen>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          <AmountField
            value={totalAmount}
            onChangeText={setTotalAmount}
            currency={currency}
            symbol={currencySymbol}
            label={t('expenses.totalAmount')}
            hideCaption
            supportingText={splitMethod === 'even' && participantCount > 0 && totalCents > 0
              ? t('expenses.amountEach', { amount: formatCurrency(Math.ceil(totalCents / participantCount) / 100, currency) })
              : undefined}
            autoFocus={!isEditing}
          />
          <FormInputRow label={t('expenses.whatFor')} value={description} onChangeText={setDescription}
            multiline placeholder={t('expenses.descriptionPlaceholder')} autoCapitalize="sentences" />
          <FormRow label={t('expenses.sectionPaidBy')}
            value={paidBy === user?._id ? t('expenses.you') : paidByMember?.name} onPress={() => setActivePicker('paidBy')} />
          <FormRow label={t(splitMethod === 'even' ? 'expenses.splitEquallyBetween' : 'expenses.splitMethod')}
            accessibilityLabel={`${t('expenses.splitMethod')}: ${splitSummary}${splitMethod === 'manual' && remaining !== 0 ? `. ${t('expenses.remainingToAssign')} ${formatCurrency(remaining, currency)}` : ''}`}
            onPress={() => setActivePicker('split')}>
            {splitMethod === 'even' ? (
              <View style={styles.avatars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {selectedParticipants.slice(0, 4).map(id => {
                  const member = selectedHousehold.members.find(item => item._id === id);
                  return <Avatar key={id} name={member?.name} uri={member?.avatarUrl} size={28} />;
                })}
                {participantCount > 4 ? <AppText style={styles.morePeople}>+{participantCount - 4}</AppText> : null}
              </View>
            ) : (
              <AppText style={[styles.formValue, remaining !== 0 && { color: colors.danger }]}>
                {remaining !== 0 ? `${t('expenses.remainingToAssign')} ${formatCurrency(remaining, currency)}` : t('expenses.splitManually')}
              </AppText>
            )}
          </FormRow>
          <FormRow label={t('expenses.date')}
            value={date.toLocaleDateString(intlLocale, { year: 'numeric', month: 'short', day: 'numeric' })}
            onPress={() => setActivePicker('date')} />
          <FormRow label={t('expenses.category')}
            value={selectedCategory ? getExpenseCategoryLabel(t, selectedCategory.id) : t('common.optional')}
            onPress={() => setActivePicker('category')} />
            <View style={styles.templateLinks}>
              <TouchableOpacity style={styles.templateLink} accessibilityRole="button" disabled={loadingTemplates}
                accessibilityState={{ disabled: loadingTemplates, busy: loadingTemplates }} onPress={() => setShowTemplatesModal(true)}>
                <AppText style={styles.templateLinkText}>{templates.length > 0 ? `${t('expenses.loadTemplate')} (${templates.length})` : t('expenses.loadTemplate')}</AppText>
              </TouchableOpacity>
              <TouchableOpacity style={styles.templateLink} accessibilityRole="button" onPress={() => setShowSaveTemplateModal(true)}>
                <AppText style={styles.templateLinkText}>{t('expenses.saveAsTemplate')}</AppText>
              </TouchableOpacity>
            </View>
        </ScrollView>
        <FormFooter title={isEditing ? t('expenses.updateExpense') : t('expenses.saveExpense')}
          onPress={handleSubmit} loading={loading} disabled={!canSubmit} />
      </FormScreen>

    <BottomSheetModal visible={activePicker !== null} onClose={() => setActivePicker(null)}
      closeLabel={t('common.close')} style={styles.pickerSheet}>
          <View style={styles.pickerHeader}>
            <AppText accessibilityRole="header" style={styles.pickerTitle}>
              {activePicker === 'paidBy'
                ? t('expenses.sectionPaidBy')
                : activePicker === 'split'
                  ? t('expenses.splitMethod')
                  : activePicker === 'date'
                    ? t('expenses.date')
                    : t('expenses.selectCategory')}
            </AppText>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.pickerClose} onPress={() => setActivePicker(null)}>
              <Icon name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {activePicker === 'paidBy' ? (
            <ScrollView contentContainerStyle={styles.pickerBody}>
              <View>
              {selectedHousehold.members.map((member) => {
                const selected = paidBy === member._id;
                return (
                  <TouchableOpacity
                    accessibilityRole="radio"
                    accessibilityState={{ selected, checked: selected }}
                    key={member._id}
                    style={styles.selectableRow}
                    onPress={() => {
                      setPaidBy(member._id);
                      setActivePicker(null);
                    }}
                  >
                    <Avatar name={member.name} uri={member.avatarUrl} size={32} />
                    <AppText style={[styles.rowName, selected && styles.rowNameSelected]}>{member.name}</AppText>
                    {selected ? <Icon name="check" size={22} color={colors.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
              </View>
            </ScrollView>
          ) : null}

          {activePicker === 'split' ? (
            <>
              <ScrollView contentContainerStyle={styles.pickerBody} keyboardShouldPersistTaps="handled">
                <View style={styles.segment}>
                  <TouchableOpacity
                    style={styles.segmentOption}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: splitMethod === 'even', checked: splitMethod === 'even' }}
                    onPress={() => setSplitMethod('even')}
                  >
                    <AppText style={[styles.segmentText, splitMethod === 'even' && styles.segmentTextActive]}>
                      {t('expenses.splitEvenly')}
                    </AppText>
                    {splitMethod === 'even' ? <Icon name="check" size={22} color={colors.primary} /> : null}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.segmentOption}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: splitMethod === 'manual', checked: splitMethod === 'manual' }}
                    onPress={() => setSplitMethod('manual')}
                  >
                    <AppText style={[styles.segmentText, splitMethod === 'manual' && styles.segmentTextActive]}>
                      {t('expenses.splitManually')}
                    </AppText>
                    {splitMethod === 'manual' ? <Icon name="check" size={22} color={colors.primary} /> : null}
                  </TouchableOpacity>
                </View>
                <View style={styles.participantsHeaderRow}>
                  <AppText style={styles.participantHeading}>{t('expenses.participants')}</AppText>
                  <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: allSelected }}
                    style={{ minHeight: 44, justifyContent: 'center' }} onPress={toggleSelectAll}>
                    <AppText style={styles.selectAllText}>
                      {allSelected ? t('common.deselectAll') : t('common.selectAll')}
                    </AppText>
                  </TouchableOpacity>
                </View>
                <View>
                  {selectedHousehold.members.map((member) => {
                    const selected = selectedParticipants.includes(member._id);
                    return (
                      <TouchableOpacity
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        key={member._id}
                        style={styles.selectableRow}
                        onPress={() => toggleParticipant(member._id)}
                      >
                        <Avatar name={member.name} uri={member.avatarUrl} size={32} />
                        <AppText style={[styles.rowName, selected && styles.rowNameSelected]}>{member.name}</AppText>
                        {selected ? <Icon name="check" size={22} color={colors.primary} /> : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {splitMethod === 'manual' ? (
                  <View style={{ marginTop: spacing.lg }}>
                    <AppText style={styles.sharesTitle}>{t('expenses.manualShares')}</AppText>
                    <View>
                    {selectedParticipants.map((userId) => {
                      const member = selectedHousehold.members.find((item) => item._id === userId);
                      return (
                        <View key={userId} style={styles.manualShareRow}>
                          <AppText style={styles.manualShareName}>{member?.name}</AppText>
                          <TextInput accessibilityLabel={`${member?.name}: ${t('expenses.amount')} (${currency})`}
                            value={manualShares[userId] || ''}
                            onChangeText={(text) => setManualShares({ ...manualShares, [userId]: cleanAmountInput(text) })}
                            placeholder="0.00" placeholderTextColor={colors.textTertiary}
                            selectionColor={colors.primary}
                            keyboardType="decimal-pad" style={styles.manualAmountInput} />
                          <AppText style={styles.manualShareCurrency}>{currency}</AppText>
                        </View>
                      );
                    })}
                    </View>
                    <View style={styles.remaining} accessibilityLiveRegion="polite">
                      <Icon name={remaining !== 0 ? 'alert' : 'check'} size={22}
                        color={remaining !== 0 ? colors.danger : colors.textSecondary} />
                      <AppText style={styles.remainingLabel}>{t('expenses.remainingToAssign')}:</AppText>
                      <Amount value={remaining} currency={currency} size={22} fit
                        color={remaining !== 0 ? colors.danger : colors.text} />
                    </View>
                  </View>
                ) : null}
              </ScrollView>
              <View style={styles.pickerDone}>
                <PrimaryButton title={t('common.done')} onPress={() => setActivePicker(null)} />
              </View>
            </>
          ) : null}

          {activePicker === 'date' ? (
            <View style={styles.pickerBody}>
              <DateTimePicker
                value={date}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                maximumDate={new Date()}
                themeVariant={theme}
                onChange={(event, selectedDate) => {
                  if (selectedDate) setDate(selectedDate);
                  if (Platform.OS !== 'ios') setActivePicker(null);
                }}
              />
              {Platform.OS === 'ios' ? (
                <PrimaryButton title={t('common.done')} onPress={() => setActivePicker(null)} />
              ) : null}
            </View>
          ) : null}

          {activePicker === 'category' ? (
            <ScrollView contentContainerStyle={styles.pickerBody}>
              <View>
              {category ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={styles.categoryRow}
                  onPress={() => {
                    setCategory('');
                    setActivePicker(null);
                  }}
                >
                  <View style={styles.categoryIcon}>
                    <Icon name="close-circle" size={20} color={colors.textSecondary} />
                  </View>
                  <AppText style={styles.categoryLabel}>{t('expenses.clearCategorySelection')}</AppText>
                </TouchableOpacity>
              ) : null}
              {EXPENSE_CATEGORIES.map((item) => (
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityState={{ selected: category === item.id, checked: category === item.id }}
                  key={item.id}
                  style={styles.categoryRow}
                  onPress={() => {
                    setCategory(item.id);
                    setActivePicker(null);
                  }}
                >
                  <View style={styles.categoryIcon}>
                    <Icon name={item.icon} size={20} color={colors.primary} />
                  </View>
                  <AppText style={[styles.categoryLabel, category === item.id && styles.rowNameSelected]}>{getExpenseCategoryLabel(t, item.id)}</AppText>
                  {category === item.id ? <Icon name="check" size={22} color={colors.primary} /> : null}
                </TouchableOpacity>
              ))}
              </View>
            </ScrollView>
          ) : null}
    </BottomSheetModal>

    {/* Templates Modal */}
    <Modal
      visible={showTemplatesModal}
      animationType={reduceMotion ? 'none' : 'slide'}
      transparent={false}
      onRequestClose={() => setShowTemplatesModal(false)}
    >
      <SanctuaryScreenShell edges={['bottom']} innerStyle={styles.container}>
        <Animated.View
          style={{ flex: 1, transform: [{ translateX: templateModalTranslateX }] }}
          {...templatesModalPanResponder.panHandlers}
        >
          <ScreenHeader title={t('expenses.loadTemplate')}
            right={<TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.close')}
              style={styles.textClose} onPress={() => dismissTemplatesModal()}>
              <AppText style={styles.textCloseLabel}>{t('common.close')}</AppText>
            </TouchableOpacity>} />
          <ScrollView style={styles.modalContent}>
          {templates.length === 0 ? (
            <View style={styles.emptyTemplates}>
              <Icon name="document" size={48} color={colors.textTertiary} />
              <AppText style={styles.emptyTemplatesText}>{t('expenses.noTemplates')}</AppText>
              <AppText style={styles.emptyTemplatesSubtext}>
                {t('expenses.noTemplatesDescription')}
              </AppText>
            </View>
          ) : (
            templates.map((template) => {
              const isCreator = user && template.userId === user._id;
              return (
                <View key={template._id} style={styles.templateCardContainer}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={styles.templateCard}
                    onPress={() => handleLoadTemplate(template)}
                  >
                    <View style={styles.templateCardHeader}>
                      <AppText style={styles.templateCardName}>{template.name}</AppText>
                      {template.category && (
                        <View>
                          <AppText style={styles.templateCategoryText}>{getExpenseCategoryLabel(t, template.category)}</AppText>
                        </View>
                      )}
                    </View>
                    {template.description && (
                      <AppText style={styles.templateCardDescription}>{template.description}</AppText>
                    )}
                    <View style={styles.templateCardFooter}>
                      <AppText style={styles.templateCardInfo}>
                        {template.splitMethod === 'even' ? t('expenses.evenSplit') : t('expenses.splitManually')}, {template.defaultParticipants.length} {template.defaultParticipants.length !== 1 ? t('expenses.participantPlural') : t('expenses.participant')}
                      </AppText>
                    </View>
                  </TouchableOpacity>
                  {isCreator && (
                    <View style={styles.templateCardActions}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={styles.templateActionButton}
                        onPress={() => handleEditTemplate(template)}
                      >
                        <Icon name="pencil" size={18} color={colors.primary} />
                        <AppText style={styles.templateActionText}>{t('common.edit')}</AppText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={styles.templateActionButton}
                        onPress={() => handleDeleteTemplate(template)}
                        accessibilityState={{ disabled: deletingTemplateId === template._id, busy: deletingTemplateId === template._id }}
                        disabled={deletingTemplateId === template._id}
                      >
                        <Icon name="trash" size={18} color={colors.danger} />
                        <AppText style={[styles.templateActionText, { color: colors.danger }]}>
                          {deletingTemplateId === template._id ? t('expenses.deleting') : t('common.delete')}
                        </AppText>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })
          )}
          </ScrollView>
        </Animated.View>
      </SanctuaryScreenShell>
    </Modal>

    {/* Save Template Modal */}
    <BottomSheetModal visible={showSaveTemplateModal} onClose={closeSaveTemplateModal} closeLabel={t('common.close')}
      style={styles.templateFormSheet}>
          <FormHeader title={t('expenses.saveAsTemplate')} onCancel={closeSaveTemplateModal} />
          <ScrollView contentContainerStyle={styles.templateFormContent} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
            <NameField label={t('expenses.templateName')} value={templateName} onChangeText={setTemplateName}
              placeholder={t('expenses.templateNamePlaceholder')} autoCapitalize="sentences" returnKeyType="done" multiline autoFocus />
            <AppText style={styles.saveTemplateModalDescription}>{t('expenses.saveTemplateDescription')}</AppText>
          </ScrollView>
          <FormFooter title={t('expenses.saveAsTemplate')} onPress={handleSaveTemplate} />
    </BottomSheetModal>

    {/* Edit Template Modal */}
    <BottomSheetModal visible={showEditTemplateModal} onClose={closeEditTemplateModal} closeLabel={t('common.close')}
      style={styles.templateFormSheet}>
          <FormHeader title={t('expenses.editTemplate')} onCancel={closeEditTemplateModal} />
          <ScrollView contentContainerStyle={styles.templateFormContent} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
            <NameField label={t('expenses.templateName')} value={templateName} onChangeText={setTemplateName}
              placeholder={t('expenses.templateNamePlaceholder')} autoCapitalize="sentences" returnKeyType="done" multiline />
            <AppText style={styles.saveTemplateModalDescription}>{t('expenses.updateTemplateDescription')}</AppText>
          </ScrollView>
          <FormFooter title={t('common.update')} onPress={handleUpdateTemplate} />
    </BottomSheetModal>
    </SanctuaryScreenShell>
  );
};

