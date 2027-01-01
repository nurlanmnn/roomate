// Must match the backend schemas.
export const TEXT_LIMITS = {
  personName: 80,
  householdName: 120,
  address: 200,
  listName: 120,
  itemName: 120,
  expenseDescription: 200,
  eventTitle: 120,
  eventDescription: 2000,
  choreName: 100,
  templateName: 120,
} as const;
