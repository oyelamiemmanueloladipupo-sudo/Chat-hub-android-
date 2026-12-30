import React, { useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Camera, CheckCircle2, HelpCircle, Laptop, X } from 'lucide-react';
import { db } from '../firebase';
import { approveDeviceLink } from '../lib/firestoreService';

interface LinkDeviceModalProps {
  uid: string;
  displayName: string;
  phone: string;
  initialSessionId?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const LinkDeviceModal: React.FC<LinkDeviceModalProps> = ({
  uid,
  displayName,
  phone,
  initialSessionId = '',
  onClose,
  onSuccess,
}) => {
  const [sessionId, setSessionId] = useState(initialSessionId);
  const [pairingCode, setPairingCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'linked'>('idle');
  const [showGuide, setShowGuide] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startScanner = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera preview unavailable. Paste the session ID or enter the code from your laptop.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 60);
    } catch {
      setError('Camera permission denied. Enter the session ID from your laptop screen instead.');
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedId = sessionId.trim();
    if (!cleanedId) {
      setError('Enter or scan the laptop session ID shown on the QR screen.');
      return;
    }
    setStatus('loading');
    try {
      const snap = await getDoc(doc(db, 'deviceLinks', cleanedId));
      if (!snap.exists()) {
        setStatus('idle');
        setError('That laptop pairing session was not found or has expired.');
        return;
      }
      const data = snap.data() as { pairingCode?: string; status?: string };
      if (
        pairingCode.trim() &&
        data.pairingCode &&
        data.pairingCode.toUpperCase() !== pairingCode.trim().toUpperCase()
      ) {
        setStatus('idle');
        setError('The 6-character pairing code does not match that session.');
        return;
      }
      await approveDeviceLink({
        sessionId: cleanedId,
        linkedUid: uid,
        linkedName: displayName,
        linkedPhone: phone,
      });
      stopCamera();
      setStatus('linked');
      onSuccess('Laptop linked successfully! Chats are now synced.');
    } catch {
      setStatus('idle');
      setError('Could not complete pairing. Please check the session ID and try again.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Laptop className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Link Laptop Device
              </h3>
              <p className="text-xs text-slate-500">Scan QR or enter pairing details</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close"
            className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {status === 'linked' ? (
          <div className="py-10 text-center">
            <CheckCircle2 className="h-12 w-12 text-blue-600 mx-auto mb-3" />
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Device Linked
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Your laptop Chathub session is now connected to your account.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleConfirm(e)} className="mt-5 space-y-4">
            {cameraActive ? (
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
                <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="h-32 w-32 rounded-2xl border-2 border-white/80" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-2 right-2 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Stop camera
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void startScanner()}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-dashed border-blue-300 dark:border-blue-700 bg-blue-50/70 dark:bg-blue-950/30 py-4 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 transition-colors"
              >
                <Camera className="h-4 w-4" />
                Open Phone Camera QR Scanner
              </button>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Laptop Session ID
              </label>
              <input
                type="text"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                placeholder="e.g. link_m5xyz_ab12cd"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                6-Character Pairing Code (optional)
              </label>
              <input
                type="text"
                maxLength={8}
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value.toUpperCase())}
                placeholder="e.g. AB4K9P"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {error && <p className="text-xs font-medium text-red-600">{error}</p>}

            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 min-h-[46px]"
            >
              {status === 'loading' ? 'Linking...' : 'Approve Laptop Link'}
            </button>

            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline pt-1"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {showGuide ? 'Hide laptop guide' : 'Need help? How to connect a laptop'}
            </button>

            {showGuide && (
              <ol className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>1. On your laptop browser, open Chathub and click <strong>Link laptop with QR</strong>.</li>
                <li>2. Copy the <strong>Session ID</strong> and <strong>6-character Pairing Code</strong> shown under the QR code.</li>
                <li>3. Paste them into the fields above and tap <strong>Approve Laptop Link</strong>.</li>
                <li>4. Your laptop signs in automatically with all chats synced.</li>
              </ol>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
