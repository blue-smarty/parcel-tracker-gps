const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function createQueue() {
  const secure = new Map();
  const rows = [];
  let nextId = 1;
  const database = {
    async execAsync() {},
    async runAsync(sql, ...params) {
      if (sql.startsWith('INSERT')) {
        rows.push({ id: nextId++, queue_id: params[0], payload: params[1] });
      } else if (sql.startsWith('DELETE')) {
        const index = rows.findIndex((row) => row.queue_id === params[0]);
        if (index >= 0) rows.splice(index, 1);
      } else {
        throw new Error(`Unexpected SQL: ${sql}`);
      }
    },
    async getFirstAsync(sql, queueId) {
      const matching = rows.filter((row) => row.queue_id === queueId);
      return sql.startsWith('SELECT COUNT')
        ? { count: matching.length }
        : matching[0] ?? null;
    },
  };
  class Key {
    constructor(bytes) { this.bytes = bytes; }
    static async generate() { return new Key(crypto.randomBytes(32)); }
    static async import(value, encoding) { return new Key(Buffer.from(value, encoding)); }
    async encoded(encoding) { return this.bytes.toString(encoding); }
  }
  const expoCrypto = {
    AESEncryptionKey: Key,
    AESSealedData: { fromCombined: (data) => Buffer.from(data, 'base64') },
    CryptoDigestAlgorithm: { SHA256: 'sha256' },
    digestStringAsync: async (algorithm, value) => crypto.createHash(algorithm).update(value).digest('hex'),
    async aesEncryptAsync(base64, key) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key.bytes, iv);
      const ciphertext = Buffer.concat([cipher.update(Buffer.from(base64, 'base64')), cipher.final()]);
      const combined = Buffer.concat([iv, ciphertext, cipher.getAuthTag()]);
      return { combined: async () => combined.toString('base64') };
    },
    async aesDecryptAsync(combined, key) {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key.bytes, combined.subarray(0, 12));
      decipher.setAuthTag(combined.subarray(-16));
      return Buffer.concat([decipher.update(combined.subarray(12, -16)), decipher.final()]).toString('base64');
    },
  };
  const modules = {
    'expo-crypto': expoCrypto,
    'expo-secure-store': {
      getItemAsync: async (key) => secure.get(key) ?? null,
      setItemAsync: async (key, value) => { secure.set(key, value); },
    },
    'expo-sqlite': { openDatabaseAsync: async () => database },
    'js-base64': require('js-base64'),
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/expoGoQueue.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, { exports, require: (name) => {
    if (!(name in modules)) throw new Error(`Unexpected import: ${name}`);
    return modules[name];
  } });
  return { queue: new exports.ExpoGoQueue(), rows, secure };
}

test('encrypts queued actions, isolates couriers, and retries in FIFO order', async () => {
  const { queue, rows, secure } = createQueue();
  queue.useCourier('courier-a');
  const first = { method: 'PUT', path: '/private-delivery', body: { note: 'sensitive' } };
  const second = { method: 'POST', path: '/another-delivery', body: null };
  await Promise.all([queue.enqueue(first), queue.enqueue(second)]);
  assert.equal(secure.size, 1);
  assert.equal(await queue.length(), 2);
  assert.ok(!JSON.stringify(rows).includes('sensitive'));
  assert.ok(!JSON.stringify(rows).includes('courier-a'));
  assert.deepEqual(JSON.parse(JSON.stringify(await queue.first())), { ...first, id: rows[0].id });

  queue.useCourier('courier-b');
  assert.equal(await queue.length(), 0);
  await queue.enqueue({ method: 'POST', path: '/other', body: null });
  queue.useCourier('courier-a');
  await queue.removeFirst();
  assert.deepEqual(JSON.parse(JSON.stringify(await queue.first())), { ...second, id: rows[0].id });
  assert.equal(await queue.length(), 1);
  queue.useCourier('courier-b');
  assert.equal(await queue.length(), 1);
});

test('rejects tampered encrypted queue entries', async () => {
  const { queue, rows } = createQueue();
  queue.useCourier('courier-a');
  await queue.enqueue({ method: 'POST', path: '/proof', body: { barcode: 'secret' } });
  const bytes = Buffer.from(rows[0].payload, 'base64');
  bytes[12] ^= 1;
  rows[0].payload = bytes.toString('base64');
  await assert.rejects(queue.first());
  assert.equal(await queue.length(), 1);
});
