const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function createApi(fetch) {
  const modules = {
    'js-base64': require('js-base64'),
    'expo-constants': { __esModule: true, default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } },
    'expo-secure-store': { setItemAsync: async () => {}, deleteItemAsync: async () => {} },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/courierApi.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, fetch, require: (name) => {
    if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
    return modules[name];
  } });
  const queue = { useCourier() {}, enqueue: async () => { throw new Error('Unexpected queue write'); } };
  return new exports.CourierApi('http://backend:8080', queue);
}

function response(status, data) {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => JSON.stringify(data),
    json: async () => data,
  };
}

test('concurrent writes share one CSRF token and use the native cookie jar', async () => {
  let cookie;
  let tokenRequests = 0;
  const fetch = async (url, options) => {
    if (url.endsWith('/me')) return response(200, { courierId: 'courier' });
    assert.equal(options.credentials, 'include');
    if (url.endsWith('/api/csrf')) {
      tokenRequests++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      cookie = 'token-1';
      return response(200, { token: cookie });
    }
    assert.equal(options.headers.Cookie, undefined);
    assert.equal(options.headers['X-XSRF-TOKEN'], cookie);
    return response(200, {});
  };
  const api = createApi(fetch);
  await api.signIn('courier', 'password');
  await Promise.all([api.accept('a', true), api.accept('b', true)]);
  assert.equal(tokenRequests, 1);
});

test('retries once after a CSRF-specific rejection using the refreshed cookie', async () => {
  let cookie = 'old';
  let tokenRequests = 0;
  let writes = 0;
  const fetch = async (url, options) => {
    if (url.endsWith('/me')) return response(200, { courierId: 'courier' });
    if (url.endsWith('/api/csrf')) {
      tokenRequests++;
      return response(200, { token: cookie });
    }
    writes++;
    if (writes === 1) cookie = 'fresh';
    if (options.headers['X-XSRF-TOKEN'] !== cookie) return response(403, { code: 'CSRF_INVALID' });
    return response(200, {});
  };
  const api = createApi(fetch);
  await api.signIn('courier', 'password');
  await api.accept('a', true);
  assert.equal(tokenRequests, 2);
  assert.equal(writes, 2);
});

test('does not retry unrelated authorization failures or retry CSRF indefinitely', async () => {
  for (const code of ['FORBIDDEN', 'CSRF_INVALID']) {
    let writes = 0;
    const fetch = async (url) => {
      if (url.endsWith('/me')) return response(200, { courierId: 'courier' });
      if (url.endsWith('/api/csrf')) return response(200, { token: 'token' });
      writes++;
      return response(403, { code });
    };
    const api = createApi(fetch);
    await api.signIn('courier', 'password');
    await assert.rejects(api.accept('a', true), /Request failed \(403\)/);
    assert.equal(writes, code === 'CSRF_INVALID' ? 2 : 1);
  }
});
