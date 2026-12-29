function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function randomChallenge(length = 32): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(length);
  const bytes = new Uint8Array(buf);
  crypto.getRandomValues(bytes);
  return bytes;
}

function credStorageKey(uid: string): string {
  return `chathub_bio_cred_${uid}`;
}

function credRpStorageKey(uid: string): string {
  return `chathub_bio_rp_${uid}`;
}

function autoLockStorageKey(uid: string): string {
  return `chathub_bio_autolock_${uid}`;
}

function lockTimeoutStorageKey(uid: string): string {
  return `chathub_lock_timeout_ms_${uid}`;
}

function isValidRpHostname(host: string): boolean {
  if (!host) return false;
  // IPv4 / IPv6 addresses are not valid WebAuthn RP IDs
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return false;
  return true;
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
  if (typeof window === 'undefined') {
    return {
      secureContext: false,
      inIframe: false,
      webAuthnAvailable: false,
      platformAuthenticator: false,
      cameraAvailable: false,
      reason: 'Biometrics are only available in the app window.',
    };
  }

  const secureContext = Boolean(window.isSecureContext);
  const inIframe = isEmbeddedIframe();
  const webAuthnAvailable = Boolean(
    window.PublicKeyCredential &&
      navigator.credentials &&
      typeof navigator.credentials.create === 'function',
  );
  const cameraAvailable = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function',
  );

  let platformAuthenticator = false;
  if (
    webAuthnAvailable &&
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
  ) {
    try {
      platformAuthenticator =
        await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      platformAuthenticator = false;
    }
  }

  let reason: string | undefined;
  if (!secureContext) {
    reason = 'Biometric sensors require HTTPS.';
  } else if (inIframe) {
    reason =
      'Embedded preview blocks hardware fingerprint prompts. Open Chathub in a full browser tab or installed APK for native Fingerprint — or use Face Unlock right here.';
  } else if (!webAuthnAvailable) {
    reason = 'This browser does not support hardware Fingerprint / Passkeys. Use Face Unlock or PIN.';
  } else if (!platformAuthenticator) {
    reason =
      'No built-in fingerprint or screen-lock biometric sensor was detected. You can use Face Unlock or Chat Lock PIN instead.';
  }

  return {
    secureContext,
    inIframe,
    webAuthnAvailable,
    platformAuthenticator,
    cameraAvailable,
    reason,
  };
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  const env = await getBiometricEnvironment();
  return env.secureContext && !env.inIframe && env.webAuthnAvailable && env.platformAuthenticator;
}

export function isBiometricEnabled(uid: string): boolean {
  try {
    return Boolean(localStorage.getItem(credStorageKey(uid)));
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
    localStorage.setItem(autoLockStorageKey(uid), enabled ? 'true' : 'false');
  } catch {
    // Ignore storage error
  }
}

export function getLockTimeoutMs(uid: string): number {
  try {
    const raw = Number(localStorage.getItem(lockTimeoutStorageKey(uid)));
    if (Number.isFinite(raw) && raw >= 0) return raw;
  } catch {
    // ignore
  }
  return 0; // Immediate on returning from background (>1.5s)
}

export function setLockTimeoutMs(uid: string, ms: number): void {
  try {
    localStorage.setItem(lockTimeoutStorageKey(uid), String(Math.max(0, Math.floor(ms))));
  } catch {
    // ignore
  }
}

export function disableBiometric(uid: string): void {
  try {
    localStorage.removeItem(credStorageKey(uid));
    localStorage.removeItem(credRpStorageKey(uid));
  } catch {
    // Ignore storage error
  }
}

export async function registerBiometricCredential(params: {
  uid: string;
  displayName: string;
  email?: string;
}): Promise<{ ok: boolean; error?: string; code?: string }> {
  const env = await getBiometricEnvironment();
  if (!env.secureContext) {
    return {
      ok: false,
      code: 'insecure',
      error: 'Fingerprint requires HTTPS. Open the published HTTPS app link or installed APK.',
    };
  }
  if (!env.webAuthnAvailable) {
    return {
      ok: false,
      code: 'unsupported',
      error: 'This browser does not support Fingerprint / Passkeys. Use Face Unlock or PIN instead.',
    };
  }
  if (env.inIframe) {
    return {
      ok: false,
      code: 'iframe',
      error:
        'Fingerprint is blocked inside the preview frame. Open Chathub in a new browser tab or install the Android APK — or enable Face Unlock below.',
    };
  }

  const host = window.location.hostname;
  const rpId = isValidRpHostname(host) ? host : undefined;
  const userIdBuf = new TextEncoder().encode(params.uid.slice(0, 64));

  const tryCreate = async (userVerification: UserVerificationRequirement, attachment?: AuthenticatorAttachment) => {
    const selection: AuthenticatorSelectionCriteria = {
      userVerification,
      residentKey: 'preferred',
      ...(attachment ? { authenticatorAttachment: attachment } : {}),
    };
    return (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(32),
        rp: {
          name: 'Chathub',
          ...(rpId ? { id: rpId } : {}),
        },
        user: {
          id: userIdBuf,
          name: params.email || params.displayName || 'Chathub User',
          displayName: params.displayName || 'Chathub User',
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' },
        ],
        authenticatorSelection: selection,
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
  };

  try {
    let credential: PublicKeyCredential | null = null;
    try {
      credential = await tryCreate('required', 'platform');
    } catch (firstErr) {
      const firstName = firstErr instanceof Error ? firstErr.name : '';
      // If user explicitly canceled, don't immediately re-prompt
      if (firstName === 'NotAllowedError') throw firstErr;
      // Fallback for Android devices / laptops with screen-lock passkeys
      credential = await tryCreate('preferred', 'platform');
    }

    if (!credential) {
      return { ok: false, code: 'canceled', error: 'Fingerprint enrollment was canceled.' };
    }

    localStorage.setItem(credStorageKey(params.uid), bufferToBase64Url(credential.rawId));
    if (rpId) localStorage.setItem(credRpStorageKey(params.uid), rpId);
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'SecurityError' || msg.toLowerCase().includes('feature policy') || msg.toLowerCase().includes('permissions policy')) {
      return {
        ok: false,
        code: 'iframe',
        error:
          'This preview frame blocks Fingerprint hardware access. Open Chathub directly in its own browser tab or APK — or use Face Unlock right now.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        code: 'canceled',
        error: 'Fingerprint prompt was canceled or timed out. Tap again and place your finger on the sensor.',
      };
    }
    if (name === 'NotSupportedError') {
      return {
        ok: false,
        code: 'unsupported',
        error: 'No compatible Fingerprint sensor found. Enable Face Unlock or set a Chat Lock PIN instead.',
      };
    }
    return {
      ok: false,
      code: 'unknown',
      error: 'Could not enable Fingerprint on this device. Make sure screen lock / fingerprint is set up in your phone settings, or use Face Unlock.',
    };
  }
}

export async function verifyBiometricCredential(
  uid: string,
): Promise<{ ok: boolean; error?: string; code?: string }> {
  const storedId = (() => {
    try {
      return localStorage.getItem(credStorageKey(uid));
    } catch {
      return null;
    }
  })();

  if (!storedId) {
    return {
      ok: false,
      code: 'missing',
      error: 'No fingerprint is registered on this device yet. Enable it in Settings or use Face Unlock / PIN.',
    };
  }

  if (isEmbeddedIframe()) {
    return {
      ok: false,
      code: 'iframe',
      error: 'Fingerprint cannot run inside the embedded preview frame. Use Face Unlock or PIN, or open Chathub in a full tab/APK.',
    };
  }

  const savedRpId = (() => {
    try {
      return localStorage.getItem(credRpStorageKey(uid)) || undefined;
    } catch {
      return undefined;
    }
  })();
  const host = window.location.hostname;
  const rpId = savedRpId && host === savedRpId ? savedRpId : isValidRpHostname(host) ? host : undefined;

  const tryGet = async (userVerification: UserVerificationRequirement, includeTransports: boolean) => {
    return await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(32),
        ...(rpId ? { rpId } : {}),
        allowCredentials: [
          {
            id: base64UrlToBuffer(storedId),
            type: 'public-key',
            ...(includeTransports ? { transports: ['internal', 'hybrid'] as AuthenticatorTransport[] } : {}),
          },
        ],
        userVerification,
        timeout: 60000,
      },
    });
  };

  try {
    let assertion: Credential | null = null;
    try {
      assertion = await tryGet('required', false);
    } catch (firstErr) {
      const firstName = firstErr instanceof Error ? firstErr.name : '';
      if (firstName === 'NotAllowedError') throw firstErr;
      assertion = await tryGet('preferred', false);
    }
    if (!assertion) {
      return { ok: false, code: 'canceled', error: 'Fingerprint verification was canceled.' };
    }
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'SecurityError') {
      return {
        ok: false,
        code: 'iframe',
        error: 'Browser security blocked Fingerprint in this frame. Open Chathub directly or use Face Unlock / PIN.',
      };
    }
    if (name === 'InvalidStateError' || name === 'NotFoundError') {
      return {
        ok: false,
        code: 'mismatch_domain',
        error: 'This fingerprint key belongs to a different browser/domain. Disable and re-enable Fingerprint in Settings.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        code: 'canceled',
        error: 'Fingerprint scan was canceled or did not match. Tap Unlock with Fingerprint to try again.',
      };
    }
    return {
      ok: false,
      code: 'unknown',
      error: 'Unable to verify fingerprint right now. Use Face Unlock or your Chat Lock PIN.',
    };
  }
}
