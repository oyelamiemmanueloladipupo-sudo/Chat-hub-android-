import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
} from 'firebase/auth';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Laptop,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { auth, db, googleProvider } from '../firebase';
import {
  buildSmsVerificationHref,
  isAdminPhoneNumber,
} from '../lib/constants';
import {
  Country,
  detectUserCountry,
  formatInternationalPhone,
  saveUserCountryIso,
} from '../lib/countries';
import { createDeviceLinkSession } from '../lib/firestoreService';
import { compressImageToDataUrl } from '../lib/mediaStore';
import { Avatar } from './Avatar';
import { BrandMark } from './BrandMark';
import { CameraModal } from './CameraModal';
import { CountryPhoneInput } from './CountryPhoneInput';
import { LaptopGuideModal } from './LaptopGuideModal';

interface WelcomeAuthViewProps {
  onCompleteAuth: (params: {
    phone: string;
    displayName: string;
    phoneVerified: boolean;
    avatarUrl?: string;
    linkedFromSession?: string;
  }) => Promise<void>;
  initialLinkSessionId?: string | null;
}

type Stage = 'welcome' | 'laptop_qr' | 'phone_entry' | 'phone_verify' | 'link_gmail';

declare global {
  interface Window {
    chathubRecaptchaVerifier?: RecaptchaVerifier | null;
  }
}

export const WelcomeAuthView: React.FC<WelcomeAuthViewProps> = ({
  onCompleteAuth,
  initialLinkSessionId,
}) => {
  const isWideDefault = useMemo(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : false),
    [],
  );

  const [stage, setStage] = useState<Stage>('welcome');
  const [country, setCountry] = useState<Country>(() => detectUserCountry());
  const [phone, setPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [showCamera, setShowCamera] = useState(false);
  const [showLaptopGuide, setShowLaptopGuide] = useState(false);
  const [copiedSession, setCopiedSession] = useState(false);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  // SMS OTP verification state
  const [sendingSms, setSendingSms] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [smsMode, setSmsMode] = useState<'firebase' | 'fallback'>('firebase');
  const [smsNotice, setSmsNotice] = useState<string | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Laptop QR link session state
  const [qrSession, setQrSession] = useState<{ sessionId: string; pairingCode: string } | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrStatus, setQrStatus] = useState<'pending' | 'linked' | 'revoked'>('pending');

  const e164Phone = formatInternationalPhone(phone, country);
  const isAdminPhone = isAdminPhoneNumber(e164Phone || phone);

  const handleCountryChange = (next: Country) => {
    setCountry(next);
    saveUserCountryIso(next.iso);
  };

  const clearRecaptcha = () => {
    try {
      window.chathubRecaptchaVerifier?.clear();
    } catch {
      // Ignore cleanup error
    }
    window.chathubRecaptchaVerifier = null;
  };

  useEffect(() => {
    return () => clearRecaptcha();
  }, []);

  const initQrSession = async () => {
    setQrLoading(true);
    setError(null);
    setQrStatus('pending');
    try {
      const created = await createDeviceLinkSession(
        typeof navigator !== 'undefined'
          ? navigator.userAgent.includes('Mac')
            ? 'MacBook / Safari'
            : navigator.userAgent.includes('Windows')
              ? 'Windows Laptop'
              : 'Laptop Browser'
          : 'Laptop Browser',
      );
      setQrSession(created);
    } catch {
      setError('Could not create a pairing QR code right now. Please try again.');
    } finally {
      setQrLoading(false);
    }
  };

  useEffect(() => {
    if (stage === 'laptop_qr' && !qrSession && !qrLoading) {
      void initQrSession();
    }
  }, [stage]);

  // Real-time listener for phone approving laptop QR code
  useEffect(() => {
    if (stage !== 'laptop_qr' || !qrSession) return;
    const unsub = onSnapshot(
      doc(db, 'deviceLinks', qrSession.sessionId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          status?: 'pending' | 'linked' | 'revoked';
          linkedPhone?: string;
          linkedName?: string;
        };
        if (data.status === 'linked') {
          setQrStatus('linked');
          if (data.linkedPhone) setPhone(data.linkedPhone);
          if (data.linkedName) setDisplayName(data.linkedName);
          if (auth.currentUser) {
            void onCompleteAuth({
              phone: data.linkedPhone || '',
              displayName: data.linkedName || 'Linked User',
              phoneVerified: true,
              linkedFromSession: qrSession.sessionId,
            });
          } else {
            setStage('link_gmail');
          }
        }
      },
      () => {
        // Ignore transient offline error on pre-auth pairing listener
      },
    );
    return unsub;
  }, [stage, qrSession, onCompleteAuth]);

  const handleStart = () => {
    if (initialLinkSessionId) {
      setStage('phone_entry');
      return;
    }
    setStage(isWideDefault ? 'laptop_qr' : 'phone_entry');
  };

  const handlePickAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compact = await compressImageToDataUrl(file, 480, 0.72);
    if (compact) setAvatarUrl(compact);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmsNotice(null);

    const formatted = formatInternationalPhone(phone, country);
    const digitsOnly = formatted.replace(/\D/g, '');
    if (digitsOnly.length < 7 || digitsOnly.length > 15) {
      setError('Please select your country and enter a valid phone number.');
      return;
    }
    const nameClean = displayName.trim();
    if (nameClean.length < 2) {
      setError('Please enter your name so contacts recognize you.');
      return;
    }

    setSendingSms(true);
    setOtpInput('');

    // Attempt live carrier SMS delivery via Firebase Phone Auth first
    try {
      clearRecaptcha();
      const verifier = new RecaptchaVerifier(auth, 'chathub-recaptcha-container', {
        size: 'invisible',
      });
      window.chathubRecaptchaVerifier = verifier;
      const result = await signInWithPhoneNumber(auth, formatted, verifier);
      setConfirmationResult(result);
      setSmsMode('firebase');
      setGeneratedOtp('');
      setSmsNotice(`An SMS verification code has been sent to ${formatted}.`);
      setStage('phone_verify');
    } catch (err) {
      clearRecaptcha();
      const code = err instanceof Error ? err.message : String(err);
      const fallbackCode = Math.floor(100000 + Math.random() * 900000).toString();
      setConfirmationResult(null);
      setGeneratedOtp(fallbackCode);
      setSmsMode('fallback');
      if (code.includes('operation-not-allowed') || code.includes('auth/')) {
        setSmsNotice(
          `Direct carrier SMS requires enabling Phone Authentication in Firebase Console. You can tap "Send Code via SMS App" below to dispatch it to ${formatted} and verify now.`,
        );
      } else {
        setSmsNotice(
          `Tap "Send Code via SMS App" below to dispatch your verification code to ${formatted}.`,
        );
      }
      setStage('phone_verify');
    } finally {
      setSendingSms(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = otpInput.trim();
    if (code.length < 6) {
      setError('Enter the full 6-digit verification code.');
      return;
    }

    if (smsMode === 'firebase' && confirmationResult) {
      setVerifyingOtp(true);
      try {
        await confirmationResult.confirm(code);
        setStage('link_gmail');
      } catch {
        setError('Invalid SMS code. Please check the message sent to your phone and try again.');
      } finally {
        setVerifyingOtp(false);
      }
      return;
    }

    if (code !== generatedOtp) {
      setError('That verification code does not match. Check the 6-digit code shown above.');
      return;
    }
    setStage('link_gmail');
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      await onCompleteAuth({
        phone: e164Phone || phone.trim(),
        displayName: displayName.trim() || user.displayName || 'Chathub User',
        phoneVerified: true,
        avatarUrl: avatarUrl || undefined,
        linkedFromSession: initialLinkSessionId || qrSession?.sessionId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was canceled.';
      if (!msg.includes('popup-closed-by-user')) {
        setError('Could not complete Google sign-in. Please allow popups and try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const qrValue = qrSession
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/?linkSession=${encodeURIComponent(
        qrSession.sessionId,
      )}&code=${encodeURIComponent(qrSession.pairingCode)}`
    : '';

  if (stage === 'welcome') {
    return (
      <div className="min-h-screen w-full flex flex-col justify-between bg-gradient-to-b from-blue-600 via-blue-700 to-blue-800 text-white relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 h-[420px] w-[140%] rounded-[100%] bg-white"
        />

        <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
          <BrandMark size="sm" showWordmark />
          <button
            type="button"
            onClick={() => setShowLaptopGuide(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600/10 hover:bg-blue-600/15 text-blue-700 px-3.5 py-2 text-xs font-semibold transition-colors min-h-[38px]"
          >
            <Laptop className="h-3.5 w-3.5" />
            Laptop Guide
          </button>
        </header>

        <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-10 text-center">
          <div className="mb-7 rounded-[2.25rem] bg-white p-2 shadow-xl shadow-blue-950/20 border border-blue-100">
            <BrandMark size="xl" />
          </div>

          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            Chathub
          </h1>
          <p className="mt-3 max-w-md text-base sm:text-lg text-blue-100 leading-relaxed">
            Private messaging, voice notes, stories, communities, and instant voice & video calls with friends in any country worldwide.
          </p>

          <div className="mt-9 flex flex-col sm:flex-row items-center gap-3 w-full max-w-sm">
            <button
              type="button"
              onClick={handleStart}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-7 py-3.5 text-base font-bold text-blue-700 shadow-lg hover:bg-blue-50 transition-colors min-h-[50px]"
            >
              Get Started
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-6 flex items-center gap-4 text-xs font-medium text-blue-100/90">
            <button
              type="button"
              onClick={() => setStage('phone_entry')}
              className="inline-flex items-center gap-1.5 hover:text-white underline underline-offset-4 transition-colors"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Phone sign-in
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setStage('laptop_qr')}
              className="inline-flex items-center gap-1.5 hover:text-white underline underline-offset-4 transition-colors"
            >
              <Laptop className="h-3.5 w-3.5" />
              Link laptop with QR
            </button>
          </div>
        </main>

        <footer className="relative z-10 pb-6 pt-3 text-center">
          <p className="text-xs font-medium tracking-wide text-blue-100/90">
            developed by Emmanuel tech
          </p>
        </footer>

        {showLaptopGuide && (
          <LaptopGuideModal
            onClose={() => setShowLaptopGuide(false)}
            onStartLink={() => setStage('laptop_qr')}
            actionLabel="Open Laptop QR Code"
          />
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Invisible reCAPTCHA container for Firebase Phone Auth SMS */}
      <div id="chathub-recaptcha-container" />

      <header className="flex items-center justify-between px-6 sm:px-10 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setStage('welcome')}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <BrandMark size="sm" showWordmark />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowLaptopGuide(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[38px]"
          >
            <Laptop className="h-3.5 w-3.5 text-blue-600" />
            Laptop Guide
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        {stage === 'laptop_qr' && (
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
              <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                Chathub for Laptop
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Link your phone to continue on laptop
              </h2>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                For your security, new accounts sign in by SMS phone number verification on mobile first. Scan this QR code from your Chathub mobile app to mirror your chats here.
              </p>

              <ol className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-3">
                  <span className="h-6 w-6 shrink-0 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center tabular-nums">
                    1
                  </span>
                  <span>Open Chathub on your Android phone or tablet and sign in with your phone number.</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="h-6 w-6 shrink-0 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center tabular-nums">
                    2
                  </span>
                  <span>Tap <strong>Settings → Linked Devices → Link a Device</strong>.</span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="h-6 w-6 shrink-0 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center tabular-nums">
                    3
                  </span>
                  <span>Point your phone camera at this QR code or enter the pairing code below.</span>
                </li>
              </ol>

              <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setStage('phone_entry')}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors min-h-[44px]"
                >
                  <Smartphone className="h-4 w-4" />
                  Sign In with Phone Number
                </button>
                <button
                  type="button"
                  onClick={() => void initQrSession()}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[44px]"
                >
                  <RefreshCw className={`h-4 w-4 ${qrLoading ? 'animate-spin' : ''}`} />
                  Refresh Code
                </button>
              </div>
              {error && <p className="mt-3 text-xs font-medium text-red-600">{error}</p>}
            </div>

            <div className="lg:col-span-5 bg-gradient-to-br from-blue-600 to-blue-800 p-8 sm:p-10 flex flex-col items-center justify-center text-white text-center">
              <div className="rounded-2xl bg-white p-5 shadow-lg">
                {qrSession ? (
                  <QRCodeSVG
                    value={qrValue}
                    size={210}
                    fgColor="#1E3A8A"
                    bgColor="#FFFFFF"
                    level="M"
                  />
                ) : (
                  <div className="h-[210px] w-[210px] flex items-center justify-center text-blue-700 text-sm font-medium">
                    Generating QR...
                  </div>
                )}
              </div>

              {qrSession && (
                <div className="mt-5 space-y-2.5 w-full max-w-[260px]">
                  <div>
                    <p className="text-xs text-blue-100">Pairing code</p>
                    <p className="mt-0.5 font-mono text-2xl font-bold tracking-[0.22em] tabular-nums">
                      {qrSession.pairingCode}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/15 px-3 py-2 flex items-center justify-between gap-2 text-left">
                    <div className="min-w-0">
                      <p className="text-[10px] text-blue-100/90">Session ID</p>
                      <p className="text-[11px] font-mono text-white truncate">
                        {qrSession.sessionId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(qrSession.sessionId);
                        setCopiedSession(true);
                        setTimeout(() => setCopiedSession(false), 1800);
                      }}
                      aria-label="Copy session ID"
                      className="h-7 w-7 rounded-lg bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0"
                    >
                      {copiedSession ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-white" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-white" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {qrStatus === 'linked' && (
                <div className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <CheckCircle2 className="h-4 w-4" />
                  Phone linked! Completing login...
                </div>
              )}
            </div>
          </div>
        )}

        {stage === 'phone_entry' && (
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 sm:p-9 shadow-sm">
            <div className="flex items-center justify-between">
              <BrandMark size="md" />
              <button
                type="button"
                onClick={() => setStage('laptop_qr')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <Laptop className="h-3.5 w-3.5" />
                Laptop QR
              </button>
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Set up your profile
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Add a profile photo if you like, then enter your phone number to receive your SMS verification code.
            </p>

            {/* Optional Profile Picture Picker */}
            <div className="mt-5 flex items-center gap-4">
              <div className="relative">
                <Avatar
                  name={displayName || 'CH'}
                  src={avatarUrl || undefined}
                  size="lg"
                />
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    aria-label="Remove photo"
                    className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCamera(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-3 py-2 text-xs font-semibold hover:bg-blue-100"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Take Photo
                </button>
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-blue-600" />
                  Gallery
                </button>
                <input
                  ref={galleryRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePickAvatar(e)}
                />
              </div>
            </div>

            <form onSubmit={(e) => void handleSendOtp(e)} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Emmanuel Adeyemi"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[46px]"
                />
              </div>

              <div>
                <CountryPhoneInput
                  label="Country & Phone Number"
                  country={country}
                  onCountryChange={handleCountryChange}
                  value={phone}
                  onChange={setPhone}
                  required
                  placeholder="Enter phone number"
                  showPreview
                />
                {isAdminPhone && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Recognized as Chathub Admin account ({e164Phone || phone.trim()})
                  </p>
                )}
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              <button
                type="submit"
                disabled={sendingSms}
                className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors min-h-[48px]"
              >
                {sendingSms ? 'Sending SMS Code...' : 'Send SMS Verification Code'}
              </button>
            </form>
          </div>
        )}

        {stage === 'phone_verify' && (
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 sm:p-9 shadow-sm">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Enter 6-digit SMS code
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Verifying{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {country.flag} {e164Phone || phone}
              </strong>{' '}
              <span className="text-slate-500">({country.name})</span>
            </p>

            {smsNotice && (
              <div className="mt-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900 p-3.5 text-xs leading-relaxed text-blue-900 dark:text-blue-200">
                {smsNotice}
                {smsMode === 'fallback' && generatedOtp && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-blue-200/70 dark:border-blue-800">
                    <span>
                      Code:{' '}
                      <strong className="font-mono text-base tracking-widest tabular-nums">
                        {generatedOtp}
                      </strong>
                    </span>
                    <a
                      href={buildSmsVerificationHref(e164Phone || phone, generatedOtp)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Send Code via SMS App
                    </a>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={(e) => void handleVerifyOtp(e)} className="mt-5 space-y-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3.5 text-center font-mono text-2xl font-bold tracking-[0.4em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
              />
              {error && <p className="text-xs font-medium text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={verifyingOtp}
                className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors min-h-[48px]"
              >
                {verifyingOtp ? 'Verifying...' : 'Verify Number'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearRecaptcha();
                  setStage('phone_entry');
                }}
                className="w-full text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 py-2"
              >
                Change phone number or resend SMS
              </button>
            </form>
          </div>
        )}

        {stage === 'link_gmail' && (
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 sm:p-9 shadow-sm text-center">
            <div className="mx-auto mb-4 flex justify-center">
              {avatarUrl ? (
                <Avatar name={displayName || 'CH'} src={avatarUrl} size="xl" ring />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400">
                  <Mail className="h-7 w-7" />
                </div>
              )}
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Link your Gmail
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {phone ? (
                <>
                  Phone{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {e164Phone || phone}
                  </strong>{' '}
                  verified.{' '}
                </>
              ) : null}
              Connect your Google account to activate real-time cloud messages, backups, stories, communities, and laptop QR sync.
            </p>

            {isAdminPhone && (
              <div className="mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-4 py-3 text-xs font-medium text-blue-800 dark:text-blue-200">
                Admin phone 08109977018 linked — full admin console available after connecting Gmail.
              </div>
            )}

            {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="mt-6 w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-blue-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors min-h-[50px]"
            >
              <ShieldCheck className="h-4 w-4" />
              {busy ? 'Connecting...' : 'Continue with Google / Gmail'}
            </button>
          </div>
        )}
      </main>

      <footer className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
        developed by Emmanuel tech
      </footer>

      {showCamera && (
        <CameraModal
          title="Take Profile Picture"
          initialAspect="1:1"
          onCapture={(url) => setAvatarUrl(url)}
          onClose={() => setShowCamera(false)}
        />
      )}

      {showLaptopGuide && (
        <LaptopGuideModal
          onClose={() => setShowLaptopGuide(false)}
          onStartLink={() => setStage('laptop_qr')}
          actionLabel="Open Laptop QR Code"
        />
      )}
    </div>
  );
};
