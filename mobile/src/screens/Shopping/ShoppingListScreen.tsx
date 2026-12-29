import React, { useEffect, useState, useRef, useMemo } from 'react';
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
  Platform,
  ActivityIndicator,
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
import { ScreenHeader, HeaderIconButton, StatusBarCover } from '../../components/ui/ScreenHeader';
import { ListRow } from '../../components/ui/ListRow';
import { useShoppingMotion } from '../../components/Shopping/useShoppingMotion';
import { SearchBar } from '../../components/ui/SearchBar';
import { SectionHeader } from '../../components/Shopping/SectionHeader';
import { AddListSheet } from '../../components/Shopping/AddListSheet';
import { AddItemSheet } from '../../components/Shopping/AddItemSheet';
import { UnitPickerModal } from '../../components/Shopping/UnitPickerModal';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useThemeColors, fontSizes, fontWeights, spacing, TAB_BAR_HEIGHT, ThemeColors } from '../../theme';
import { Ionicons } from '@expo/vector-icons';
import { FormTextInput } from '../../components/FormTextInput';
import { DEFAULT_STALE_TIME_MS, getCached, dedupedFetch, invalidateCache, setCached, updateCached } from '../../utils/queryCache';

const weightUnits: WeightUnit[] = ['lbs', 'kg', 'g', 'oz', 'liter', 'ml', 'fl oz', 'cup', 'pint', 'quart', 'gallon'];

/** First batch size for to-buy and completed items (same as expenses-style pagination). */
const SHOPPING_ITEMS_PAGE_SIZE = 50;

type ShoppingItemsPage = {
  items: ShoppingItem[];
  completedItems: ShoppingItem[];
  activeTotal: number;
  completedTotal: number;
};

const shoppingListsKey = (householdId: string) => `shopping:lists:${householdId}`;
const shoppingItemsKey = (listId: string) => `shopping:items:${listId}:page0`;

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
  const styles = useMemo(() => createStyles(colors, insets.bottom), [colors, insets.bottom]);
  const initialOverview = selectedHousehold ? getCached<ShoppingOverview>(`shopping:overview:${selectedHousehold._id}`) : undefined;
  const [lists, setLists] = useState<ShoppingList[]>(() => initialOverview?.lists ?? []);
  const [selectedList, setSelectedList] = useState<ShoppingList | null>(() => initialOverview?.lists.find((list) => list._id === initialOverview.selectedListId) ?? null);
  const [items, setItems] = useState<ShoppingItem[]>(() => initialOverview?.active.items ?? []);
  const [completedItems, setCompletedItems] = useState<ShoppingItem[]>(() => initialOverview?.completed.items ?? []);
  const [activeTotal, setActiveTotal] = useState(() => initialOverview?.active.total ?? 0);
  const [completedTotal, setCompletedTotal] = useState(() => initialOverview?.completed.total ?? 0);
  const [loadingMoreActive, setLoadingMoreActive] = useState(false);
  const [loadingMoreCompleted, setLoadingMoreCompleted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [name, setName] = useState('');
  const quickNameRef = useRef(name);
  quickNameRef.current = name;
  const quickInputRef = useRef<TextInput>(null);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showListSwitcher, setShowListSwitcher] = useState(false);
  const createAfterSwitcherRef = useRef(false);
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
  const [addingItem, setAddingItem] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const loadGenRef = useRef(0);
  const skipItemLoadRef = useRef<string | null>(null);

  useEffect(() => navigation.addListener('tabAdd' as any, () => {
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
      setItems([]);
      setCompletedItems([]);
      setActiveTotal(0);
      setCompletedTotal(0);
    }
  }, [selectedList?._id]);

  const loadLists = async (opts?: { quiet?: boolean }) => {
    if (!selectedHousehold) return;
    const gen = ++loadGenRef.current;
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
      setItems(overview.active.items);
      setCompletedItems(overview.completed.items);
      setActiveTotal(overview.active.total);
      setCompletedTotal(overview.completed.total);
      setCached(shoppingListsKey(householdId), overview.lists);
      if (list) setCached(shoppingItemsKey(list._id), { items: overview.active.items, completedItems: overview.completed.items,
        activeTotal: overview.active.total, completedTotal: overview.completed.total });
    };
    const cached = getCached<ShoppingOverview>(key);
    // Quiet: what is on screen is newer than the saved copy, so wait for the server.
    if (opts?.quiet && selectedList?.householdId === householdId) { /* keep the screen as it is */ }
    else if (cached && (!selectedList || selectedList.householdId !== householdId || selectedList._id === cached.selectedListId)) apply(cached);
    else {
      if (selectedList?.householdId !== householdId) {
        setLists([]);
        setSelectedList(null);
        setItems([]);
        setCompletedItems([]);
      }
      setLoading(true);
    }
    const listId = selectedList?.householdId === householdId ? selectedList._id : cached?.selectedListId ?? undefined;
    try {
      const overview = await dedupedFetch(key, () => shoppingApi.getOverview(householdId, listId));
      if (gen !== loadGenRef.current) return;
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

  const loadItems = async () => {
    if (!selectedList) return;
    const gen = ++loadGenRef.current;
    const listId = selectedList._id;
    setLoadingMoreActive(false);
    setLoadingMoreCompleted(false);

    setLoadFailed(false);
    const cached = getCached<ShoppingItemsPage>(shoppingItemsKey(listId));
    if (cached) {
      setItems(cached.items);
      setCompletedItems(cached.completedItems);
      setActiveTotal(cached.activeTotal);
      setCompletedTotal(cached.completedTotal);
    } else {
      // Never show the previous list's items under this one.
      setItems([]);
      setCompletedItems([]);
      setActiveTotal(0);
      setCompletedTotal(0);
      setLoading(true);
    }
    try {
      const page = await dedupedFetch<ShoppingItemsPage>(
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
      if (gen !== loadGenRef.current) return;
      if (selectedHousehold) {
        const key = `shopping:overview:${selectedHousehold._id}`;
        const overview: ShoppingOverview = {
          lists, selectedListId: listId, active: { items: page.items, total: page.activeTotal },
          completed: { items: page.completedItems, total: page.completedTotal },
        };
        if (getCached(key)) updateCached<ShoppingOverview>(key, () => overview, { markStale: true });
        else setCached(key, overview);
      }
      setItems(page.items);
      setCompletedItems(page.completedItems);
      setActiveTotal(page.activeTotal);
      setCompletedTotal(page.completedTotal);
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

  const loadMoreActive = async () => {
    if (!selectedList || loadingMoreActive || items.length >= activeTotal) return;
    setLoadingMoreActive(true);
    const gen = loadGenRef.current;
    try {
      const raw = await shoppingApi.getShoppingItems(selectedList._id, false, {
        limit: SHOPPING_ITEMS_PAGE_SIZE,
        skip: items.length,
      });
      if (gen !== loadGenRef.current) return;
      const { items: next, total } = unwrapShoppingItems(raw);
      setItems((prev) => [...prev, ...next]);
      setActiveTotal(total);
    } catch (error) {
      if (__DEV__) console.error('Failed to load more active items:', error);
    } finally {
      if (gen === loadGenRef.current) setLoadingMoreActive(false);
    }
  };

  const loadMoreCompleted = async () => {
    if (!selectedList || loadingMoreCompleted || completedItems.length >= completedTotal) return;
    setLoadingMoreCompleted(true);
    const gen = loadGenRef.current;
    try {
      const raw = await shoppingApi.getShoppingItems(selectedList._id, true, {
        limit: SHOPPING_ITEMS_PAGE_SIZE,
        skip: completedItems.length,
      });
      if (gen !== loadGenRef.current) return;
      const { items: next, total } = unwrapShoppingItems(raw);
      setCompletedItems((prev) => [...prev, ...next]);
      setCompletedTotal(total);
    } catch (error) {
      if (__DEV__) console.error('Failed to load more completed items:', error);
    } finally {
      if (gen === loadGenRef.current) setLoadingMoreCompleted(false);
    }
  };

  const handleCreateList = async () => {
    if (!selectedHousehold || !newListName.trim()) {
      Alert.alert(t('common.error'), t('shoppingList.enterListName'));
      return;
    }

    try {
      const newList = await shoppingApi.createShoppingList({
        householdId: selectedHousehold._id,
        name: newListName.trim(),
      });
      invalidateCache(shoppingListsKey(selectedHousehold._id));
      setNewListName('');
      setShowListModal(false);
      await loadLists();
      setSelectedList(newList);
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToCreateList'));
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

    try {
      const updatedList = await shoppingApi.updateShoppingList(editingList._id, {
        name: newListName.trim(),
      });
      if (selectedHousehold) invalidateCache(shoppingListsKey(selectedHousehold._id));
      setNewListName('');
      setShowListModal(false);
      setEditingList(null);
      await loadLists();
      // Update selected list if it was the one being edited
      if (selectedList?._id === editingList._id) {
        setSelectedList(updatedList);
      }
    } catch (error: any) {
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToUpdateList'));
    }
  };

  const handleEditItem = (item: ShoppingItem) => {
    setEditingItem(item);
    setEditItemName(item.name);
    setEditItemQuantity(item.quantity?.toString() || '');
    setEditItemWeight(item.weight?.toString() || '');
    setEditItemWeightUnit((item.weightUnit as WeightUnit) || '');
    setEditItemIsShared(item.isShared);
    setEditItemOwnerId(item.ownerId?._id || '');
  };

  const handleUpdateItem = async () => {
    if (!editingItem || !editItemName.trim()) {
      Alert.alert(t('common.error'), t('shoppingList.enterItemName'));
      return;
    }

    if (!editItemIsShared && !editItemOwnerId) {
      Alert.alert(t('common.error'), t('shoppingList.selectOwnerForPersonal'));
      return;
    }

    // Optimistic update - update UI immediately
    const updatedItem: ShoppingItem = {
      ...editingItem,
      name: editItemName.trim(),
      quantity: editItemQuantity ? parseInt(editItemQuantity, 10) : undefined,
      weight: editItemWeight ? parseInt(editItemWeight, 10) : undefined,
      weightUnit: editItemWeightUnit || undefined,
      isShared: editItemIsShared,
      ownerId: editItemIsShared
        ? undefined
        : selectedHousehold?.members.find((member) => member._id === editItemOwnerId),
    };

    // Update local state immediately
    setItems(items.map(item =>
      item._id === editingItem._id ? updatedItem : item
    ));
    setCompletedItems(completedItems.map(item =>
      item._id === editingItem._id ? updatedItem : item
    ));

    // Close modal immediately
    setEditingItem(null);
    setEditItemName('');
    setEditItemQuantity('');
    setEditItemWeight('');
    setEditItemWeightUnit('');
    setShowEditUnitPicker(false);
    setEditItemIsShared(true);
    setEditItemOwnerId('');

    // Then sync with server in background
    try {
      await shoppingApi.updateShoppingItem(editingItem._id, {
        name: editItemName.trim(),
        quantity: editItemQuantity ? parseInt(editItemQuantity, 10) : null,
        weight: editItemWeight ? parseInt(editItemWeight, 10) : null,
        weightUnit: editItemWeightUnit || null,
        isShared: editItemIsShared,
        ownerId: editItemIsShared ? undefined : editItemOwnerId,
      });
      // Reload to ensure we have the latest data from server
      loadItems();
    } catch (error: any) {
      // If item was deleted by another user, just refresh silently
      if (error.response?.status === 404) {
        loadItems();
        return;
      }
      // If update fails, reload to revert optimistic update
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToUpdateItem'));
      loadItems();
    }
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
            if (selectedList?._id === list._id) {
              setSelectedList(null);
            }
            await loadLists();
          } catch (error) {
            if (__DEV__) console.error('Failed to delete list:', error);
            Alert.alert(t('common.error'), t('shoppingList.failedToDeleteList'));
          }
        },
      },
    ]);
  };

  const handleAddItem = async () => {
    if (addingItem) return; // Prevent double submission

    if (!selectedHousehold || !user || !selectedList || !name.trim()) {
      Alert.alert(t('common.error'), t('shoppingList.enterItemName'));
      return;
    }

    if (!isShared && !ownerId) {
      Alert.alert(t('common.error'), t('shoppingList.selectOwnerForPersonal'));
      return;
    }

    // Insert a pending row; replace it with the server result or roll it back.
    const tempId = `pending-${Date.now()}`;
    const itemName = name.trim();
    const itemQuantity = quantity ? parseInt(quantity, 10) : undefined;
    const itemWeight = weight ? parseInt(weight, 10) : undefined;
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
        : { _id: itemOwnerId || '', name: '', email: '' },
      completed: false,
      createdBy: { _id: user._id, name: user.name, email: user.email },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as ShoppingItem;

    setItems((prev) => [optimistic, ...prev]);
    setActiveTotal((n) => n + 1);
    setName('');
    setQuantity('');
    setWeight('');
    setWeightUnit('');
    setIsShared(true);
    setOwnerId('');
    setShowAddItemModal(false);

    setAddingItem(true);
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
      // Swap the pending row with the real server response (gives us the real
      // _id, any populated user fields, etc.).
      setItems((prev) => prev.map((it) => (it._id === tempId ? (created as ShoppingItem) : it)));
      invalidateCache(`shopping:items:${selectedList._id}`);
    } catch (error: any) {
      // Roll back the optimistic insert.
      setItems((prev) => prev.filter((it) => it._id !== tempId));
      setActiveTotal((n) => Math.max(0, n - 1));
      Alert.alert(t('common.error'), error.response?.data?.error || t('shoppingList.failedToAddItem'));
    } finally {
      setAddingItem(false);
    }
  };

  const handleToggleComplete = async (item: ShoppingItem) => {
    // Optimistic update - remove from current list immediately
    if (item.completed) {
      setCompletedItems(prev => prev.filter(i => i._id !== item._id));
    } else {
      setItems(prev => prev.filter(i => i._id !== item._id));
    }

    try {
      await shoppingApi.updateShoppingItem(item._id, {
        completed: !item.completed,
      });
      if (selectedList) invalidateCache(`shopping:items:${selectedList._id}`);
      if (selectedHousehold) invalidateCache(`home:dashboard:${selectedHousehold._id}`);
      loadItems();
    } catch (error: any) {
      // If item was already deleted/modified by another user, just refresh
      if (error.response?.status === 404) {
        // Item no longer exists - another user likely deleted it
        loadItems();
        return;
      }
      if (__DEV__) console.error('Failed to update item:', error);
      // Revert optimistic update on other errors
      loadItems();
    }
  };

  const handleRestoreAll = async () => {
    if (!selectedList || completedItems.length === 0) return;

    Alert.alert(
      t('shopping.restoreAll'),
      t('shopping.restoreAllConfirm', { count: completedItems.length }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('shopping.restoreAll'),
          onPress: async () => {
            try {
              setLoading(true);
              // Use allSettled to handle partial failures gracefully
              const results = await Promise.allSettled(
                completedItems.map(item =>
                  shoppingApi.updateShoppingItem(item._id, {
                    completed: false,
                  })
                )
              );

              // Check if any failed (excluding 404s which mean item was already deleted)
              const realFailures = results.filter(r =>
                r.status === 'rejected' &&
                (r.reason as any)?.response?.status !== 404
              );

              if (realFailures.length > 0) {
                if (__DEV__) console.error('Some items failed to restore:', realFailures);
              }

              await loadItems();
            } catch (error) {
              if (__DEV__) console.error('Failed to restore items:', error);
              await loadItems();
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleDelete = async (item: ShoppingItem) => {
    Alert.alert(t('shoppingList.deleteItem'), t('shoppingList.deleteItemConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          // Optimistic update - remove from list immediately
          setItems(prev => prev.filter(i => i._id !== item._id));
          setCompletedItems(prev => prev.filter(i => i._id !== item._id));

          try {
            await shoppingApi.deleteShoppingItem(item._id);
            if (selectedList) invalidateCache(`shopping:items:${selectedList._id}`);
            // The home dashboard shows shopping stats — those are stale now.
            if (selectedHousehold) invalidateCache(`home:dashboard:${selectedHousehold._id}`);
          } catch (error: any) {
            // If item was already deleted by another user, just refresh silently
            if (error.response?.status === 404) {
              loadItems();
              return;
            }
            if (__DEV__) console.error('Failed to delete item:', error);
            Alert.alert(t('common.error'), t('shoppingList.failedToDeleteItem'));
            loadItems();
          }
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

  if (!selectedHousehold) {
    return (
      <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
        <ScreenHeader title={t('tabs.shopping')} />
        <StatusBarCover />
        <View style={{ flex: 1 }}>
          <View style={styles.emptyContainer}>
            <EmptyState
              icon="home-outline"
              title={t('alerts.selectHousehold')}
              message={t('household.selectHousehold')}
              variant="minimal"
            />
          </View>
        </View>
      </SanctuaryScreenShell>
    );
  }

  const q = searchQuery.trim().toLowerCase();
  const filteredItems = q
    ? items.filter((it) => it.name.toLowerCase().includes(q))
    : items;
  const filteredCompletedItems = q
    ? completedItems.filter((it) => it.name.toLowerCase().includes(q))
    : completedItems;

  return (
    <SanctuaryScreenShell edges={[]} innerStyle={styles.container}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={async () => {
                  if (!selectedHousehold) return;
                  await loadLists();
                }}
              />
            }
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
        <ScreenHeader
              title={selectedList?.name ?? t('tabs.shopping')}
              onPressTitle={selectedList ? () => setShowListSwitcher(true) : undefined}
              titleAccessibilityLabel={selectedList ? `${selectedList.name}. ${t('shopping.switchList')}` : undefined}
              right={
                <>
                  <HeaderIconButton
                    icon="search-outline"
                    accessibilityLabel={t('common.search')}
                    onPress={() => setShowSearch((v) => !v)}
                  />
                  {selectedList ? (
                    <HeaderIconButton
                      icon="ellipsis-horizontal"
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
            {showSearch || searchQuery ? (
              <View style={styles.searchPad}>
                <SearchBar
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder={t('common.search')}
                />
              </View>
            ) : null}
            {loadFailed && items.length === 0 && completedItems.length === 0 ? (
              <LoadFailed onRetry={() => { void loadLists(); }} />
            ) : selectedList ? (
              <>
                {!loading && activeTotal === 0 && completedTotal === 0 ? (
                  <View style={styles.emptyStateWrap}>
                    <EmptyState
                      variant="minimal"
                      icon="cart-outline"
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
                    {filteredItems.length > 0 ? (
                      <View style={styles.activeSection}>
                        <View>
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
                        </View>
                        {!q && items.length < activeTotal ? (
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={t('common.loadMore')}
                            accessibilityState={{ disabled: loadingMoreActive, busy: loadingMoreActive }}
                            style={styles.loadMoreRow}
                            onPress={loadMoreActive}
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
                          count={q ? filteredCompletedItems.length : completedTotal}
                          collapsed={!showCompleted}
                          onToggle={() => setShowCompleted(!showCompleted)}
                          actionLabel={showCompleted ? t('shopping.restoreAll') : undefined}
                          onAction={showCompleted ? handleRestoreAll : undefined}
                        />
                        {showCompleted ? (
                          <>
                            <View>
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
                            </View>
                            {!q && completedItems.length < completedTotal ? (
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={t('common.loadMore')}
                                accessibilityState={{ disabled: loadingMoreCompleted, busy: loadingMoreCompleted }}
                                style={styles.loadMoreRow}
                                onPress={loadMoreCompleted}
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
                    {completedItems.length > 0 && !q && !showSearch ? (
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
                          navigation.getParent()?.navigate('CreateExpense', { prefill: { description, category: 'groceries' } });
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
                  icon="list-outline"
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
            <View style={[styles.addBar, keyboardOpen && { paddingBottom: spacing.xs }]}>
              <View style={styles.addBarRow}>
                <TextInput
                  ref={quickInputRef}
                  value={name}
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
                  <Ionicons name="options-outline" size={22} color={colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.quickAdd, (!name.trim() || addingItem) && styles.inactive]}
                  accessibilityRole="button"
                  accessibilityLabel={t('shopping.addItem')}
                  accessibilityState={{ disabled: !name.trim() || addingItem, busy: addingItem }}
                  disabled={!name.trim() || addingItem}
                  onPress={handleAddItem}
                >
                  {addingItem ? <ActivityIndicator color={colors.textTertiary} /> : <Ionicons name="arrow-up" size={22} color={!name.trim() ? colors.textTertiary : colors.onPrimary} />}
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
                trailing={list._id === selectedList?._id ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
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
          quantityPlaceholder={t('shopping.quantityOptional')}
          weightPlaceholder={t('shopping.weightOptional')}
          unitPlaceholder={t('shopping.selectUnit')}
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
          submitting={addingItem}
          submitDisabled={!name.trim() || (!isShared && !ownerId)}
        />

        {/* Edit Item Modal */}
        <BottomSheetModal
          visible={editingItem !== null}
          style={styles.modalContent}
          closeLabel={t('common.cancel')}
          onClose={() => {
            setEditingItem(null);
            setEditItemName('');
            setEditItemQuantity('');
            setEditItemWeight('');
            setEditItemWeightUnit('');
            setEditItemIsShared(true);
            setEditItemOwnerId('');
          }}
        >
                <View style={styles.modalHeader}>
                  <AppText accessibilityRole="header" style={styles.modalHeaderTitle}>{t('shopping.editItem')}</AppText>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t('common.close')}
                    style={styles.modalCloseButton}
                    onPress={() => {
                      setEditingItem(null);
                      setEditItemName('');
                      setEditItemQuantity('');
                      setEditItemWeight('');
                      setEditItemWeightUnit('');
                      setEditItemIsShared(true);
                      setEditItemOwnerId('');
                    }}
                  >
                    <Ionicons name="close-outline" size={24} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  contentContainerStyle={styles.modalScrollContent}
                  style={styles.modalScrollView}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  <FormTextInput
                    value={editItemName}
                    onChangeText={setEditItemName}
                    label={t('shopping.itemName')}
                    placeholder={t('shopping.itemNamePlaceholder')}
                    autoFocus
                  />

                  <View style={styles.rowInputs}>
                    <View style={styles.rowInputHalf}>
                      <FormTextInput
                        value={editItemQuantity}
                        onChangeText={(text) => {
                          const numericValue = text.replace(/[^0-9]/g, '');
                          setEditItemQuantity(numericValue);
                        }}
                        label={t('shopping.quantityOptional')}
                        placeholder={t('shopping.quantityOptional')}
                        keyboardType="number-pad"
                      />
                    </View>
                    <View style={styles.rowInputHalf}>
                      <View>
                        <FormTextInput
                          value={editItemWeight}
                          onChangeText={(text) => {
                            const numericValue = text.replace(/[^0-9]/g, '');
                            setEditItemWeight(numericValue);
                          }}
                          label={t('shopping.weightOptional')}
                          placeholder={t('shopping.weightOptional')}
                          keyboardType="number-pad"
                        />
                        <View style={styles.dropdownContainer}>
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`${t('shopping.selectUnit')}: ${editItemWeightUnit || t('common.none')}`}
                            accessibilityState={{ expanded: showEditUnitPicker }}
                            style={styles.dropdownButton}
                            onPress={() => setShowEditUnitPicker(true)}
                            activeOpacity={0.7}
                          >
                            <AppText style={[styles.dropdownButtonText, !editItemWeightUnit && styles.dropdownPlaceholder]}>
                              {editItemWeightUnit || t('shopping.selectUnit')}
                            </AppText>
                            <Ionicons name="chevron-down-outline" size={20} color={colors.textSecondary} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </View>

                  <View style={styles.toggleSection}>
                    <AppText style={styles.toggleLabel}>{t('shopping.shared')}</AppText>
                    <View style={styles.toggleGroup}>
                      <TouchableOpacity
                        accessibilityRole="radio"
                        accessibilityState={{ checked: editItemIsShared }}
                        style={[styles.toggle, editItemIsShared && styles.toggleActive]}
                        onPress={() => {
                          setEditItemIsShared(true);
                          setEditItemOwnerId('');
                        }}
                      >
                        {editItemIsShared ? <Ionicons name="checkmark-outline" size={22} color={colors.text} /> : null}
                        <AppText style={editItemIsShared ? styles.toggleTextActive : styles.toggleText}>
                          {t('common.yes')}
                        </AppText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        accessibilityRole="radio"
                        accessibilityState={{ checked: !editItemIsShared }}
                        style={[styles.toggle, !editItemIsShared && styles.toggleActive]}
                        onPress={() => setEditItemIsShared(false)}
                      >
                        {!editItemIsShared ? <Ionicons name="checkmark-outline" size={22} color={colors.text} /> : null}
                        <AppText style={!editItemIsShared ? styles.toggleTextActive : styles.toggleText}>
                          {t('common.no')}
                        </AppText>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {!editItemIsShared && selectedHousehold && (
                    <View style={styles.ownerSelect}>
                      <AppText style={styles.ownerLabel}>{t('shopping.assignedTo')}</AppText>
                      <View>
                        {selectedHousehold.members.map((member) => (
                          <TouchableOpacity
                            accessibilityRole="radio"
                            accessibilityState={{ checked: editItemOwnerId === member._id }}
                            key={member._id}
                            style={[
                              styles.ownerOption,
                              editItemOwnerId === member._id && styles.ownerOptionSelected,
                            ]}
                            onPress={() => setEditItemOwnerId(member._id)}
                          >
                            <AppText style={[
                              styles.ownerOptionText,
                              editItemOwnerId === member._id && styles.ownerOptionTextSelected,
                            ]}>
                              {member.name}
                            </AppText>
                            {editItemOwnerId === member._id ? <Ionicons name="checkmark-outline" size={22} color={colors.primary} /> : null}
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                  )}
                </ScrollView>

                <View style={styles.modalFooter}>
                  <View style={styles.modalActions}>
                    <View style={styles.modalActionButton}>
                      <PrimaryButton
                        title={t('common.cancel')}
                        onPress={() => {
                          setEditingItem(null);
                          setEditItemName('');
                          setEditItemQuantity('');
                          setEditItemWeight('');
                          setEditItemWeightUnit('');
                          setEditItemIsShared(true);
                          setEditItemOwnerId('');
                        }}
                        variant="outline"
                      />
                    </View>
                    <View style={styles.modalActionButton}>
                      <PrimaryButton
                        title={t('common.update')}
                        onPress={handleUpdateItem}
                        disabled={!editItemName.trim()}
                      />
                    </View>
                  </View>
                </View>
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

const createStyles = (colors: ThemeColors, bottomInset: number) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  keyboardAvoid: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { paddingTop: 0, paddingBottom: TAB_BAR_HEIGHT },
  activeSection: { marginTop: spacing.sm },
  searchPad: { marginHorizontal: spacing.xl, marginBottom: spacing.sm },
  completedSection: { marginTop: spacing.sm },
  noListsWrap: { marginTop: spacing.md },
  emptyAction: { marginHorizontal: spacing.xl, marginBottom: spacing.md },
  emptyStateWrap: { marginTop: spacing.sm },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadMoreRow: { minHeight: 44, paddingVertical: spacing.md, paddingHorizontal: spacing.xl, alignItems: 'center' },
  loadMoreText: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, textAlign: 'center' },
  addBar: { zIndex: 20, elevation: 20, backgroundColor: colors.canvas, paddingHorizontal: spacing.xl, paddingTop: spacing.xs, paddingBottom: TAB_BAR_HEIGHT },
  addBarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  quickInput: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 17, color: colors.text, backgroundColor: colors.tint, borderRadius: 22, paddingHorizontal: spacing.md, paddingVertical: 11 },
  addOptions: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  quickAdd: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  switcherTitle: { fontSize: 20, fontWeight: fontWeights.bold, color: colors.text, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  createListRow: { minHeight: 60, justifyContent: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.sm },
  expenseAction: { minHeight: 44, justifyContent: 'center', marginHorizontal: spacing.xl, paddingVertical: spacing.sm },
  expenseActionText: { fontSize: 16, fontWeight: fontWeights.semibold, color: colors.primary },
  inactive: { backgroundColor: colors.tint },
  modalContent: { maxHeight: '90%', flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  modalCloseButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalHeaderTitle: { flex: 1, fontSize: 20, fontWeight: fontWeights.bold, color: colors.text },
  modalScrollView: { flex: 1 },
  modalScrollContent: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
  modalFooter: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: Math.max(bottomInset, spacing.md), backgroundColor: colors.canvas },
  rowInputs: { gap: spacing.sm, marginBottom: spacing.md },
  rowInputHalf: { minWidth: 0 },
  dropdownContainer: { marginTop: spacing.xs },
  dropdownButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 50, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, padding: spacing.md, backgroundColor: colors.canvas },
  dropdownButtonText: { flex: 1, fontSize: fontSizes.md, color: colors.text },
  dropdownPlaceholder: { color: colors.textSecondary },
  toggleSection: { marginBottom: spacing.md },
  toggleLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, color: colors.textSecondary, marginBottom: spacing.sm },
  toggleGroup: { flexDirection: 'row', gap: spacing.xxs, padding: spacing.xxs, backgroundColor: colors.canvas },
  toggle: { flex: 1, flexDirection: 'row', gap: spacing.xxs, minHeight: 44, padding: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  toggleActive: { backgroundColor: colors.tint },
  toggleText: { flexShrink: 1, color: colors.textSecondary, fontSize: fontSizes.md, textAlign: 'center' },
  toggleTextActive: { flexShrink: 1, color: colors.text, fontWeight: fontWeights.semibold, fontSize: fontSizes.md, textAlign: 'center' },
  ownerSelect: { marginBottom: spacing.md },
  ownerLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.semibold, color: colors.textSecondary, marginBottom: spacing.sm },
  ownerOption: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56, padding: spacing.md, backgroundColor: colors.canvas },
  ownerOptionSelected: { backgroundColor: colors.tint },
  ownerOptionText: { flex: 1, fontSize: fontSizes.md, color: colors.text },
  ownerOptionTextSelected: { color: colors.primary, fontWeight: fontWeights.semibold },
  modalActions: { gap: spacing.sm },
  modalActionButton: { alignSelf: 'stretch' },
});
