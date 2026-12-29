export const isMissingAggregateRoute = (error: unknown): boolean => {
  const response = (error as { response?: { status?: number; data?: { error?: string; code?: string } } })?.response;
  return response?.status === 404 && !/household.*(not.found|does.not.exist)|not.found.*household/i.test(response.data?.error || '') &&
    !/HOUSEHOLD.*NOT_FOUND/i.test(response.data?.code || '');
};

