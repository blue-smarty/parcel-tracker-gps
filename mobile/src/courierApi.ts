import { encode as encodeBase64 } from 'js-base64';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

import { OfflineQueue, type QueuedRequest } from './offlineQueue';

const STORAGE_PREFIX = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  ? 'parcel-tracker-expo-go-'
  : '';
const COURIER_ID_KEY = `${STORAGE_PREFIX}courier-id`;
const COURIER_PASSWORD_KEY = `${STORAGE_PREFIX}courier-password`;

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export class CourierApi {
  readonly baseUrl: string;
  readonly queue: OfflineQueue;
  private courierId: string | null = null;
  private password: string | null = null;
  private csrfToken: string | null = null;
  private flushPromise: Promise<void> | null = null;

  constructor(baseUrl: string, queue: OfflineQueue) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.queue = queue;
  }

  get signedInCourierId(): string | null {
    return this.courierId;
  }

  async restoreCredentials(): Promise<void> {
    this.courierId = await SecureStore.getItemAsync(COURIER_ID_KEY);
    this.password = await SecureStore.getItemAsync(COURIER_PASSWORD_KEY);
    if (this.courierId && this.password) this.queue.useCourier(this.courierId);
    else {
      this.courierId = null;
      this.password = null;
    }
  }

  async signIn(courierId: string, password: string): Promise<void> {
    this.courierId = courierId.trim();
    this.password = password;
    try {
      const result = await this.send<{ courierId: string }>(
        'GET',
        `/api/couriers/${this.segment(this.courierId)}/me`,
      );
      if (result.courierId !== this.courierId) {
        throw new Error('The server returned a different courier identity.');
      }
    } catch (error) {
      this.courierId = null;
      this.password = null;
      this.csrfToken = null;
      throw error;
    }
    try {
      await SecureStore.setItemAsync(COURIER_ID_KEY, this.courierId);
      await SecureStore.setItemAsync(COURIER_PASSWORD_KEY, this.password);
      this.queue.useCourier(this.courierId);
    } catch (error) {
      this.courierId = null;
      this.password = null;
      this.csrfToken = null;
      await SecureStore.deleteItemAsync(COURIER_ID_KEY);
      await SecureStore.deleteItemAsync(COURIER_PASSWORD_KEY);
      throw error;
    }
  }

  async signOut(): Promise<void> {
    await SecureStore.deleteItemAsync(COURIER_ID_KEY);
    await SecureStore.deleteItemAsync(COURIER_PASSWORD_KEY);
    this.courierId = null;
    this.password = null;
    this.csrfToken = null;
  }

  deliveries(): Promise<Record<string, unknown>[]> {
    return this.send('GET', `/api/couriers/${this.segment(this.requireId())}/deliveries`);
  }

  accept(parcelId: string, accepted: boolean): Promise<unknown> {
    return this.mutate(
      'PUT',
      `/api/couriers/${this.segment(this.requireId())}/deliveries/${this.segment(parcelId)}/decision`,
      { accepted },
    );
  }

  setStatus(parcelId: string, status: string): Promise<unknown> {
    return this.mutate(
      'PUT',
      `/api/couriers/${this.segment(this.requireId())}/deliveries/${this.segment(parcelId)}/status`,
      { status },
    );
  }

  updateLocation(parcelId: string, latitude: number, longitude: number): Promise<unknown> {
    return this.mutate(
      'POST',
      `/api/couriers/${this.segment(this.requireId())}/deliveries/${this.segment(parcelId)}/location`,
      { latitude, longitude, timestamp: new Date().toISOString() },
    );
  }

  complete(parcelId: string, proof: Record<string, unknown>): Promise<unknown> {
    return this.mutate(
      'POST',
      `/api/couriers/${this.segment(this.requireId())}/deliveries/${this.segment(parcelId)}/proof`,
      proof,
    );
  }

  flushQueue(): Promise<void> {
    if (!this.flushPromise) {
      this.flushPromise = this.flushQueuedRequests().finally(() => {
        this.flushPromise = null;
      });
    }
    return this.flushPromise;
  }

  private async flushQueuedRequests(): Promise<void> {
    while (true) {
      const request = await this.queue.first();
      if (!request) return;
      await this.sendQueued(request);
      await this.queue.removeFirst();
    }
  }

  private async mutate(
    method: string,
    path: string,
    body: Record<string, unknown>,
  ): Promise<unknown> {
    try {
      return await this.send(method, path, body);
    } catch (error) {
      if (!(error instanceof NetworkError)) throw error;
      await this.queue.enqueue({ method, path, body });
      throw error;
    }
  }

  private async sendQueued(request: QueuedRequest): Promise<unknown> {
    return this.send(request.method, request.path, request.body ?? undefined);
  }

  private async send<T = unknown>(
    method: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const id = this.requireId();
    const credential = encodeBase64(`${id}:${this.password ?? ''}`);
    const headers: Record<string, string> = {
      Authorization: `Basic ${credential}`,
      'Content-Type': 'application/json',
    };
    if (method.toUpperCase() !== 'GET') {
      this.csrfToken ??= await this.fetchCsrfToken(credential);
      headers['X-XSRF-TOKEN'] = this.csrfToken;
      headers.Cookie = `XSRF-TOKEN=${this.csrfToken}`;
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new NetworkError(`Network request failed: ${String(error)}`);
    }
    if (!response.ok) {
      if (response.status === 403) this.csrfToken = null;
      const responseBody = await response.text();
      throw new Error(`Request failed (${response.status}): ${responseBody}`);
    }
    const responseBody = await response.text();
    return (responseBody ? JSON.parse(responseBody) : null) as T;
  }

  private async fetchCsrfToken(credential: string): Promise<string> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/csrf`, {
        headers: { Authorization: `Basic ${credential}` },
      });
    } catch (error) {
      throw new NetworkError(`Could not get a request token: ${String(error)}`);
    }
    if (!response.ok) {
      throw new Error(`Could not get a request token (${response.status}).`);
    }
    const result = await response.json() as { token?: string };
    if (!result.token) throw new Error('The server did not provide a request token.');
    return result.token;
  }

  private requireId(): string {
    if (!this.courierId || !this.password) throw new Error('Sign in to continue.');
    return this.courierId;
  }

  private segment(value: string): string {
    return encodeURIComponent(value);
  }
}
