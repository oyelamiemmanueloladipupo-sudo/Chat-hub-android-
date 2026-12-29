import React, { useState } from 'react';
import { Fingerprint, Lock, LogOut, ScanFace } from 'lucide-react';
import {
  isBiometricEnabled,
  isEmbeddedIframe,
  verifyBiometricCredential,
} from '../lib/biometricAuth';
import { isFaceUnlockEnabled } from '../lib/faceUnlock';
import { BrandMark } from './BrandMark';
import { FaceUnlockModal } from './FaceUnlockModal';

interface AppLockScreenProps {
  uid: string;
  displayName: string;
  savedPin?: string;
  onUnlock: () => void;
  onSignOut: () => void;
}

export const AppLockScreen: React.FC<AppLockScreenProps> = ({
  uid,
  displayName,
  savedPin = '',
  onUnlock,
  onSignOut,
}) => {
  const bioEnabled = isBiometricEnabled(uid);
  const faceEnabled = isFaceUnlockEnabled(uid);
  const hasPin = Boolean(savedPin.trim());
  const inIframe = isEmbeddedIframe();

  const [pinInput, setPinInput] = useState('');
  const [showPinForm, setShowPinForm] = useState(!bioEnabled && !faceEnabled && hasPin);
  const [showFaceModal, setShowFaceModal] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFingerprint = async () => {
    setError(null);
    setChecking(true);
    const res = await verifyBiometricCredential(uid);
    setChecking(false);
    if (res.ok) {
      onUnlock();
    } else {
      setError(res.error || 'Fingerprint verification failed.');
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pinInput.trim() === savedPin.trim()) {
      onUnlock();
    } else {
      setError('Incorrect PIN. Please try again.');
      setPinInput('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-gradient-to-b from-blue-600 via-blue-700 to-blue-900 text-white p-6">
      <div className="pt-4">
        <BrandMark size="sm" showWordmark className="brightness-110" />
      </div>

      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white p-7 sm:p-8 shadow-2xl text-center">
        <div className="mx-auto mb-4 h-16 w-16 rounded-2xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center">
          {showPinForm ? (
            <Lock className="h-8 w-8" />
          ) : faceEnabled && !bioEnabled ? (
            <ScanFace className="h-9 w-9" />
          ) : (
            <Fingerprint className="h-9 w-9" />
          )}
        </div>

        <h2 className="font-display text-2xl font-bold">Chathub Locked</h2>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Verify your identity to unlock {displayName}&apos;s chats.
        </p>

        {!showPinForm && (
          <div className="mt-6 space-y-2.5">
            {faceEnabled && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setShowFaceModal(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3.5 text-sm font-bold text-white hover:bg-blue-700 transition-colors min-h-[50px]"
              >
                <ScanFace className="h-5 w-5" />
                Unlock with Face
              </button>
            )}

            {bioEnabled && (
              <button
                type="button"
                disabled={checking}
                onClick={() => void handleFingerprint()}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold transition-colors disabled:opacity-60 min-h-[50px] ${
                  faceEnabled
                    ? 'border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                <Fingerprint className="h-5 w-5" />
                {checking ? 'Waiting for Fingerprint...' : 'Unlock with Fingerprint'}
              </button>
            )}

            {bioEnabled && inIframe && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed pt-1">
                Preview frames block hardware fingerprint prompts. Use Face Unlock, PIN, or open Chathub directly in a full browser tab / APK.
              </p>
            )}

            {!bioEnabled && !faceEnabled && !hasPin && (
              <button
                type="button"
                onClick={onUnlock}
                className="w-full rounded-xl bg-blue-600 py-3.5 text-sm font-bold text-white hover:bg-blue-700 min-h-[50px]"
              >
                Continue to Chathub
              </button>
            )}
          </div>
        )}

        {showPinForm && hasPin && (
          <form onSubmit={handlePinSubmit} className="mt-6 space-y-3">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter PIN"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 min-h-[48px]"
            >
              Unlock with PIN
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

        {(bioEnabled || faceEnabled) && hasPin && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowPinForm((v) => !v);
            }}
            className="mt-4 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            {showPinForm
              ? faceEnabled
                ? 'Use Face or Fingerprint instead'
                : 'Use Fingerprint instead'
              : 'Use Chat Lock PIN instead'}
          </button>
        )}
      </div>

      <div className="pb-4 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-100 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
        <p className="text-[11px] text-blue-100/75">developed by Emmanuel tech</p>
      </div>

      {showFaceModal && (
        <FaceUnlockModal
          uid={uid}
          mode="verify"
          onSuccess={() => {
            setShowFaceModal(false);
            onUnlock();
          }}
          onClose={() => setShowFaceModal(false)}
        />
      )}
    </div>
  );
};
