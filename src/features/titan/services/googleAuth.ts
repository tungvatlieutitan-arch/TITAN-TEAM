import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import defaultFirebaseConfig from '../firebase-applet-config.json';

const env = import.meta.env as Record<string, string | undefined>;
const hasEnvOverride = Boolean(
  env['VITE_FIREBASE_API_KEY']?.trim() ||
    env['VITE_FIREBASE_AUTH_DOMAIN']?.trim() ||
    env['VITE_FIREBASE_PROJECT_ID']?.trim() ||
    env['VITE_FIREBASE_APP_ID']?.trim()
);

const firebaseConfig = hasEnvOverride
  ? {
      apiKey: env['VITE_FIREBASE_API_KEY']?.trim() ?? '',
      authDomain: env['VITE_FIREBASE_AUTH_DOMAIN']?.trim() ?? '',
      projectId: env['VITE_FIREBASE_PROJECT_ID']?.trim() ?? '',
      storageBucket: env['VITE_FIREBASE_STORAGE_BUCKET']?.trim() ?? '',
      messagingSenderId: env['VITE_FIREBASE_MESSAGING_SENDER_ID']?.trim() ?? '',
      appId: env['VITE_FIREBASE_APP_ID']?.trim() ?? '',
      ...(env['VITE_FIREBASE_MEASUREMENT_ID']?.trim()
        ? { measurementId: env['VITE_FIREBASE_MEASUREMENT_ID'].trim() }
        : {}),
    }
  : defaultFirebaseConfig;

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

const ACCESS_TOKEN_STORAGE_KEY = 'alu_google_access_token_v1';
const ACCESS_TOKEN_EXPIRES_KEY = 'alu_google_access_token_exp_v1';
// Google OAuth popup access tokens typically live 60 minutes; use 55 min buffer
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;

const hasRequiredFirebaseConfig = Boolean(
  firebaseConfig.apiKey.trim() &&
    firebaseConfig.authDomain.trim() &&
    firebaseConfig.projectId.trim() &&
    firebaseConfig.appId.trim()
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (hasRequiredFirebaseConfig) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback to Firebase default persistence if storage is restricted
  });
}

function createGoogleProvider(loginHint?: string): GoogleAuthProvider {
  const nextProvider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    nextProvider.addScope(scope);
  }
  if (loginHint && loginHint.trim()) {
    nextProvider.setCustomParameters({ login_hint: loginHint.trim() });
  } else {
    nextProvider.setCustomParameters({ prompt: 'select_account' });
  }
  return nextProvider;
}

function purgeLegacyLocalStorageTokens(): void {
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(ACCESS_TOKEN_EXPIRES_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function readStoredAccessToken(): string | null {
  try {
    const token = window.sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) || null;
    if (!token) purgeLegacyLocalStorageTokens();
    return token;
  } catch {
    return null;
  }
}

function readStoredTokenExpiry(): number | null {
  try {
    const raw = window.sessionStorage.getItem(ACCESS_TOKEN_EXPIRES_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredAccessToken(token: string | null, expiresAt?: number | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
      if (expiresAt && Number.isFinite(expiresAt)) {
        window.sessionStorage.setItem(ACCESS_TOKEN_EXPIRES_KEY, String(Math.round(expiresAt)));
      } else {
        window.sessionStorage.removeItem(ACCESS_TOKEN_EXPIRES_KEY);
      }
    } else {
      window.sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(ACCESS_TOKEN_EXPIRES_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  purgeLegacyLocalStorageTokens();
}

let isSigningIn = false;
let cachedAccessToken: string | null = readStoredAccessToken();
let cachedExpiresAt: number | null = readStoredTokenExpiry();

export function getAccessTokenExpiresAt(): number | null {
  return cachedExpiresAt ?? readStoredTokenExpiry();
}

export function isAccessTokenExpired(): boolean {
  const token = cachedAccessToken ?? readStoredAccessToken();
  if (!token) return true;
  const expiresAt = getAccessTokenExpiresAt();
  if (!expiresAt) return false;
  return Date.now() >= expiresAt;
}

export function isAccessTokenExpiringSoon(thresholdMs = 5 * 60 * 1000): boolean {
  const token = cachedAccessToken ?? readStoredAccessToken();
  if (!token) return false;
  const expiresAt = getAccessTokenExpiresAt();
  if (!expiresAt) return false;
  return expiresAt - Date.now() <= thresholdMs;
}

export function isFirebaseConfigured(): boolean {
  return hasRequiredFirebaseConfig;
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) {
  if (!auth) {
    cachedAccessToken = null;
    cachedExpiresAt = null;
    saveStoredAccessToken(null);
    onAuthFailure?.(null);
    return () => {};
  }

  return onAuthStateChanged(auth, (user) => {
    if (user) {
      const token = cachedAccessToken ?? readStoredAccessToken();
      if (token && !isAccessTokenExpired()) {
        cachedAccessToken = token;
        onAuthSuccess?.(user, token);
      } else if (!isSigningIn) {
        if (token && isAccessTokenExpired()) {
          cachedAccessToken = null;
          cachedExpiresAt = null;
          saveStoredAccessToken(null);
        } else {
          cachedAccessToken = null;
        }
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      cachedExpiresAt = null;
      saveStoredAccessToken(null);
      onAuthFailure?.(null);
    }
  });
}

export async function googleSignIn(options?: { loginHint?: string }): Promise<{
  user: User;
  accessToken: string;
  expiresAt: number;
}> {
  if (!auth) {
    throw new Error(
      'Chưa cấu hình đầy đủ Firebase Web App. Vui lòng thiết lập các biến môi trường VITE_FIREBASE_* (apiKey, authDomain, projectId, appId) hoặc cập nhật src/features/titan/firebase-applet-config.json.'
    );
  }

  try {
    isSigningIn = true;
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const result = await signInWithPopup(auth, createGoogleProvider(options?.loginHint));
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không lấy được quyền truy cập Google Sheets từ tài khoản Google.');
    }
    const expiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;
    cachedAccessToken = credential.accessToken;
    cachedExpiresAt = expiresAt;
    saveStoredAccessToken(cachedAccessToken, expiresAt);
    return { user: result.user, accessToken: cachedAccessToken, expiresAt };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  if (isAccessTokenExpired()) return null;
  return cachedAccessToken ?? readStoredAccessToken();
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
  cachedExpiresAt = null;
  saveStoredAccessToken(null);
}

export async function logoutGoogle(): Promise<void> {
  if (auth) {
    await auth.signOut();
  }
  cachedAccessToken = null;
  cachedExpiresAt = null;
  saveStoredAccessToken(null);
}
