import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { decode, encode, encodeURI as encodeBase64Url } from 'js-base64';

import type { QueuedRequest } from './offlineQueue';

type CourierKey = {
  key: Crypto.AESEncryptionKey;
  queueId: string;
};

export class ExpoGoQueue {
  private courierId: string | null = null;
  private databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
  private keys = new Map<string, Promise<CourierKey>>();

  useCourier(courierId: string): void {
    this.courierId = courierId;
  }

  async enqueue(request: Omit<QueuedRequest, 'id'>): Promise<void> {
    const { key, queueId } = await this.courierKey();
    const encrypted = await Crypto.aesEncryptAsync(encode(JSON.stringify(request)), key);
    const database = await this.database();
    await database.runAsync(
      'INSERT INTO encrypted_requests (queue_id, payload) VALUES (?, ?)',
      queueId,
      await encrypted.combined('base64'),
    );
  }

  async first(): Promise<QueuedRequest | null> {
    const { key, queueId } = await this.courierKey();
    const database = await this.database();
    const row = await database.getFirstAsync<{ id: number; payload: string }>(
      'SELECT id, payload FROM encrypted_requests WHERE queue_id = ? ORDER BY id LIMIT 1',
      queueId,
    );
    if (!row) return null;
    const sealed = Crypto.AESSealedData.fromCombined(row.payload);
    const clear = await Crypto.aesDecryptAsync(sealed, key, { output: 'base64' });
    const request = JSON.parse(decode(clear)) as Omit<QueuedRequest, 'id'>;
    return { ...request, id: row.id };
  }

  async removeFirst(): Promise<void> {
    const { queueId } = await this.courierKey();
    const database = await this.database();
    await database.runAsync(
      'DELETE FROM encrypted_requests WHERE id = ' +
        '(SELECT id FROM encrypted_requests WHERE queue_id = ? ORDER BY id LIMIT 1)',
      queueId,
    );
  }

  async length(): Promise<number> {
    const { queueId } = await this.courierKey();
    const database = await this.database();
    const result = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM encrypted_requests WHERE queue_id = ?',
      queueId,
    );
    if (!result) throw new Error('Could not read the offline queue length.');
    return result.count;
  }

  private courierKey(): Promise<CourierKey> {
    const courierId = this.courierId;
    if (!courierId) throw new Error('Courier is not signed in.');
    let promise = this.keys.get(courierId);
    if (!promise) {
      promise = this.loadCourierKey(courierId).catch((error: unknown) => {
        this.keys.delete(courierId);
        throw error;
      });
      this.keys.set(courierId, promise);
    }
    return promise;
  }

  private async loadCourierKey(courierId: string): Promise<CourierKey> {
    const storageKey = `parcel-tracker-expo-go-queue-key-${encodeBase64Url(courierId)}`;
    let encoded = await SecureStore.getItemAsync(storageKey);
    if (!encoded) {
      const generated = await Crypto.AESEncryptionKey.generate();
      encoded = await generated.encoded('hex');
      await SecureStore.setItemAsync(storageKey, encoded);
    }
    const key = await Crypto.AESEncryptionKey.import(encoded, 'hex');
    const queueId = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, encoded);
    return { key, queueId };
  }

  private database(): Promise<SQLite.SQLiteDatabase> {
    this.databasePromise ??= this.openDatabase().catch((error: unknown) => {
      this.databasePromise = null;
      throw error;
    });
    return this.databasePromise;
  }

  private async openDatabase(): Promise<SQLite.SQLiteDatabase> {
    const database = await SQLite.openDatabaseAsync('courier-expo-go.db');
    await database.execAsync(
      'CREATE TABLE IF NOT EXISTS encrypted_requests (' +
        'id INTEGER PRIMARY KEY AUTOINCREMENT, ' +
        'queue_id TEXT NOT NULL, ' +
        'payload TEXT NOT NULL)',
    );
    return database;
  }
}
