import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import { ExpoGoQueue } from './expoGoQueue';

export type QueuedRequest = {
  id: number;
  method: string;
  path: string;
  body: Record<string, unknown> | null;
};

const KEY_STORAGE_KEY = 'courier-offline-database-key';
const DATABASE_NAME = 'courier-offline.db';

export class OfflineQueue {
  private courierId: string | null = null;
  private databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;
  private expoGoQueue = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
    ? new ExpoGoQueue()
    : null;

  useCourier(courierId: string): void {
    this.courierId = courierId;
    this.expoGoQueue?.useCourier(courierId);
  }

  async enqueue(request: Omit<QueuedRequest, 'id'>): Promise<void> {
    if (this.expoGoQueue) return this.expoGoQueue.enqueue(request);
    const courierId = this.requireCourier();
    const database = await this.database();
    await database.runAsync(
      'INSERT INTO offline_requests (courier_id, method, path, body) VALUES (?, ?, ?, ?)',
      courierId,
      request.method,
      request.path,
      request.body === null ? null : JSON.stringify(request.body),
    );
  }

  async first(): Promise<QueuedRequest | null> {
    if (this.expoGoQueue) return this.expoGoQueue.first();
    const courierId = this.requireCourier();
    const database = await this.database();
    const request = await database.getFirstAsync<{
      id: number;
      method: string;
      path: string;
      body: string | null;
    }>(
      'SELECT id, method, path, body FROM offline_requests WHERE courier_id = ? ORDER BY id LIMIT 1',
      courierId,
    );
    if (!request) return null;
    return {
      ...request,
      body: request.body === null ? null : JSON.parse(request.body) as Record<string, unknown>,
    };
  }

  async removeFirst(): Promise<void> {
    if (this.expoGoQueue) return this.expoGoQueue.removeFirst();
    const request = await this.first();
    if (!request) return;
    const database = await this.database();
    await database.runAsync('DELETE FROM offline_requests WHERE id = ?', request.id);
  }

  async length(): Promise<number> {
    if (this.expoGoQueue) return this.expoGoQueue.length();
    const courierId = this.requireCourier();
    const database = await this.database();
    const result = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM offline_requests WHERE courier_id = ?',
      courierId,
    );
    return result?.count ?? 0;
  }

  private requireCourier(): string {
    if (!this.courierId) throw new Error('Courier is not signed in.');
    return this.courierId;
  }

  private async database(): Promise<SQLite.SQLiteDatabase> {
    this.databasePromise ??= this.openDatabase();
    return this.databasePromise;
  }

  private async openDatabase(): Promise<SQLite.SQLiteDatabase> {
    let key = await SecureStore.getItemAsync(KEY_STORAGE_KEY);
    if (!key) {
      key = Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join('');
      await SecureStore.setItemAsync(KEY_STORAGE_KEY, key);
    }

    const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await database.execAsync(`PRAGMA key = "x'${key}'";`);
    await database.execAsync(
      'CREATE TABLE IF NOT EXISTS offline_requests (' +
        'id INTEGER PRIMARY KEY AUTOINCREMENT, ' +
        'courier_id TEXT NOT NULL, ' +
        'method TEXT NOT NULL, ' +
        'path TEXT NOT NULL, ' +
        'body TEXT)',
    );
    return database;
  }
}
