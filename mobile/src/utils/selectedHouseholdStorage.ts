import AsyncStorage from '@react-native-async-storage/async-storage';

export const SELECTED_HOUSEHOLD_STORAGE_KEY = 'selected_household';
let generation = 0;
export const selectedHouseholdGeneration = () => generation;
let writes: Promise<unknown> = Promise.resolve();

// Serialize selection writes and sign-out removal so late disk writes cannot restore it.
export const storeSelectedHousehold = (value: string | null, expectedGeneration = generation): Promise<unknown> => {
  if (expectedGeneration !== generation) return writes;
  writes = writes.then(() => expectedGeneration !== generation ? undefined : value === null
    ? AsyncStorage.removeItem(SELECTED_HOUSEHOLD_STORAGE_KEY)
    : AsyncStorage.setItem(SELECTED_HOUSEHOLD_STORAGE_KEY, value)).catch(() => {});
  return writes;
};

export const clearSelectedHousehold = (): Promise<unknown> => {
  generation += 1;
  return storeSelectedHousehold(null);
};

export const readSelectedHousehold = async (): Promise<string | null> => {
  await writes;
  return AsyncStorage.getItem(SELECTED_HOUSEHOLD_STORAGE_KEY).catch(() => null);
};
