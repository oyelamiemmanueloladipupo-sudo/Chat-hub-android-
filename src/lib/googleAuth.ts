import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import {
  GoogleAuthProvider,
  UserCredential,
  signInWithCredential,
  signInWithPopup,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase';

let nativeInitPromise: Promise<void> | null = null;

function isNativeMobileApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function ensureNativeGoogleReady(): Promise<void> {
  if (!nativeInitPromise) {
    const webClientId = firebaseConfig.oAuthClientId;
    if (!webClientId) {
      throw new Error('Missing Google Web OAuth Client ID in firebase-applet-config.json.');
    }
    nativeInitPromise = SocialLogin.initialize({
      google: {
        webClientId,
        mode: 'online',
      },
    }).catch((err) => {
      nativeInitPromise = null;
      throw err;
    });
  }
  await nativeInitPromise;
}

export function isUserCanceledGoogleSignIn(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('popup-closed-by-user') ||
    msg.includes('cancelled') ||
    msg.includes('canceled') ||
    msg.includes('user canceled') ||
    msg.includes('no credential available') === false && msg.includes('abort')
  );
}

export function formatGoogleSignInError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();

  if (
    raw.includes('28444') ||
    lower.includes('developer console') ||
    lower.includes('developer_error') ||
    lower.includes('10:')
  ) {
    return 'Android Google Sign-In needs your APK SHA-1 fingerprint added in Firebase Console (package: com.emmanueltech.chathub). Copy the SHA-1 from your GitHub Actions build summary, add it to Firebase, and try again.';
  }

  if (lower.includes('missing initial state') || lower.includes('sessionstorage')) {
    return 'This browser session could not complete the redirect sign-in. Please update to the latest Chathub APK with native Google Sign-In.';
  }

  if (lower.includes('network')) {
    return 'No internet connection detected. Check your network and try signing in again.';
  }

  if (lower.includes('no credential')) {
    return 'No Google account was found on this phone. Please add a Gmail account in Android Settings and try again.';
  }

  if (isNativeMobileApp()) {
    return raw
      ? `Could not complete Google sign-in: ${raw}`
      : 'Could not complete Google sign-in on this device. Please try again.';
  }

  return 'Could not complete Google sign-in. Please allow popups and try again.';
}

/**
 * Signs in with Google using native Android/iOS Credential Manager inside the
 * Capacitor APK (avoiding Chrome redirect & "missing initial state" errors),
 * and standard Firebase popup sign-in on web browsers.
 */
export async function signInWithGoogleUnified(): Promise<UserCredential> {
  if (!isNativeMobileApp()) {
    return signInWithPopup(auth, googleProvider);
  }

  await ensureNativeGoogleReady();

  const res = await SocialLogin.login({
    provider: 'google',
    options: {
      scopes: ['email', 'profile'],
      style: 'standard',
      filterByAuthorizedAccounts: false,
    },
  });

  if (res.result.responseType !== 'online' || !res.result.idToken) {
    throw new Error('Google did not return a valid ID token. Please try again.');
  }

  const credential = GoogleAuthProvider.credential(res.result.idToken);
  return signInWithCredential(auth, credential);
}

/**
 * Clears the native Google session on sign-out so the user can pick a different
 * Gmail account next time inside the APK.
 */
export async function signOutGoogleNative(): Promise<void> {
  if (!isNativeMobileApp()) return;
  try {
    await ensureNativeGoogleReady();
    await SocialLogin.logout({ provider: 'google' });
  } catch {
    // Ignore native logout errors when already signed out
  }
}
