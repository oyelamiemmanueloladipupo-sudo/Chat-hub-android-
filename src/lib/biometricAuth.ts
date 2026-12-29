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

function autoLockStorageKey(uid: string): string {
  return `chathub_bio_autolock_${uid}`;
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
  ) {
    return false;
  }
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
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

export function disableBiometric(uid: string): void {
  try {
    localStorage.removeItem(credStorageKey(uid));
  } catch {
    // Ignore storage error
  }
}

export async function registerBiometricCredential(params: {
  uid: string;
  displayName: string;
  email?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const supported = await isPlatformBiometricSupported();
  if (!supported) {
    return {
      ok: false,
      error:
        'Fingerprint or platform biometrics are not available on this device or browser.',
    };
  }

  try {
    const userIdBuf = new TextEncoder().encode(params.uid.slice(0, 64));
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(32),
        rp: {
          name: 'Chathub',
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
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, error: 'Fingerprint enrollment was canceled.' };
    }

    localStorage.setItem(credStorageKey(params.uid), bufferToBase64Url(credential.rawId));
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        error: 'Biometric prompt was canceled or blocked by this browser context.',
      };
    }
    return {
      ok: false,
      error: 'Could not enable fingerprint authentication on this device.',
    };
  }
}

export async function verifyBiometricCredential(
  uid: string,
): Promise<{ ok: boolean; error?: string }> {
  const storedId = (() => {
    try {
      return localStorage.getItem(credStorageKey(uid));
    } catch {
      return null;
    }
  })();

  if (!storedId) {
    return { ok: false, error: 'No fingerprint credential is enrolled for this account.' };
  }

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(32),
        allowCredentials: [
          {
            id: base64UrlToBuffer(storedId),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) {
      return { ok: false, error: 'Fingerprint verification was canceled.' };
    }
    return { ok: true };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      return { ok: false, error: 'Fingerprint scan canceled or did not match. Try again.' };
    }
    return { ok: false, error: 'Unable to verify fingerprint right now.' };
  }
}
