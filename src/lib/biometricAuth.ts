
import { Capacitor } from '@capacitor/core';
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth';

function credentialKey(uid: string): string {
  return `chathub_bio_cred_${uid}`;
}

function autoLockStorageKey(uid: string): string {
  return `chathub_bio_autolock_${uid}`;
}

function lockTimeoutStorageKey(uid: string): string {
  return `chathub_lock_timeout_ms_${uid}`;
}

export function isEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export interface BiometricEnvironment {
  secureContext: boolean;
  inIframe: boolean;
  webAuthnAvailable: boolean;
  platformAuthenticator: boolean;
  cameraAvailable: boolean;
  reason?: string;
}

export async function getBiometricEnvironment(): Promise<BiometricEnvironment> {
  const native = Capacitor.isNativePlatform();

  if (!native) {
    return {
      secureContext: typeof window !== 'undefined' && window.isSecureContext,
      inIframe: typeof window !== 'undefined' ? isEmbeddedIframe() : false,
      webAuthnAvailable: false,
      platformAuthenticator: false,
      cameraAvailable: Boolean(
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices?.getUserMedia
      ),
      reason: 'Native fingerprint authentication is available in the installed ChatHub APK.',
    };
  }

  try {
    const result = await BiometricAuth.checkBiometry();

    return {
      secureContext: true,
      inIframe: false,
      webAuthnAvailable: true,
      platformAuthenticator: result.isAvailable,
      cameraAvailable: false,
      reason: result.isAvailable
        ? undefined
        : result.reason || 'No enrolled biometric authentication is available. Set up fingerprint authentication in your Android settings.',
    };
  } catch (error) {
    console.error('Biometric availability error:', error);

    return {
      secureContext: true,
      inIframe: false,
      webAuthnAvailable: true,
      platformAuthenticator: false,
      cameraAvailable: false,
      reason: 'Unable to check Android biometric availability.',
    };
  }
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;

  try {
    const result = await BiometricAuth.checkBiometry();
    return result.isAvailable;
  } catch {
    return false;
  }
}

export function isBiometricEnabled(uid: string): boolean {
  try {
    return localStorage.getItem(credentialKey(uid)) === 'enabled';
  } catch {
    return false;
  }
}

export function isBiometricAutoLockEnabled(uid: string): boolean {
  try {
    return localStorage.getItem(autoLockStorageKey(uid)) !== 'false';
  } catch {
    return true;
  }
}

export function setBiometricAutoLock(uid: string, enabled: boolean): void {
  try {
    localStorage.setItem(
      autoLockStorageKey(uid),
      enabled ? 'true' : 'false'
    );
  } catch (error) {
    console.error('Could not save biometric auto-lock setting:', error);
  }
}

export function getLockTimeoutMs(uid: string): number {
  try {
    const raw = Number(localStorage.getItem(lockTimeoutStorageKey(uid)));

    if (Number.isFinite(raw) && raw >= 0) {
      return raw;
    }
  } catch {
    // Use default timeout.
  }

  return 0;
}

export function setLockTimeoutMs(uid: string, ms: number): void {
  try {
    localStorage.setItem(
      lockTimeoutStorageKey(uid),
      String(Math.max(0, Math.floor(ms)))
    );
  } catch (error) {
    console.error('Could not save lock timeout:', error);
  }
}

export function disableBiometric(uid: string): void {
  try {
    localStorage.removeItem(credentialKey(uid));
  } catch (error) {
    console.error('Could not disable biometric authentication:', error);
  }
}

async function authenticateNativeBiometric(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error(
      'Native biometric authentication is only available in the installed ChatHub APK.'
    );
  }

  const availability = await BiometricAuth.checkBiometry();

  if (!availability.isAvailable) {
    throw new Error(
      availability.reason ||
      'No biometric authentication is available. Check your Android fingerprint settings.'
    );
  }

  await BiometricAuth.authenticate({
    reason: 'Verify your identity to access ChatHub.',
    cancelTitle: 'Cancel',
    allowDeviceCredential: false,
    androidTitle: 'ChatHub Security',
    androidSubtitle: 'Authenticate to continue',
    androidConfirmationRequired: false,
  });
}

export async function registerBiometricCredential(params: {
  uid: string;
  displayName: string;
  email?: string;
}): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    await authenticateNativeBiometric();

    localStorage.setItem(credentialKey(params.uid), 'enabled');

    return { ok: true };
  } catch (error) {
    console.error('Biometric registration failed:', error);

    const message =
      error instanceof Error
        ? error.message
        : 'Could not enable biometric authentication.';

    return {
      ok: false,
      code: 'biometric_error',
      error: message,
    };
  }
}

export async function verifyBiometricCredential(
  uid: string
): Promise<{ ok: boolean; error?: string; code?: string }> {
  if (!isBiometricEnabled(uid)) {
    return {
      ok: false,
      code: 'missing',
      error: 'Fingerprint authentication is not enabled. Enable it in ChatHub Settings.',
    };
  }

  try {
    await authenticateNativeBiometric();

    return { ok: true };
  } catch (error) {
    console.error('Biometric verification failed:', error);

    return {
      ok: false,
      code: 'verification_failed',
      error:
        error instanceof Error
          ? error.message
          : 'Authentication failed. Try again or use your PIN/password.',
    };
  }
}
