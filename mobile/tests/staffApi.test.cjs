const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function createApi(fetch, store = new Map()) {
  const modules = {
    'js-base64': require('js-base64'),
    'expo-constants': {
      __esModule: true,
      default: { executionEnvironment: 'standalone' },
      ExecutionEnvironment: { StoreClient: 'storeClient' },
    },
    'expo-secure-store': {
      getItemAsync: async key => store.get(key) ?? null,
      setItemAsync: async (key, value) => store.set(key, value),
      deleteItemAsync: async key => store.delete(key),
    },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/staffApi.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    fetch,
    require: name => {
      if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
      return modules[name];
    },
  });
  return { api: new exports.StaffApi('http://backend:8080'), store };
}

function response(status, data) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => JSON.stringify(data),
    json: async () => data,
  };
}

test('admin and dispatcher accounts are verified by the server before credentials are saved', async () => {
  const store = new Map();
  const fetch = async (_url, options) => {
    assert.match(options.headers.Authorization, /^Basic /);
    return response(200, { username: 'operator', name: 'operator', role: 'DISPATCHER' });
  };
  const { api } = createApi(fetch, store);
  const identity = await api.signIn('operator', 'long-password', 'DISPATCHER');
  assert.equal(identity.role, 'DISPATCHER');
  assert.equal(store.get('staff-username'), 'operator');
  assert.equal(store.get('staff-password'), 'long-password');

  await assert.rejects(api.signIn('operator', 'long-password', 'ADMIN'), /administrator accounts/);
  assert.equal(store.has('staff-username'), false);
  assert.equal(store.has('staff-password'), false);

  const adminStore = new Map();
  const admin = createApi(async () => response(200, {
    username: 'admin',
    name: 'admin',
    role: 'ADMIN',
  }), adminStore);
  assert.equal((await admin.api.signIn('admin', 'long-password', 'ADMIN')).role, 'ADMIN');
  assert.equal(adminStore.get('staff-username'), 'admin');
});

test('parcel assignment uses the CSRF token and URL-encodes parcel identifiers', async () => {
  const requests = [];
  let cookieToken = 'csrf-1';
  const fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/api/auth/me')) {
      return response(200, { username: 'admin', name: 'admin', role: 'ADMIN' });
    }
    if (url.endsWith('/api/csrf')) return response(200, { token: cookieToken });
    if (options.headers['X-XSRF-TOKEN'] !== cookieToken) {
      return response(403, { code: 'CSRF_INVALID' });
    }
    return response(200, { id: 'parcel/1', courierId: 'courier-2' });
  };
  const { api } = createApi(fetch);
  await api.signIn('admin', 'long-password', 'ADMIN');
  await api.assignCourier('parcel/1', 'courier-2');

  const write = requests.at(-1);
  assert.equal(write.url, 'http://backend:8080/api/parcels/parcel%2F1/courier');
  assert.equal(write.options.method, 'PUT');
  assert.equal(write.options.headers['X-XSRF-TOKEN'], 'csrf-1');
  assert.deepEqual(JSON.parse(write.options.body), { courierId: 'courier-2' });
});

test('restored staff credentials must still authenticate as a staff account', async () => {
  const store = new Map([
    ['staff-username', 'staff'],
    ['staff-password', 'long-password'],
  ]);
  const fetch = async () => response(200, { username: 'staff', name: 'staff', role: 'CUSTOMER' });
  const { api } = createApi(fetch, store);
  await assert.rejects(api.restoreCredentials(), /administrator and dispatcher accounts/);
  assert.equal(store.has('staff-username'), false);
  assert.equal(store.has('staff-password'), false);
});

test('assignment retries once after a CSRF-specific rejection', async () => {
  let token = 'expired';
  let tokenRequests = 0;
  let writes = 0;
  const fetch = async (url, options) => {
    if (url.endsWith('/api/auth/me')) {
      return response(200, { username: 'dispatcher', name: 'dispatcher', role: 'DISPATCHER' });
    }
    if (url.endsWith('/api/csrf')) {
      tokenRequests++;
      return response(200, { token });
    }
    writes++;
    if (writes === 1) {
      token = 'fresh';
      return response(403, { code: 'CSRF_INVALID' });
    }
    assert.equal(options.headers['X-XSRF-TOKEN'], 'fresh');
    return response(200, {});
  };
  const { api } = createApi(fetch);
  await api.signIn('dispatcher', 'long-password', 'DISPATCHER');
  await api.assignCourier('parcel-1', 'courier-1');
  assert.equal(tokenRequests, 2);
  assert.equal(writes, 2);
});
