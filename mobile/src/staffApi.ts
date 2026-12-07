import { encode as encodeBase64 } from 'js-base64';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const STORAGE_PREFIX = Constants.executionEnvironment === ExecutionEnvironment.StoreClient
  ? 'parcel-tracker-expo-go-'
  : '';
const USERNAME_KEY = `${STORAGE_PREFIX}staff-username`;
const PASSWORD_KEY = `${STORAGE_PREFIX}staff-password`;

export type StaffRole = 'ADMIN' | 'DISPATCHER';

export type StaffIdentity = {
  username: string;
  name: string;
  role: StaffRole;
};

export type StaffCourier = {
  courierId: string;
  vehicleType?: string | null;
};

export class StaffApi {
  readonly baseUrl: string;
  private username: string | null = null;
  private password: string | null = null;
  private csrfToken: string | null = null;
  private csrfRequest: Promise<string> | null = null;
  private sessionGeneration = 0;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async restoreCredentials(): Promise<StaffIdentity | null> {
    this.username = await SecureStore.getItemAsync(USERNAME_KEY);
    this.password = await SecureStore.getItemAsync(PASSWORD_KEY);
    if (!this.username || !this.password) {
      this.username = null;
      this.password = null;
      return null;
    }

    try {
      return await this.identity();
    } catch (error) {
      if (error instanceof StaffAuthorizationError) await this.signOut();
      throw error;
    }
  }

  async signIn(username: string, password: string, expectedRole: StaffRole): Promise<StaffIdentity> {
    await this.signOut();
    this.username = username.trim();
    this.password = password;

    try {
      const identity = await this.identity();
      if (identity.role !== expectedRole) {
        const label = expectedRole === 'ADMIN' ? 'administrator' : 'dispatcher';
        throw new StaffAuthorizationError(`This sign-in area is for ${label} accounts.`);
      }
      await SecureStore.setItemAsync(USERNAME_KEY, this.username);
      await SecureStore.setItemAsync(PASSWORD_KEY, this.password);
      return identity;
    } catch (error) {
      this.username = null;
      this.password = null;
      this.clearCsrf();
      await SecureStore.deleteItemAsync(USERNAME_KEY);
      await SecureStore.deleteItemAsync(PASSWORD_KEY);
      throw error;
    }
  }

  async signOut(): Promise<void> {
    this.username = null;
    this.password = null;
    this.clearCsrf();
    await SecureStore.deleteItemAsync(USERNAME_KEY);
    await SecureStore.deleteItemAsync(PASSWORD_KEY);
  }

  identity(): Promise<StaffIdentity> {
    return this.send<{ username: string; name: string; role: string }>('GET', '/api/auth/me').then((result) => {
      if (result.role !== 'ADMIN' && result.role !== 'DISPATCHER') {
        throw new StaffAuthorizationError('This app is for administrator and dispatcher accounts.');
      }
      return {
        username: result.username,
        name: result.name,
        role: result.role,
      };
    });
  }

  parcels(): Promise<Record<string, unknown>[]> {
    return this.send('GET', '/api/parcels');
  }

  couriers(): Promise<StaffCourier[]> {
    return this.send('GET', '/api/dispatch/couriers');
  }

  assignCourier(parcelId: string, courierId: string): Promise<unknown> {
    return this.send('PUT', `/api/parcels/${encodeURIComponent(parcelId)}/courier`, { courierId });
  }

  private async send<T = Record<string, unknown>>(
    method: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const username = this.requireUsername();
    const credential = encodeBase64(`${username}:${this.password ?? ''}`);
    const headers: Record<string, string> = {
      Authorization: `Basic ${credential}`,
      'Content-Type': 'application/json',
    };
    const needsCsrf = method.toUpperCase() !== 'GET';
    if (needsCsrf) headers['X-XSRF-TOKEN'] = await this.getCsrfToken(credential);

    const sendRequest = async (): Promise<Response> => {
      try {
        return await fetch(`${this.baseUrl}${path}`, {
          method,
          headers,
          credentials: 'include',
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch (error) {
        throw new Error(`Network request failed: ${String(error)}`);
      }
    };

    let response = await sendRequest();
    let responseBody = await response.text();
    if (needsCsrf && response.status === 403 && this.isCsrfError(responseBody)) {
      if (this.csrfToken === headers['X-XSRF-TOKEN']) this.csrfToken = null;
      headers['X-XSRF-TOKEN'] = await this.getCsrfToken(credential);
      response = await sendRequest();
      responseBody = await response.text();
    }
    if (!response.ok) {
      if (response.status === 401) throw new StaffAuthorizationError('Incorrect username or password.');
      if (response.status === 403 && this.isCsrfError(responseBody)
          && this.csrfToken === headers['X-XSRF-TOKEN']) this.csrfToken = null;
      let detail = responseBody;
      try {
        const parsed = JSON.parse(responseBody) as { error?: string; message?: string };
        detail = parsed.error || parsed.message || responseBody;
      } catch {
        // Keep the response body when it is not JSON.
      }
      throw new Error(`Request failed (${response.status}): ${detail}`);
    }
    return (responseBody ? JSON.parse(responseBody) : null) as T;
  }

  private isCsrfError(body: string): boolean {
    try {
      return (JSON.parse(body) as { code?: string } | null)?.code === 'CSRF_INVALID';
    } catch {
      return false;
    }
  }

  private clearCsrf(): void {
    this.sessionGeneration++;
    this.csrfToken = null;
    this.csrfRequest = null;
  }

  private getCsrfToken(credential: string): Promise<string> {
    if (this.csrfToken) return Promise.resolve(this.csrfToken);
    if (!this.csrfRequest) {
      const generation = this.sessionGeneration;
      const request = this.fetchCsrfToken(credential).then((token) => {
        if (generation !== this.sessionGeneration) throw new Error('Staff session changed.');
        this.csrfToken = token;
        return token;
      }).finally(() => {
        if (this.csrfRequest === request) this.csrfRequest = null;
      });
      this.csrfRequest = request;
    }
    return this.csrfRequest;
  }

  private async fetchCsrfToken(credential: string): Promise<string> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/csrf`, {
        headers: { Authorization: `Basic ${credential}` },
        credentials: 'include',
        cache: 'no-store',
      });
    } catch (error) {
      throw new Error(`Could not get a request token: ${String(error)}`);
    }
    if (!response.ok) throw new Error(`Could not get a request token (${response.status}).`);
    const result = await response.json() as { token?: string };
    if (!result.token) throw new Error('The server did not provide a request token.');
    return result.token;
  }

  private requireUsername(): string {
    if (!this.username || !this.password) throw new Error('Sign in to continue.');
    return this.username;
  }
}

class StaffAuthorizationError extends Error {}
