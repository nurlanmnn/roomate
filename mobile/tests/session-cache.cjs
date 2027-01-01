// Native storage is mocked; these checks never contact the backend.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const axios = {
  AxiosError: class extends Error {
    constructor(message, code, config, request, response) {
      super(message);
      Object.assign(this, { code, config, request, response });
    }
  },
  create: () => {
    let before, onSuccess, onFailure;
    const client = {
      defaults: {},
      interceptors: {
        request: { use: (fn) => { before = fn; } },
        response: { use: (success, failure) => { onSuccess = success; onFailure = failure; } },
      },
    };
    const request = async (method, url) => {
      const config = await before({ method, url, headers: {} });
      try { return await onSuccess(await client.defaults.adapter(config)); }
      catch (error) { return onFailure(error); }
    };
    client.get = (url) => request('get', url);
    client.post = (url) => request('post', url);
    return client;
  },
};
const root = path.resolve(__dirname, '..');

function load(relative, mocks, globals = {}) {
  const filename = path.join(root, relative);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module, exports: module.exports, __DEV__: false, process: { env: {} }, URL,
    console, setTimeout, clearTimeout, ...globals,
    require: (name) => Object.hasOwn(mocks, name) ? mocks[name] : require(name),
  }, { filename });
  return module.exports;
}

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const flush = async () => { for (let i = 0; i < 15; i += 1) await Promise.resolve(); };

async function sessionChecks() {
  let stored = 'legacy-token';
  let failRead = false;
  const writes = [];
  const secureStore = {
    AFTER_FIRST_UNLOCK: 17,
    getItemAsync: async () => { if (failRead) throw new Error('locked'); return stored; },
    setItemAsync: async (key, token, options) => { stored = token; writes.push(options); },
    deleteItemAsync: async () => { stored = null; },
  };
  const { apiClient } = load('src/api/apiClient.ts', {
    axios, 'expo-secure-store': secureStore, 'expo-constants': { expoConfig: { extra: { apiUrl: 'https://example.invalid' } } },
    'react-native': { NativeModules: {} }, '../utils/perfDebug': { perfAddNetworkEntry() {} },
  });
  let invalidations = 0;
  apiClient.onSessionInvalid(() => { invalidations += 1; });
  const client = apiClient.instance;
  let adapter;
  client.defaults.adapter = (config) => adapter(config);
  const failure = (config, status, data) => Promise.reject(new axios.AxiosError('test', undefined, config, {}, { config, status, data, headers: {} }));
  const success = (config, token) => ({ config, status: 200, data: {}, headers: token ? { 'x-renewed-token': token } : {} });
  assert.equal(await apiClient.getTokenCached(), 'legacy-token');
  adapter = (config) => failure(config, 401, { error: 'Invalid email or password' });
  await assert.rejects(client.post('/auth/login'));
  assert.equal(await apiClient.getTokenCached(), 'legacy-token');
  adapter = (config) => failure(config, 503, { error: 'Unavailable' });
  await assert.rejects(client.get('/auth/me'));
  assert.equal(await apiClient.getTokenCached(), 'legacy-token');
  adapter = (config) => Promise.reject(new axios.AxiosError('offline', undefined, config));
  await assert.rejects(client.get('/auth/me'));
  assert.equal(await apiClient.getTokenCached(), 'legacy-token');
  adapter = (config) => failure(config, 401, { error: 'Wrong current password' });
  await assert.rejects(client.post('/auth/change-password'));
  assert.equal(invalidations, 0);

  const old = deferred();
  const started = deferred();
  adapter = async (config) => { started.resolve(); await old.promise; return failure(config, 401, { code: 'SESSION_INVALID' }); };
  const staleRequest = client.get('/expenses');
  const staleRejected = assert.rejects(staleRequest);
  await started.promise;
  await apiClient.setToken('new-token');
  old.resolve();
  await staleRejected;
  assert.equal(await apiClient.getTokenCached(), 'new-token');
  assert.equal(invalidations, 0);

  adapter = async (config) => success(config, 'renewed-token');
  await client.get('/auth/me');
  assert.equal(await apiClient.getTokenCached(), 'renewed-token');
  assert.equal(writes.at(-1).keychainAccessible, secureStore.AFTER_FIRST_UNLOCK);

  const renewal = deferred();
  const renewalStarted = deferred();
  adapter = async (config) => { renewalStarted.resolve(); await renewal.promise; return success(config, 'must-not-resurrect'); };
  const renewalRequest = client.get('/auth/me');
  await renewalStarted.promise;
  await apiClient.clearToken();
  renewal.resolve();
  await renewalRequest;
  assert.equal(await apiClient.getTokenCached(), null);

  await apiClient.setToken('invalid-token');
  adapter = (config) => failure(config, 401, { code: 'SESSION_INVALID' });
  await assert.rejects(client.get('/expenses'));
  assert.equal(await apiClient.getTokenCached(), null);
  assert.equal(invalidations, 1);
  await apiClient.setToken('old-me-token');
  adapter = (config) => failure(config, 401, { error: 'Expired' });
  await assert.rejects(client.get('/auth/me'));
  assert.equal(invalidations, 2);
  failRead = true;
  const freshClient = load('src/api/apiClient.ts', {
    axios, 'expo-secure-store': secureStore, 'expo-constants': {},
    'react-native': { NativeModules: {} }, '../utils/perfDebug': { perfAddNetworkEntry() {} },
  }).apiClient;
  await assert.rejects(freshClient.getTokenCached());
  failRead = false;
  stored = 'read-recovered';
  assert.equal(await freshClient.getTokenCached(), 'read-recovered');
  console.log('PASS: legacy tokens, transient failures, credential 401s, stale 401s, renewals, logout, invalidation, keychain retry');
}

async function cacheChecks() {
  const disk = new Map();
  const timers = new Map();
  let timerId = 0;
  const storage = {
    getItem: async (key) => disk.get(key) ?? null,
    setItem: async (key, value) => { disk.set(key, value); },
    removeItem: async (key) => { disk.delete(key); },
  };
  const mocks = { '@react-native-async-storage/async-storage': storage };
  const globals = {
    setTimeout: (fn) => { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout: (id) => timers.delete(id),
  };
  const runWrites = async () => { const pending = [...timers.values()]; timers.clear(); pending.forEach((fn) => fn()); await flush(); };
  let cache = load('src/utils/queryCache.ts', mocks, globals);
  await cache.hydrateCache('alice');
  cache.setCached('home:dashboard:h1', { balance: 2 });
  cache.setCached('expenses:h1:full', { private: 'not allowlisted' });
  cache.setCached('expenses:h1:page0', { avatarUrl: 'data:image/jpeg;base64,abc' });
  cache.setCached('expenses:h1:summary', { large: 'x'.repeat(256_001) });
  cache.setCached('calendar:h1:week', { events: [] });
  cache.setCached('expenses:h1:person:jo', [{ id: 'e1' }]);
  await runWrites();
  let snapshot = JSON.parse(disk.get('query_cache_v1'));
  assert.equal(snapshot.userId, 'alice');
  assert.deepEqual(Object.keys(snapshot.entries).sort(), ['calendar:h1:week', 'expenses:h1:person:jo', 'home:dashboard:h1']);
  snapshot.entries['households:list'] = { data: ['expired'], savedAt: Date.now() - 15 * 86400000 };
  disk.set('query_cache_v1', JSON.stringify(snapshot));

  cache = load('src/utils/queryCache.ts', mocks, globals);
  await cache.hydrateCache('alice');
  assert.equal(cache.getCached('home:dashboard:h1').balance, 2);
  assert.equal(cache.isFresh('home:dashboard:h1', 30000), false);
  assert.equal(cache.getCached('households:list'), undefined);
  cache.updateCached('home:dashboard:h1', () => ({ balance: 3 }), { markStale: true });
  assert.equal(cache.isFresh('home:dashboard:h1', 30000), false);
  await runWrites();
  assert.equal(JSON.parse(disk.get('query_cache_v1')).entries['home:dashboard:h1'].data.balance, 3);
  cache.invalidateCache('home:dashboard:');
  await runWrites();
  assert.equal(JSON.parse(disk.get('query_cache_v1')).entries['home:dashboard:h1'], undefined);

  const old = deferred();
  const request = cache.dedupedFetch('expenses:h1:page0', () => old.promise);
  await flush();
  cache.invalidateCache('expenses:h1');
  old.resolve({ stale: true });
  await request;
  assert.equal(cache.getCached('expenses:h1:page0'), undefined);
  assert.equal(cache.getCached('expenses:h1:person:jo'), undefined);
  const late = deferred();
  const lateRequest = cache.dedupedFetch('home:dashboard:h1', () => late.promise);
  await flush();
  cache.setCached('households:list', ['alice']);
  cache.clearAllCache();
  await cache.hydrateCache('bob');
  late.resolve({ owner: 'alice' });
  await lateRequest;
  await runWrites();
  assert.equal(cache.getCached('home:dashboard:h1'), undefined);
  assert.equal(cache.getCached('households:list'), undefined);
  assert.equal(disk.get('query_cache_v1'), undefined);
  cache.setCached('households:list', ['bob']);
  await runWrites();
  await cache.hydrateCache('charlie');
  assert.equal(cache.getCached('households:list'), undefined);
  await flush();
  assert.equal(disk.get('query_cache_v1'), undefined);
  console.log('PASS: cache allowlist, size and image limits, TTL, stale hydration, updates, invalidation, late responses, account isolation');
}

async function aggregateChecks() {
  const entries = new Map();
  const stamps = new Map();
  let clock = 0;
  const inflight = new Map();
  const cache = {
    getCached: (key) => entries.get(key),
    getCachedAt: (key) => stamps.get(key),
    setCached: (key, data) => { entries.set(key, data); stamps.set(key, ++clock); },
    dedupedFetch: async (key, fetcher, opts) => {
      if (opts?.staleTime && entries.has(key)) return entries.get(key);
      if (inflight.has(key)) return inflight.get(key);
      const promise = Promise.resolve().then(fetcher).then((data) => { cache.setCached(key, data); return data; });
      inflight.set(key, promise);
      try { return await promise; } finally { inflight.delete(key); }
    },
  };
  let combinedCalls = 0;
  let separateCalls = 0;
  let sentTimeZone;
  let fail;
  const dashboard = { homeSummary: { expenseCount: 4 }, balances: [], events: [], shoppingStats: { total: 3, pending: 2 },
    settlements: { items: [{ _id: 'payment' }], total: 9 } };
  const fallback = load('src/api/homeDashboardFallback.ts', {});
  const { fetchHomeDashboard } = load('src/api/homeDashboard.ts', {
    './homeDashboardFallback': fallback,
    '../utils/deviceTimeZone': { deviceTimeZone: () => 'Asia/Baku' },
    './apiClient': { apiClient: { instance: { get: async (_url, options) => { combinedCalls += 1; sentTimeZone = options?.params?.timeZone; if (fail) throw fail; return { data: dashboard }; } } } },
    './expensesApi': { expensesApi: {
      getHomeExpenseSummary: async () => { separateCalls += 1; return dashboard.homeSummary; },
      getBalances: async () => { separateCalls += 1; return []; },
    } },
    './eventsApi': { eventsApi: { getEvents: async () => { separateCalls += 1; return { items: [] }; } } },
    './shoppingApi': { shoppingApi: { getHouseholdItemStats: async () => { separateCalls += 1; return dashboard.shoppingStats; } } },
    './settlementsApi': { settlementsApi: { getSettlements: async () => { separateCalls += 1; return dashboard.settlements; } } },
    '../utils/queryCache': cache,
  });
  await Promise.all([fetchHomeDashboard('h1'), fetchHomeDashboard('h1')]);
  assert.equal(combinedCalls, 1);
  assert.equal(sentTimeZone, 'Asia/Baku', 'month totals follow the phone\'s clock');
  assert.equal(separateCalls, 0);
  assert.equal(entries.get('expenses:h1:summary').expenseCount, 4);
  assert.equal(entries.get('settlements:h1:history:all:page0').total, 9);
  entries.set('expenses:h1:summary', { expenseCount: 5 });
  await fetchHomeDashboard('h1', 30_000);
  assert.equal(entries.get('expenses:h1:summary').expenseCount, 5, 'a reused snapshot must not overwrite newer data');
  fail = { response: { status: 404, data: { error: 'Cannot GET /households/h1/dashboard' } } };
  await fetchHomeDashboard('h1');
  assert.equal(separateCalls, 4);
  fail = { response: { status: 404, data: { error: 'Household not found' } } };
  await assert.rejects(fetchHomeDashboard('missing'));
  assert.equal(separateCalls, 4);
  fail = { response: { status: 403, data: { error: 'Forbidden' } } };
  await assert.rejects(fetchHomeDashboard('forbidden'));
  assert.equal(separateCalls, 4);

  let requested;
  const { shoppingApi } = load('src/api/shoppingApi.ts', {
    './homeDashboardFallback': fallback, '../utils/queryCache': { invalidateCache() {} },
    './apiClient': { apiClient: { instance: { get: async (url, options) => {
      requested = { url, options };
      return { data: { selectedListId: options.params.listId } };
    } } } },
  });
  await shoppingApi.getOverview('h1', 'last-list');
  assert.equal(requested.url, '/shopping/household/h1/overview');
  assert.equal(requested.options.params.listId, 'last-list');
  assert.equal(requested.options.params.limit, 50);
  const calls = [];
  const legacyShopping = load('src/api/shoppingApi.ts', {
    './homeDashboardFallback': fallback, '../utils/queryCache': { invalidateCache() {} },
    './apiClient': { apiClient: { instance: { get: async (url, options) => {
      calls.push(url);
      if (url.includes('/overview')) throw { response: { status: 404, data: { error: 'Route not found' } } };
      if (url.includes('/lists/household/')) return { data: [{ _id: 'first' }, { _id: 'last-list' }] };
      return { data: { items: [{ listId: url.split('/').at(-1), completed: options.params.completed }], total: 1 } };
    } } } },
  }).shoppingApi;
  let overview = await legacyShopping.getOverview('h1', 'last-list');
  assert.equal(overview.selectedListId, 'last-list');
  assert.equal(overview.active.items[0].listId, 'last-list');
  assert.equal(overview.active.items[0].completed, 'false');
  assert.equal(overview.completed.items[0].completed, 'true');
  overview = await legacyShopping.getOverview('h1', 'foreign-list');
  assert.equal(overview.selectedListId, 'first');
  assert.equal(calls.length, 8);
  console.log('PASS: shared dashboard dedupe, cache seeding, compatible 404 fallbacks, household access errors, shopping selection');
}

async function selectionAndMessageChecks() {
  const disk = new Map();
  const { storeSelectedHousehold, clearSelectedHousehold, selectedHouseholdGeneration, readSelectedHousehold } = load('src/utils/selectedHouseholdStorage.ts', {
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => disk.get(key) ?? null,
      setItem: async (key, value) => { disk.set(key, value); },
      removeItem: async (key) => { disk.delete(key); },
    },
  });
  const gen = selectedHouseholdGeneration();
  const pending = storeSelectedHousehold('alice', gen);
  await clearSelectedHousehold();
  await pending;
  await storeSelectedHousehold('late-alice', gen);
  assert.equal(await readSelectedHousehold(), null);
  await storeSelectedHousehold('bob');
  assert.equal(await readSelectedHousehold(), 'bob');
  const { authErrorMessage } = load('src/utils/authErrorMessage.ts', {});
  const t = (key) => key;
  assert.equal(authErrorMessage({}, t), 'auth.connectionProblem');
  assert.equal(authErrorMessage({ response: { status: 401 } }, t), 'auth.invalidCredentials');
  assert.equal(authErrorMessage({ response: { status: 429 } }, t), 'auth.tooManyAttempts');
  assert.equal(authErrorMessage({ response: { status: 503 } }, t), 'auth.serverProblem');
  for (const locale of ['en', 'de', 'es', 'fr', 'tr']) {
    const messages = load(`src/locales/${locale}.ts`, {}).default.auth;
    for (const key of ['connectionProblem', 'tooManyAttempts', 'serverProblem', 'restoreRetry', 'photoLoadError']) {
      assert.ok(messages[key], `${locale}.${key}`);
    }
  }
  console.log('PASS: selection write cancellation, auth error classification, all five locales');
}

async function changeRaceChecks() {
  const storage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
  const cache = load('src/utils/queryCache.ts', { '@react-native-async-storage/async-storage': { __esModule: true, default: storage } });
  await cache.hydrateCache('alice');
  cache.setCached('events', ['old']);
  let finish;
  const reading = cache.dedupedFetch('events', () => new Promise((resolve) => { finish = resolve; }));
  await new Promise(setImmediate);
  cache.updateCached('events', (rows) => ['saved', ...rows]);
  finish(['old']);
  assert.equal((await reading).join(), 'saved,old');
  assert.equal(cache.getCached('events').join(), 'saved,old');

  const { fetchAll } = load('src/utils/fetchAll.ts', {});
  for (const count of [0, 499, 500, 501, 1234]) {
    const all = Array.from({ length: count }, (_, i) => ({ _id: String(i) }));
    const rows = await fetchAll(async (page) => page
      ? { items: all.slice(page.skip, page.skip + page.limit), total: count } : all.slice(0, 500));
    assert.equal(rows.length, count);
  }
  console.log('PASS: a slow read cannot undo a saved change, lists longer than 500 load completely');
}

(async () => {
  await sessionChecks();
  await changeRaceChecks();
  await cacheChecks();
  await aggregateChecks();
  await selectionAndMessageChecks();
})().catch((error) => { console.error(error); process.exitCode = 1; });
