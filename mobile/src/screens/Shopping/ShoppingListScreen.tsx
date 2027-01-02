import type { ScrollViewInstance, TextInputInstance } from 'react-native';
import React, { useCallback, useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Keyboard,
  RefreshControl,
  Alert,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { AppText } from '../../components/AppText';
import { BottomSheetModal } from '../../components/ui/BottomSheetModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SanctuaryScreenShell } from '../../components/sanctuary/SanctuaryScreenShell';
import { useHousehold } from '../../context/HouseholdContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { shoppingApi, ShoppingItem, ShoppingList, ShoppingOverview, WeightUnit } from '../../api/shoppingApi';
import { ShoppingItemRow } from '../../components/ShoppingItemRow';
import { PrimaryButton } from '../../components/PrimaryButton';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadFailed } from '../../components/ui/LoadFailed';
import { Paper } from '../../components/ui/Receipt';
import { ScreenHeader, HeaderIconButton, StatusBarCover, SearchHeader } from '../../components/ui/ScreenHeader';
import { ListRow } from '../../components/ui/ListRow';
import { useShoppingMotion } from '../../components/Shopping/useShoppingMotion';
import { SectionHeader } from '../../components/Shopping/SectionHeader';
import { AddListSheet } from '../../components/Shopping/AddListSheet';
import { AddItemSheet } from '../../components/Shopping/AddItemSheet';
import { UnitPickerModal } from '../../components/Shopping/UnitPickerModal';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { display, useThemeColors, fontSizes, fontWeights, inputReset, spacing, ThemeColors } from '../../theme';
import { Icon } from '../../components/ui/Icon';
import { Avatar } from '../../components/ui/Avatar';
import { FormHeader, NameField, FormRow, FormInputRow, FormFooter } from '../../components/ui/Form';
import { matchesSearch } from '../../utils/searchText';
import { EMPTY_PAGE, hasItem, insertItem, patchItem, removeItem, settle, ShoppingItemsPage, withLoadedTail } from '../../utils/shoppingPage';
import { DEFAULT_STALE_TIME_MS, getCached, dedupedFetch, invalidateCache, setCached, updateCached } from '../../utils/queryCache';
import { TEXT_LIMITS } from '../../constants/limits';
import { cleanAmountInput, cleanQuantityInput, parseOptionalQuantity, parseOptionalWeight } from '../../utils/money';
import { usePageLayout } from '../../hooks/usePageLayout';
import { useTabBarSpace } from '../../hooks/useTabBarSpace';

const weightUnits: WeightUnit[] = ['lbs', 'kg', 'g', 'oz', 'liter', 'ml', 'fl oz', 'cup', 'pint', 'quart', 'gallon'];

/** First batch size for to-buy and completed items (same as expenses-style pagination). */
const SHOPPING_ITEMS_PAGE_SIZE = 50;
/** A search needs the whole list, so it fetches the rest in the server's largest steps. */
const SEARCH_PAGE_SIZE = 200;

/** A ticked row stays put this long, so it is seen ticked and the next one can be tapped before anything moves. */
const SETTLE_MS = 500;

const ROW_MOTION = {
  duration: 260,
  create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.easeInEaseOut },
  delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity, duration: 160 },
};

const shoppingListsKey = (householdId: string) => `shopping:lists:${householdId}`;
const shoppingItemsKey = (listId: string) => `shopping:items:${listId}:page0`;

const pageOf = (overview: ShoppingOverview): ShoppingItemsPage => ({
  items: overview.active.items, completedItems: overview.completed.items,
  activeTotal: overview.active.total, completedTotal: overview.completed.total,
});

/** Just added and not saved yet, so the server doesn't know it. */
const isPending = (item: ShoppingItem) => item._id.startsWith('pending-');

const unwrapShoppingItems = (r: ShoppingItem[] | { items: ShoppingItem[]; total: number }) =>
  Array.isArray(r) ? { items: r, total: r.length } : r;

export const ShoppingListScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { selectedHousehold, setSelectedHousehold } = useHousehold();
  const { user } = useAuth();
  const { t } = useLanguage();
  // The add bar clears the floating tabs, except while the keyboard covers them.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      setKeyboardOpen(false);
      // Android's back key hides the keyboard but leaves the field focused.
      if (!ios) quickInputRef.current?.blur();
    });
    return () => { show.remove(); hide.remove(); };
  }, []);
  const colors = useThemeColors();
  const reduceMotion = useShoppingMotion();
  const insets = useSafeAreaInsets();
  const { column, gutter, rail } = usePageLayout();
  const tabBarSpace = useTabBarSpace();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const initialOverview = selectedHousehold ? getCached<ShoppingOverview>(`shopping:overview:${selectedHousehold._id}`) : undefined;
  const [lists, setLists] = useState<ShoppingList[]>(() => initialOverview?.lists ?? []);
  const [selectedList, setSelectedList] = useState<ShoppingList | null>(() => initialOverview?.lists.find((list) => list._id === initialOverview.selectedListId) ?? null);
  const [page, setPage] = useState<ShoppingItemsPage>(() => initialOverview ? pageOf(initialOverview) : EMPTY_PAGE);
  const { items, completedItems, activeTotal, completedTotal } = page;
  // What is on screen now, ahead of React's next render, so quick taps build on each other.
  const pageRef = useRef(page);
  const listIdRef = useRef(selectedList?._id);
  listIdRef.current = selectedList?._id;
  const listsRef = useRef(lists);
  listsRef.current = lists;
  const [loadingMoreActive, setLoadingMoreActive] = useState(false);
  const [loadingMoreCompleted, setLoadingMoreCompleted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState('');
  const quickNameRef = useRef(name);
  quickNameRef.current = name;
  const quickInputRef = useRef<TextInputInstance>(null);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showListSwitcher, setShowListSwitcher] = useState(false);
  const createAfterSwitcherRef = useRef(false);
  const listSavingRef = useRef(false);
  const [listSaving, setListSaving] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [weight, setWeight] = useState('');
  const [weightUnit, setWeightUnit] = useState<WeightUnit | ''>('');
  const [isShared, setIsShared] = useState(true);
  const [ownerId, setOwnerId] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [showListModal, setShowListModal] = useState(false);
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [editingList, setEditingList] = useState<ShoppingList | null>(null);
  const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemQuantity, setEditItemQuantity] = useState('');
  const [editItemWeight, setEditItemWeight] = useState('');
  const [editItemWeightUnit, setEditItemWeightUnit] = useState<WeightUnit | ''>('');
  const [editItemIsShared, setEditItemIsShared] = useState(true);
  const [editItemOwnerId, setEditItemOwnerId] = useState('');
  const [showEditUnitPicker, setShowEditUnitPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const loadGenRef = useRef(0);
  const skipItemLoadRef = useRef<string | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const savingRef = useRef(0);
  const changesRef = useRef(0);
  const needsSyncRef = useRef(false);
  const saveQueueRef = useRef(new Map<string, Promise<void>>());
  const savedTicksRef = useRef(new Map<string, boolean>());
  const tempCountRef = useRef(0);

  const showPage = (next: ShoppingItemsPage) => {
    pageRef.current = next;
    setPage(next);
  };

  /** Keep the saved copies in step with the screen, so nothing older is painted later. */
  const rememberPage = (listId: string, next: ShoppingItemsPage) => {
    const saved = settle(next);
    const key = shoppingItemsKey(listId);
    // updateCached also drops a read that started before this change.
    updateCached<ShoppingItemsPage>(key, () => saved);
    setCached(key, saved);
    const list = listsRef.current.find((entry) => entry._id === listId);
    if (!list) return;
    const overviewKey = `shopping:overview:${list.householdId}`;
    const overview: ShoppingOverview = {
      lists: listsRef.current, selectedListId: listId,
      active: { items: saved.items.slice(0, SHOPPING_ITEMS_PAGE_SIZE), total: saved.activeTotal },
      completed: { items: saved.completedItems.slice(0, SHOPPING_ITEMS_PAGE_SIZE), total: saved.completedTotal },
    };
    updateCached<ShoppingOverview>(overviewKey, () => overview, { markStale: true });
    if (!getCached(overviewKey)) setCached(overviewKey, overview);
  };

  const animateRows = () => {
    if (!reduceMotion) LayoutAnimation.configureNext(ROW_MOTION);
  };

  /** Change a list here and now. A load already on its way would bring the old rows back, so it is dropped. */
  const revise = (listId: string, change: (current: ShoppingItemsPage) => ShoppingItemsPage, animated = true) => {
    if (listIdRef.current !== listId) {
      updateCached<ShoppingItemsPage>(shoppingItemsKey(listId), change);
      return;
    }
    changesRef.current += 1;
    if (animated) animateRows();
    const next = change(pageRef.current);
    showPage(next);
    rememberPage(listId, next);
  };

  const settleSoon = () => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => {
      const next = settle(pageRef.current);
      if (next === pageRef.current) return;
      animateRows();
      showPage(next);
    }, SETTLE_MS);
  };
  useEffect(() => () => { if (settleTimerRef.current) clearTimeout(settleTimerRef.current); }, []);

  /**
   * Send a change that is already on screen. Changes to one item go in the order they were made. The page is only
   * read again when a load was dropped or something failed, and then without touching what is shown meanwhile.
   */
  const save = async (item: ShoppingItem, send: () => Promise<unknown>, onError: (error: any) => void) => {
    savingRef.current += 1;
    const previous = saveQueueRef.current.get(item._id) ?? Promise.resolve();
    const run = previous.then(send).then(
      () => {
        invalidateCache(`home:dashboard:${item.householdId}`);
        // Sending dropped the saved overview; put the current one back.
        if (listIdRef.current === item.listId) rememberPage(item.listId, pageRef.current);
      },
      (error: any) => {
        if (__DEV__) console.error('Failed to save shopping item:', error);
        needsSyncRef.current = true;
        // Someone else deleted it.
        if (error?.response?.status === 404) revise(item.listId, (current) => removeItem(current, item._id));
        else onError(error);
      },
    );
    saveQueueRef.current.set(item._id, run);
    await run;
    if (saveQueueRef.current.get(item._id) === run) saveQueueRef.current.delete(item._id);
    savingRef.current -= 1;
    if (savingRef.current === 0 && needsSyncRef.current) syncRef.current();
  };
  const syncRef = useRef<() => void>(() => {});
  /** True when something was changed while a load was under way. It is read again once the changes are saved. */
  const overtaken = (changes: number) => {
    if (changes === changesRef.current && savingRef.current === 0) return false;
    needsSyncRef.current = true;
    if (savingRef.current === 0) syncRef.current();
    return true;
  };

  useEffect(() => navigation.addListener('tabAdd' as any, () => {
    setShowSearch(false);
    setSearchQuery('');
    if (selectedList) {
      setShowQuickAdd(true);
      quickInputRef.current?.focus();
    } else {
      setEditingList(null);
      setNewListName('');
      setShowListModal(true);
    }
  }), [navigation, selectedList]);

  useEffect(() => {
    if (showQuickAdd && !showAddItemModal) quickInputRef.current?.focus();
  }, [showQuickAdd, showAddItemModal]);

  /** Coming back to this tab picks up roommates' changes and retries a failed load. */
  const loadedOnceRef = useRef(false);
  const lastLoadedRef = useRef(0);
  const reloadRef = useRef<() => void>(() => {});
  useFocusEffect(
    React.useCallback(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
      if (loadedOnceRef.current) reloadRef.current?.();
      loadedOnceRef.current = true;
    }, [reduceMotion])
  );

  useEffect(() => {
    setShowEditUnitPicker(false);
  }, [editingItem]);

  useEffect(() => {
    if (selectedHousehold) {
      loadLists();
    }
    return () => { loadGenRef.current += 1; };
  }, [selectedHousehold?._id]);

  useEffect(() => {
    setLoadingMoreActive(false);
    setLoadingMoreCompleted(false);
    if (selectedList) {
      const skip = skipItemLoadRef.current === selectedList._id;
      skipItemLoadRef.current = null;
      if (!skip) loadItems();
    } else {
      showPage(EMPTY_PAGE);
    }
  }, [selectedList?._id]);

  const loadLists = async (opts?: { quiet?: boolean }) => {
    if (!selectedHousehold) return;
    const gen = ++loadGenRef.current;
    const changes = changesRef.current;
    const householdId = selectedHousehold._id;
    setLoadingMoreActive(false);
    setLoadingMoreCompleted(false);

    setLoadFailed(false);

    const key = `shopping:overview:${householdId}`;
    const apply = (overview: ShoppingOverview) => {
      setLists(overview.lists);
      const list = overview.lists.find((entry) => entry._id === overview.selectedListId) ?? null;
      skipItemLoadRef.current = list?._id ?? null;
      setSelectedList(list);
      const fresh = pageOf(overview);
      const sameList = list !== null && list._id === listIdRef.current;
      const next = sameList ? {
        ...fresh,
        items: withLoadedTail(fresh.items, fresh.activeTotal, pageRef.current.items),
        completedItems: withLoadedTail(fresh.completedItems, fresh.completedTotal, pageRef.current.completedItems),
      } : fresh;
      showPage(next);
      setCached(shoppingListsKey(householdId), overview.lists);
      if (list) setCached(shoppingItemsKey(list._id), next);
    };
    const cached = getCached<ShoppingOverview>(key);
    // Quiet: what is on screen is newer than the saved copy, so wait for the server.
    if (opts?.quiet && selectedList?.householdId === householdId) { /* keep the screen as it is */ }
    else if (cached && (!selectedList || selectedList.householdId !== householdId || selectedList._id === cached.selectedListId)) apply(cached);
    else {
      if (selectedList?.householdId !== householdId) {
        setLists([]);
        setSelectedList(null);
        showPage(EMPTY_PAGE);
      }
      setLoading(true);
    }
    const listId = selectedList?.householdId === householdId ? selectedList._id : cached?.selectedListId ?? undefined;
    try {
      const overview = await dedupedFetch(key, () => shoppingApi.getOverview(householdId, listId));
      if (gen !== loadGenRef.current || overtaken(changes)) return;
      apply(overview);
      lastLoadedRef.current = Date.now();
    } catch (error: any) {
      if (gen !== loadGenRef.current) return;
      if (__DEV__) console.error('Failed to load shopping lists:', error);
      if (error?.response?.status === 403) {
        setSelectedHousehold(null);
      }
      setLoadFailed(!getCached(key));
    } finally {
      if (gen === loadGenRef.current) {
        setLoading(false);
      }
    }
  };

  reloadRef.current = () => {
    if (loadFailed || Date.now() - lastLoadedRef.current > DEFAULT_STALE_TIME_MS) void loadLists({ quiet: true });
  };

  syncRef.current = () => {
    needsSyncRef.current = false;
    void loadLists({ quiet: true });
  };

  const loadItems = async () => {
    if (!selectedList) return;
    const gen = ++loadGenRef.current;
    const changes = changesRef.current;
    const listId = selectedList._id;
    setLoadingMoreActive(false);
    setLoadingMoreCompleted(false);

    setLoadFailed(false);
    const cached = getCached<ShoppingItemsPage>(shoppingItemsKey(listId));
    if (cached) {
      showPage(cached);
    } else {
      // Never show the previous list's items under this one.
      showPage(EMPTY_PAGE);
      setLoading(true);
    }
    try {
      const loaded = await dedupedFetch<ShoppingItemsPage>(
        shoppingItemsKey(listId),
        async () => {
          const [activeRaw, completedRaw] = await Promise.all([
            shoppingApi.getShoppingItems(listId, false, {
              limit: SHOPPING_ITEMS_PAGE_SIZE,
              skip: 0,
            }),
            shoppingApi.getShoppingItems(listId, true, {
              limit: SHOPPING_ITEMS_PAGE_SIZE,
              skip: 0,
            }),
          ]);
          const active = unwrapShoppingItems(activeRaw);
          const completed = unwrapShoppingItems(completedRaw);
          return {
            items: active.items,
            completedItems: completed.items,
            activeTotal: active.total,
            completedTotal: completed.total,
          };
        }
      );
      if (gen !== loadGenRef.current || overtaken(changes)) return;
      showPage(loaded);
      rememberPage(listId, loaded);
    } catch (error) {
      if (gen !== loadGenRef.current) return;
      if (__DEV__) console.error('Failed to load shopping items:', error);
      setLoadFailed(!cached);
    } finally {
      if (gen === loadGenRef.current) {
        setLoading(false);
      }
    }
  };

  const loadMoreActive = async (limit = SHOPPING_ITEMS_PAGE_SIZE) => {
    if (!selectedList || loadingMoreActive || items.length >= activeTotal) return;
    setLoadingMoreActive(true);
    const gen = loadGenRef.current;
    const changes = changesRef.current;
    try {
      const raw = await shoppingApi.getShoppingItems(selectedList._id, false, {
        limit,
        skip: items.length,
      });
      // The list moved on meanwhile, so this part may not follow on from it. Tapping again asks afresh.
      if (gen !== loadGenRef.current || changes !== changesRef.current) return;
      const { items: next, total } = unwrapShoppingItems(raw);
      const current = pageRef.current;
      showPage({ ...current, items: [...current.items, ...next.filter((entry) => !hasItem(current, entry._id))], activeTotal: total });
    } catch (error) {
      if (__DEV__) console.error('Failed to load more active items:', error);
    } finally {
      if (gen === loadGenRef.current) setLoadingMoreActive(false);
    }
  };

  const loadMoreCompleted = async (limit = SHOPPING_ITEMS_PAGE_SIZE) => {
    if (!selectedList || loadingMoreCompleted || completedItems.length >= completedTotal) return;
    setLoadingMoreCompleted(true);
    const gen = loadGenRef.current;
    const changes = changesRef.current;
    try {
      const raw = await shoppingApi.getShoppingItems(selectedList._id, true, {
        limit,
        skip: completedItems.length,
      });
      // The list moved on meanwhile, so this part may not follow on from it. Tapping again asks afresh.
      if (gen !== loadGenRef.current || changes !== changesRef.current) return;
      const { items: next, total } = unwrapShoppingItems(raw);
      const current = pageRef.current;
      showPage({ ...current, completedItems: [...current.completedItems, ...next.filter((entry) => !hasItem(current, entry._id))], completedTotal: total });
    } catch (error) {
      if (__DEV__) console.error('Failed to load more completed items:', error);
    } finally {
      if (gen === loadGenRef.current) setLoadingMoreCompleted(false);
    }
  };

  const closeSearch = useCallback(() => {
    setShowSearch(false);
    setSearchQuery('');
  }, []);
  // A search belongs to the list it was typed over.
  useEffect(() => closeSearch(), [selectedList?._id, closeSearch]);
  useEffect(() => navigation.addListener('blur', closeSearch), [navigation, closeSearch]);

  // Rows not loaded yet would look like they aren't on the list. A failed step is retried by the next letter.
  const searchText = searchQuery.trim();
  useEffect(() => {
    if (!searchText) return;
    void loadMoreActive(SEARCH_PAGE_SIZE);
    void loadMoreCompleted(SEARCH_PAGE_SIZE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText, items.length, completedItems.length]);

  const handleCreateList = async () => {
    if (!selectedHousehold || !newListName.trim()) {
      Alert.alert(t('common.error'), t('shoppingList.enterListName'));
      return;
    }

    if (listSavingRef.current) return;
    listSavingRef.current = true;
    setListSaving(true);
    try {
      const newList = await shoppingApi.createShoppingList({
        householdId: selectedHousehold._id,
        name: newListName.trim(),
      });
      invalidateCache(shoppingListsKey(selectedHousehold._id));
      setNewListName('');
      setShowListModal(false);
      setLists((current) => [newList, ...current]);
      setCached(shoppingItemsKey(newList._id), EMPTY_PAGE);
      loadGenRef.current += 1;
      setSelectedList(newList);
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToCreateList'));
    } finally {
      listSavingRef.current = false;
      setListSaving(false);
    }
  };

  const handleEditList = (list: ShoppingList) => {
    setEditingList(list);
    setNewListName(list.name);
    setShowListModal(true);
  };

  const handleUpdateList = async () => {
    if (!editingList || !newListName.trim()) {
      Alert.alert(t('common.error'), t('shoppingList.enterListName'));
      return;
    }

    if (listSavingRef.current) return;
    listSavingRef.current = true;
    setListSaving(true);
    try {
      const updatedList = await shoppingApi.updateShoppingList(editingList._id, {
        name: newListName.trim(),
      });
      if (selectedHousehold) invalidateCache(shoppingListsKey(selectedHousehold._id));
      setNewListName('');
      setShowListModal(false);
      setEditingList(null);
      setLists((current) => current.map((list) => (list._id === updatedList._id ? updatedList : list)));
      setSelectedList((current) => (current?._id === updatedList._id ? updatedList : current));
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToUpdateList'));
    } finally {
      listSavingRef.current = false;
      setListSaving(false);
    }
  };

  const handleEditItem = (item: ShoppingItem) => {
    if (isPending(item)) return;
    setEditingItem(item);
    setEditItemName(item.name);
    setEditItemQuantity(item.quantity?.toString() || '');
    setEditItemWeight(item.weight?.toString() || '');
    setEditItemWeightUnit((item.weightUnit as WeightUnit) || '');
    setEditItemIsShared(item.isShared);
    setEditItemOwnerId(item.ownerId?._id || '');
  };

  const handleUpdateItem = () => {
    if (!editingItem || !editItemName.trim()) {
      Alert.alert(t('common.error'), t('shoppingList.enterItemName'));
      return;
    }

    if (!editItemIsShared && !editItemOwnerId) {
      Alert.alert(t('common.error'), t('shoppingList.selectOwnerForPersonal'));
      return;
    }

    const before = editingItem;
    const changed: Partial<ShoppingItem> = {
      name: editItemName.trim(),
      quantity: parseOptionalQuantity(editItemQuantity),
      weight: parseOptionalWeight(editItemWeight),
      weightUnit: editItemWeightUnit || undefined,
      isShared: editItemIsShared,
      ownerId: editItemIsShared
        ? undefined
        : selectedHousehold?.members.find((member) => member._id === editItemOwnerId),
    };
    const { name: oldName, quantity: oldQuantity, weight: oldWeight, weightUnit: oldUnit, isShared: oldShared, ownerId: oldOwner } = before;

    revise(before.listId, (current) => patchItem(current, before._id, changed), false);
    closeEditItem();
    setShowEditUnitPicker(false);

    void save(before, () => shoppingApi.updateShoppingItem(before._id, {
      name: changed.name,
      quantity: changed.quantity ?? null,
      weight: changed.weight ?? null,
      weightUnit: editItemWeightUnit || null,
      isShared: editItemIsShared,
      ownerId: editItemIsShared ? undefined : editItemOwnerId,
    }), (error) => {
      revise(before.listId, (current) => patchItem(current, before._id, {
        name: oldName, quantity: oldQuantity, weight: oldWeight, weightUnit: oldUnit, isShared: oldShared, ownerId: oldOwner,
      }), false);
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToUpdateItem'));
    });
  };

  const handleDeleteList = async (list: ShoppingList) => {
    Alert.alert(t('shoppingList.deleteList'), t('shoppingList.deleteListConfirm', { name: list.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await shoppingApi.deleteShoppingList(list._id);
            invalidateCache(shoppingListsKey(selectedHousehold!._id));
            invalidateCache(`shopping:items:${list._id}`);
            const remaining = listsRef.current.filter((entry) => entry._id !== list._id);
            setLists(remaining);
            if (listIdRef.current === list._id) {
              loadGenRef.current += 1;
              setLoading(false);
              setSelectedList(remaining[0] ?? null);
            }
          } catch (error) {
            if (__DEV__) console.error('Failed to delete list:', error);
            Alert.alert(t('common.error'), t('shoppingList.failedToDeleteList'));
          }
        },
      },
    ]);
  };

  const handleAddItem = async () => {
    // Emptied as soon as an item is taken, so a double tap adds it once.
    if (!quickNameRef.current.trim()) return;
    if (!selectedHousehold || !user || !selectedList) return;

    if (!isShared && !ownerId) {
      Alert.alert(t('common.error'), t('shoppingList.selectOwnerForPersonal'));
      return;
    }

    // Insert a pending row; replace it with the server result or roll it back.
    const tempId = `pending-${++tempCountRef.current}`;
    const itemName = name.trim();
    const itemQuantity = parseOptionalQuantity(quantity);
    const itemWeight = parseOptionalWeight(weight);
    const itemWeightUnit = (weightUnit || undefined) as WeightUnit | undefined;
    const itemIsShared = isShared;
    const itemOwnerId = isShared ? undefined : ownerId;

    // The `ShoppingItem` shape returned by the server has populated user
    // objects for `ownerId`/`createdBy`. We synthesize a minimal stand-in;
    // it's swapped out with the real server object as soon as the POST lands.
    const optimistic = {
      _id: tempId,
      householdId: selectedHousehold._id,
      listId: selectedList._id,
      name: itemName,
      quantity: itemQuantity,
      weight: itemWeight,
      weightUnit: itemWeightUnit,
      isShared: itemIsShared,
      ownerId: itemIsShared
        ? undefined
        : selectedHousehold.members.find((member) => member._id === itemOwnerId),
      completed: false,
      createdBy: { _id: user._id, name: user.name, email: user.email },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as ShoppingItem;

    const listId = selectedList._id;
    quickNameRef.current = '';
    revise(listId, (current) => ({ ...current, items: [optimistic, ...current.items], activeTotal: current.activeTotal + 1 }));
    setName('');
    setQuantity('');
    setWeight('');
    setWeightUnit('');
    setIsShared(true);
    setOwnerId('');
    setShowAddItemModal(false);

    savingRef.current += 1;
    try {
      const created = await shoppingApi.createShoppingItem({
        householdId: selectedHousehold._id,
        listId: selectedList._id,
        name: itemName,
        quantity: itemQuantity,
        weight: itemWeight,
        weightUnit: itemWeightUnit,
        isShared: itemIsShared,
        ownerId: itemOwnerId,
      });
      // Swap the pending row for the saved one, in the same place.
      revise(listId, (current) => patchItem(current, tempId, created), false);
      invalidateCache(`home:dashboard:${selectedHousehold._id}`);
    } catch (error: any) {
      revise(listId, (current) => removeItem(current, tempId));
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToAddItem'));
    } finally {
      savingRef.current -= 1;
      if (savingRef.current === 0 && needsSyncRef.current) syncRef.current();
    }
  };

  const saveCompleted = async (item: ShoppingItem, completed: boolean, onError?: () => void) => {
    // What the server has, so tapping twice with no connection still ends where it began.
    const saved = savedTicksRef.current;
    if (!saved.has(item._id)) saved.set(item._id, !completed);
    await save(item, async () => {
      await shoppingApi.updateShoppingItem(item._id, { completed });
      saved.set(item._id, completed);
    }, () => {
      const was = saved.get(item._id) ?? !completed;
      revise(item.listId, (current) => settle(patchItem(current, item._id, { completed: was })));
      if (onError) onError();
      else Alert.alert(t('common.error'), t('shoppingList.failedToUpdateItem'));
    });
    if (!saveQueueRef.current.has(item._id)) saved.delete(item._id);
  };

  const handleToggleComplete = (item: ShoppingItem) => {
    if (isPending(item)) return;
    const completed = !item.completed;
    revise(item.listId, (current) => patchItem(current, item._id, { completed }), false);
    settleSoon();
    void saveCompleted(item, completed);
  };

  const handleRestoreAll = () => {
    if (!selectedList || completedItems.length === 0) return;

    Alert.alert(
      t('shopping.restoreAll'),
      t('shopping.restoreAllConfirm', { count: completedItems.length }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('shopping.restoreAll'),
          onPress: async () => {
            const restored = pageRef.current.completedItems.filter((item) => item.completed);
            const ids = new Set(restored.map((item) => item._id));
            revise(selectedList._id, (current) => settle({
              ...current,
              completedItems: current.completedItems.map((item) => (ids.has(item._id) ? { ...item, completed: false } : item)),
            }));
            let failed = false;
            await Promise.all(restored.map((item) => saveCompleted(item, false, () => { failed = true; })));
            if (failed) Alert.alert(t('common.error'), t('shoppingList.failedToUpdateItem'));
          },
        },
      ]
    );
  };

  const handleDelete = (item: ShoppingItem) => {
    if (isPending(item)) return;
    Alert.alert(t('shoppingList.deleteItem'), t('shoppingList.deleteItemConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          revise(item.listId, (current) => removeItem(current, item._id));
          void save(item, () => shoppingApi.deleteShoppingItem(item._id), () => {
            revise(item.listId, (current) => insertItem(current, item));
            Alert.alert(t('common.error'), t('shoppingList.failedToDeleteItem'));
          });
        },
      },
    ]);
  };

  const resetAddItemForm = () => {
    setName('');
    setQuantity('');
    setWeight('');
    setWeightUnit('');
    setIsShared(true);
    setOwnerId('');
  };

  const closeEditItem = () => {
    setEditingItem(null);
    setEditItemName('');
    setEditItemQuantity('');
    setEditItemWeight('');
    setEditItemWeightUnit('');
    setEditItemIsShared(true);
    setEditItemOwnerId('');
  };

  if (!selectedHousehold) {
    return (
      <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
        <ScreenHeader title={t('tabs.shopping')} style={gutter} />
        <StatusBarCover />
        <View style={{ flex: 1 }}>
          <View style={styles.emptyContainer}>
            <EmptyState
              icon="home"
              title={t('alerts.selectHousehold')}
              message={t('household.selectHousehold')}
              variant="minimal"
            />
          </View>
        </View>
      </SanctuaryScreenShell>
    );
  }

  const filteredItems = searchText ? items.filter((it) => matchesSearch(it.name, searchText)) : items;
  const filteredCompletedItems = searchText ? completedItems.filter((it) => matchesSearch(it.name, searchText)) : completedItems;
  const nothingFound = !!searchText && filteredItems.length === 0 && filteredCompletedItems.length === 0;
  const completedOpen = showCompleted || !!searchText;

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <View style={{ flex: 1 }}>
          {showSearch ? (
            <SearchHeader
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t('common.search')}
              cancelLabel={t('common.cancel')}
              onCancel={closeSearch}
            />
          ) : null}
          <ScrollView
            ref={scrollRef}
            keyboardDismissMode={showSearch ? 'on-drag' : 'none'}
            style={styles.scrollView}
            contentContainerStyle={[column, { paddingBottom: tabBarSpace }]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={async () => {
                  setRefreshing(true);
                  await loadLists({ quiet: true });
                  setRefreshing(false);
                }}
              />
            }
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {showSearch ? null : (
        <ScreenHeader
              title={selectedList?.name ?? t('tabs.shopping')}
              onPressTitle={selectedList ? () => setShowListSwitcher(true) : undefined}
              titleAccessibilityLabel={selectedList ? `${selectedList.name}. ${t('shopping.switchList')}` : undefined}
              right={
                <>
                  {activeTotal + completedTotal > 0 ? (
                    <HeaderIconButton
                      icon="search"
                      accessibilityLabel={t('common.search')}
                      onPress={() => {
                        setShowQuickAdd(false);
                        scrollRef.current?.scrollTo({ y: 0, animated: false });
                        setShowSearch(true);
                      }}
                    />
                  ) : null}
                  {selectedList ? (
                    <HeaderIconButton
                      icon="more"
                      accessibilityLabel={`${t('common.edit')}: ${selectedList.name}`}
                      onPress={() =>
                        Alert.alert(selectedList.name, undefined, [
                          { text: t('common.edit'), onPress: () => handleEditList(selectedList) },
                          { text: t('common.delete'), style: 'destructive', onPress: () => handleDeleteList(selectedList) },
                          { text: t('common.cancel'), style: 'cancel' },
                        ])
                      }
                    />
                  ) : null}
                </>
              }
            />
            )}
            {loadFailed && items.length === 0 && completedItems.length === 0 ? (
              <LoadFailed onRetry={() => { void loadLists(); }} />
            ) : selectedList ? (
              <>
                {!loading && activeTotal === 0 && completedTotal === 0 ? (
                  <View style={styles.emptyStateWrap}>
                    <EmptyState
                      variant="minimal"
                      icon="bag"
                      title={t('shoppingList.noItemsToBuy')}
                      message={t('shopping.noItemsDescription')}
                    />
                    <PrimaryButton title={t('shopping.addItem')} variant="secondary" onPress={() => setShowAddItemModal(true)} style={styles.emptyAction} />
                  </View>
                ) : loading && items.length === 0 && completedItems.length === 0 ? (
                  <View style={{ paddingVertical: spacing.xxl, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                  </View>
                ) : (
                  <>
                    {nothingFound ? (
                      loadingMoreActive || loadingMoreCompleted ? (
                        <ActivityIndicator color={colors.primary} style={styles.nothingFound} />
                      ) : (
                        <View style={styles.nothingFound}>
                          <AppText style={styles.nothingFoundText}>{t('common.noResults')}</AppText>
                          <TouchableOpacity
                            accessibilityRole="button"
                            style={styles.addSearched}
                            onPress={() => {
                              setName(searchText);
                              closeSearch();
                              setShowQuickAdd(true);
                            }}
                          >
                            <AppText style={styles.expenseActionText}>{t('shopping.addNamed', { name: searchText })}</AppText>
                          </TouchableOpacity>
                        </View>
                      )
                    ) : null}
                    {filteredItems.length > 0 ? (
                      <View style={styles.activeSection}>
                        <Paper style={styles.slip}>
                          {filteredItems.map((item, index) => (
                            <ShoppingItemRow
                              key={item._id}
                              item={item}
                              onToggle={() => handleToggleComplete(item)}
                              onEdit={() => handleEditItem(item)}
                              onDelete={() => handleDelete(item)}
                              isLast={index === filteredItems.length - 1}
                            />
                          ))}
                        </Paper>
                        {!searchText && items.length < activeTotal ? (
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={t('common.loadMore')}
                            accessibilityState={{ disabled: loadingMoreActive, busy: loadingMoreActive }}
                            style={styles.loadMoreRow}
                            onPress={() => loadMoreActive()}
                            disabled={loadingMoreActive}
                            activeOpacity={0.7}
                          >
                            {loadingMoreActive ? (
                              <ActivityIndicator color={colors.primary} />
                            ) : (
                              <AppText style={[styles.loadMoreText, { color: colors.primary }]}>
                                {t('common.loadMore')} ({items.length}/{activeTotal})
                              </AppText>
                            )}
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ) : null}

                    {filteredCompletedItems.length > 0 ? (
                      <View style={styles.completedSection}>
                        <SectionHeader
                          title={t('shopping.completedItems')}
                          count={searchText ? filteredCompletedItems.length : completedTotal}
                          collapsed={!completedOpen}
                          // Matches always show, and "restore all" would reach items the search is hiding.
                          onToggle={searchText ? undefined : () => { animateRows(); setShowCompleted(!showCompleted); }}
                          actionLabel={showCompleted && !searchText ? t('shopping.restoreAll') : undefined}
                          onAction={showCompleted && !searchText ? handleRestoreAll : undefined}
                        />
                        {completedOpen ? (
                          <>
                            <Paper style={styles.slip}>
                              {filteredCompletedItems.map((item, index) => (
                                <ShoppingItemRow
                                  key={item._id}
                                  item={item}
                                  onToggle={() => handleToggleComplete(item)}
                                  onEdit={() => handleEditItem(item)}
                                  onDelete={() => handleDelete(item)}
                                      isLast={index === filteredCompletedItems.length - 1}
                                />
                              ))}
                            </Paper>
                            {!searchText && completedItems.length < completedTotal ? (
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={t('common.loadMore')}
                                accessibilityState={{ disabled: loadingMoreCompleted, busy: loadingMoreCompleted }}
                                style={styles.loadMoreRow}
                                onPress={() => loadMoreCompleted()}
                                disabled={loadingMoreCompleted}
                                activeOpacity={0.7}
                              >
                                {loadingMoreCompleted ? (
                                  <ActivityIndicator color={colors.primary} />
                                ) : (
                                  <AppText style={[styles.loadMoreText, { color: colors.primary }]}>
                                    {t('common.loadMore')} ({completedItems.length}/{completedTotal})
                                  </AppText>
                                )}
                              </TouchableOpacity>
                            ) : null}
                          </>
                        ) : null}
                      </View>
                    ) : null}
                    {completedItems.length > 0 && !searchText && !showSearch ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={styles.expenseAction}
                        onPress={() => {
                          let description = '';
                          for (const item of completedItems) {
                            const next = description ? `${description}, ${item.name}` : item.name;
                            const hasMore = next !== completedItems.map((entry) => entry.name).join(', ') || completedItems.length < completedTotal;
                            if (next.length + (hasMore ? 1 : 0) > 60) break;
                            description = next;
                          }
                          if (description !== completedItems.map((item) => item.name).join(', ') || completedItems.length < completedTotal) description += '…';
                          navigation.getParent()?.navigate('CreateExpense', { prefill: { description, category: 'groceries' } }, { pop: true });
                        }}
                      >
                        <AppText style={styles.expenseActionText}>{t('shopping.addBoughtAsExpense')}</AppText>
                      </TouchableOpacity>
                    ) : null}
                  </>
                )}
              </>
            ) : loading ? null : (
              <View style={styles.noListsWrap}>
                <EmptyState
                  variant="minimal"
                  icon="list"
                  title={t('shopping.noShoppingLists')}
                  message={t('shopping.noItemsDescription')}
                  actionLabel={t('shopping.createList')}
                  onAction={() => {
                    setEditingList(null);
                    setNewListName('');
                    setShowListModal(true);
                  }}
                />
              </View>
            )}
          </ScrollView>

          {selectedList && showQuickAdd ? (
            <View style={[styles.addBar, gutter, { paddingBottom: rail > 0 ? insets.bottom : tabBarSpace }, keyboardOpen && { paddingBottom: spacing.xs }]}>
              <View style={styles.addBarRow}>
                <TextInput
                  ref={quickInputRef}
                  value={name} maxLength={TEXT_LIMITS.itemName}
                  onChangeText={setName}
                  accessibilityLabel={t('shopping.itemName')}
                  placeholder={t('shopping.itemNamePlaceholder')}
                  placeholderTextColor={colors.textTertiary}
                  style={styles.quickInput}
                  onBlur={() => { if (!quickNameRef.current.trim()) setShowQuickAdd(false); }}
                  autoCapitalize="words"
                  multiline
                  submitBehavior="submit"
                  returnKeyType="done"
                  onSubmitEditing={handleAddItem}
                />
                <TouchableOpacity
                  style={styles.addOptions}
                  accessibilityRole="button"
                  accessibilityLabel={t('shopping.addItem')}
                  onPress={() => { Keyboard.dismiss(); setShowAddItemModal(true); }}
                >
                  <Icon name="sliders" size={22} color={colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.quickAdd, !name.trim() && styles.inactive]}
                  accessibilityRole="button"
                  accessibilityLabel={t('shopping.addItem')}
                  accessibilityState={{ disabled: !name.trim() }}
                  disabled={!name.trim()}
                  onPress={handleAddItem}
                >
                  <Icon name="arrow-up" size={22} color={!name.trim() ? colors.textTertiary : colors.onPrimary} />
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>

        <BottomSheetModal
          visible={showListSwitcher}
          onClose={() => setShowListSwitcher(false)}
          closeLabel={t('common.cancel')}
          avoidKeyboard={false}
          style={{ maxHeight: '80%', paddingBottom: Math.max(insets.bottom, spacing.md), backgroundColor: colors.canvas }}
          onDismissed={() => {
            if (createAfterSwitcherRef.current) {
              createAfterSwitcherRef.current = false;
              setEditingList(null);
              setNewListName('');
              setShowListModal(true);
            }
          }}
        >
          <AppText accessibilityRole="header" style={styles.switcherTitle}>{t('shopping.switchList')}</AppText>
          <ScrollView keyboardShouldPersistTaps="handled">
            {lists.map((list) => (
              <ListRow
                key={list._id}
                title={list.name}
                accessibilityState={{ selected: list._id === selectedList?._id }}
                trailing={list._id === selectedList?._id ? <Icon name="check" size={22} color={colors.primary} /> : undefined}
                onPress={() => {
                  if (list._id !== selectedList?._id) {
                    loadGenRef.current += 1;
                    skipItemLoadRef.current = null;
                    setSelectedList(list);
                  }
                  setShowListSwitcher(false);
                }}
              />
            ))}
            <TouchableOpacity accessibilityRole="button" style={styles.createListRow} onPress={() => {
              createAfterSwitcherRef.current = true;
              setShowListSwitcher(false);
            }}>
              <AppText style={styles.expenseActionText}>{t('shopping.createList')}</AppText>
            </TouchableOpacity>
          </ScrollView>
        </BottomSheetModal>
        <AddListSheet
          loading={listSaving}
          visible={showListModal}
          title={editingList ? t('shopping.editList') : t('shopping.createList')}
          name={newListName}
          onNameChange={setNewListName}
          placeholder={t('shopping.listName')}
          submitLabel={editingList ? t('common.update') : t('common.create')}
          cancelLabel={t('common.cancel')}
          onSubmit={editingList ? handleUpdateList : handleCreateList}
          onCancel={() => {
            setShowListModal(false);
            setEditingList(null);
            setNewListName('');
          }}
          onClose={() => {
            setShowListModal(false);
            setEditingList(null);
            setNewListName('');
          }}
          isEditing={!!editingList}
        />

        <AddItemSheet
          visible={showAddItemModal}
          title={t('shopping.addItem')}
          name={name}
          onNameChange={setName}
          quantity={quantity}
          onQuantityChange={setQuantity}
          weight={weight}
          onWeightChange={setWeight}
          weightUnit={weightUnit}
          onWeightUnitChange={(v) => setWeightUnit(v as WeightUnit | '')}
          weightUnits={weightUnits}
          isShared={isShared}
          onSharedChange={(shared) => {
            setIsShared(shared);
            if (shared) setOwnerId('');
          }}
          ownerId={ownerId}
          onOwnerSelect={setOwnerId}
          members={selectedHousehold.members}
          namePlaceholder={t('shopping.itemNamePlaceholder')}
          quantityPlaceholder={t('shopping.quantity')}
          weightPlaceholder={t('shopping.weight')}
          unitPlaceholder={t('shopping.unit')}
          noneUnitLabel={t('common.none')}
          sharedLabel={t('shopping.shared')}
          personalLabel={t('shopping.personal')}
          assignedToLabel={t('shopping.assignedTo')}
          selectPersonLabel={t('shopping.assignedTo')}
          submitLabel={t('shopping.addItem')}
          cancelLabel={t('common.cancel')}
          onSubmit={handleAddItem}
          onCancel={() => {
            setShowAddItemModal(false);
            resetAddItemForm();
          }}
          onClose={() => {
            setShowAddItemModal(false);
            resetAddItemForm();
          }}
          submitDisabled={!name.trim() || (!isShared && !ownerId)}
        />

        {/* Edit Item Modal */}
        <BottomSheetModal visible={editingItem !== null} style={styles.modalContent}
          closeLabel={t('common.cancel')} onClose={closeEditItem}>
          <FormHeader title={t('shopping.editItem')} onCancel={closeEditItem} />
          <ScrollView contentContainerStyle={styles.modalScrollContent} style={styles.modalScrollView}
            keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <NameField value={editItemName} maxLength={TEXT_LIMITS.itemName} onChangeText={setEditItemName} label={t('shopping.itemName')}
              placeholder={t('shopping.itemNamePlaceholder')} autoFocus={false} />
            <FormInputRow value={editItemQuantity}
              onChangeText={(text) => setEditItemQuantity(cleanQuantityInput(text))}
              label={t('shopping.quantity')} placeholder={t('common.optional')} keyboardType="number-pad" />
            <FormInputRow value={editItemWeight}
              onChangeText={(text) => setEditItemWeight(cleanAmountInput(text))}
              label={t('shopping.weight')} placeholder={t('common.optional')} keyboardType="decimal-pad" />
            <View accessible accessibilityRole="button"
              accessibilityLabel={`${t('shopping.unit')}: ${editItemWeightUnit || t('common.none')}`}
              accessibilityState={{ expanded: showEditUnitPicker }} onAccessibilityTap={() => setShowEditUnitPicker(true)}>
              <FormRow label={t('shopping.unit')} value={editItemWeightUnit || t('common.none')}
                onPress={() => setShowEditUnitPicker(true)} />
            </View>
            <FormRow label={t('shopping.shared')}>
              <Switch value={editItemIsShared} accessibilityLabel={t('shopping.shared')}
                trackColor={{ false: colors.border, true: colors.primary }}
                onValueChange={(shared) => { Keyboard.dismiss(); setEditItemIsShared(shared); if (shared) setEditItemOwnerId(''); }} />
            </FormRow>
            {!editItemIsShared && selectedHousehold && (
              <View style={styles.ownerSelect}>
                <AppText style={styles.ownerLabel}>{t('shopping.assignedTo')}</AppText>
                {selectedHousehold.members.map((member) => (
                  <TouchableOpacity key={member._id} accessibilityRole="radio"
                    accessibilityState={{ checked: editItemOwnerId === member._id }} style={styles.ownerOption}
                    onPress={() => { Keyboard.dismiss(); setEditItemOwnerId(member._id); }}>
                    <Avatar name={member.name} uri={member.avatarUrl} size={32} />
                    <AppText style={[styles.ownerOptionText, editItemOwnerId === member._id && styles.ownerOptionTextSelected]}>{member.name}</AppText>
                    {editItemOwnerId === member._id ? <Icon name="check" size={22} color={colors.primary} /> : null}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </ScrollView>
          <FormFooter title={t('common.update')} onPress={handleUpdateItem} disabled={!editItemName.trim()} />
          <UnitPickerModal
            visible={showEditUnitPicker}
            onClose={() => setShowEditUnitPicker(false)}
            selectedValue={editItemWeightUnit}
            onSelect={(v) => setEditItemWeightUnit((v as WeightUnit | '') || '')}
            units={weightUnits}
            title={t('shopping.selectUnit')}
            noneLabel={t('common.none')}
            cancelLabel={t('common.cancel')}
          />
        </BottomSheetModal>
      </KeyboardAvoidingView>
      <StatusBarCover />
    </SanctuaryScreenShell>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  keyboardAvoid: { flex: 1 },
  scrollView: { flex: 1 },
  activeSection: { marginTop: spacing.sm },
  nothingFound: { alignItems: 'center', paddingTop: spacing.xxl, paddingHorizontal: spacing.xl },
  nothingFoundText: { fontSize: 17, lineHeight: 22, color: colors.textSecondary },
  addSearched: { minHeight: 44, justifyContent: 'center', marginTop: spacing.xs },
  completedSection: { marginTop: spacing.sm },
  noListsWrap: { marginTop: spacing.md },
  emptyAction: { marginHorizontal: spacing.xl, marginBottom: spacing.md },
  emptyStateWrap: { marginTop: spacing.sm },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadMoreRow: { minHeight: 44, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, alignItems: 'center' },
  loadMoreText: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, textAlign: 'center' },
  addBar: { zIndex: 20, elevation: 20, backgroundColor: colors.canvas, paddingHorizontal: spacing.xl, paddingTop: spacing.xs },
  addBarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  slip: { paddingHorizontal: 0, paddingTop: spacing.xs, paddingBottom: spacing.xxs },
  quickInput: { ...inputReset, flex: 1, minWidth: 0, minHeight: 44, fontSize: 17, color: colors.text, backgroundColor: colors.tint, borderRadius: 22, paddingHorizontal: spacing.md, paddingVertical: 11 },
  addOptions: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  quickAdd: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  switcherTitle: { fontSize: 20, ...display.bold, color: colors.text, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  createListRow: { minHeight: 60, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  expenseAction: { minHeight: 44, justifyContent: 'center', marginHorizontal: spacing.xl, paddingVertical: spacing.sm },
  expenseActionText: { fontSize: 16, fontWeight: fontWeights.semibold, color: colors.primary },
  inactive: { backgroundColor: colors.tint },
  modalContent: { maxHeight: '90%', backgroundColor: colors.canvas },
  modalScrollView: { flexGrow: 0, flexShrink: 1 },
  modalScrollContent: { paddingBottom: spacing.md },
  ownerSelect: { marginHorizontal: spacing.xl, marginVertical: spacing.md },
  ownerLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, color: colors.textSecondary, marginBottom: spacing.sm },
  ownerOption: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 60, paddingVertical: spacing.sm },
  ownerOptionText: { flex: 1, fontSize: fontSizes.md, color: colors.text },
  ownerOptionTextSelected: { color: colors.primary, fontWeight: fontWeights.semibold },
});
