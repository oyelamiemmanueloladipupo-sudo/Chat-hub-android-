import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, ScanFace, ShieldCheck, X } from 'lucide-react';
import {
  cosineSimilarity,
  extractFaceDescriptor,
  FACE_MATCH_THRESHOLD,
  getFaceTemplate,
  saveFaceTemplate,
} from '../lib/faceUnlock';

interface FaceUnlockModalProps {
  uid: string;
  mode: 'enroll' | 'verify';
  onSuccess: () => void;
  onClose: () => void;
}

export const FaceUnlockModal: React.FC<FaceUnlockModalProps> = ({
  uid,
  mode,
  onSuccess,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<string>(
    mode === 'enroll'
      ? 'Position your face inside the oval to set up Face Unlock.'
      : 'Look straight at the camera to unlock Chathub.',
  );
  const [progress, setProgress] = useState(0); // 0..100
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [matched, setMatched] = useState(false);
  const [similarityPct, setSimilarityPct] = useState<number | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      setError(null);
      setCameraReady(false);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Front camera is unavailable in this browser. Use Fingerprint or Chat Lock PIN instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => setCameraReady(true);
        }
      } catch {
        setError(
          'Camera permission was denied or no front camera was detected. Allow camera access or use Fingerprint / PIN.',
        );
      }
    };
    void startCamera();
    return () => {
      active = false;
      stopStream();
    };
  }, []);

  const handleEnroll = async () => {
    const video = videoRef.current;
    if (!video || scanning) return;
    setError(null);
    setScanning(true);
    setProgress(0);
    const samples: number[][] = [];
    let attempts = 0;

    while (samples.length < 3 && attempts < 18) {
      attempts++;
      const res = extractFaceDescriptor(video);
      if (!res.ok || !res.vector) {
        setStatus(res.reason || 'Center your face inside the oval.');
        await new Promise((r) => setTimeout(r, 320));
        continue;
      }
      samples.push(res.vector);
      setProgress(Math.round((samples.length / 3) * 100));
      setStatus(`Capturing angle ${samples.length} of 3... Hold steady.`);
      await new Promise((r) => setTimeout(r, 420));
    }

    setScanning(false);
    if (samples.length < 3) {
      setError('Could not capture a clear face scan. Move to brighter light and try again.');
      setProgress(0);
      return;
    }

    const saved = saveFaceTemplate(uid, samples);
    if (!saved) {
      setError('Could not save Face Unlock template on this device.');
      return;
    }

    setMatched(true);
    setStatus('Face Unlock enrolled privately on this device!');
    stopStream();
    setTimeout(() => onSuccess(), 700);
  };

  const handleVerify = async () => {
    const video = videoRef.current;
    const template = getFaceTemplate(uid);
    if (!video || scanning) return;
    if (!template) {
      setError('No Face Unlock data found. Enroll your face in Settings first.');
      return;
    }

    setError(null);
    setScanning(true);
    setProgress(10);
    setStatus('Scanning your face...');

    let bestScore = 0;
    let consecutiveHits = 0;
    const maxAttempts = 20;

    for (let i = 0; i < maxAttempts; i++) {
      const res = extractFaceDescriptor(video);
      if (!res.ok || !res.vector) {
        setStatus(res.reason || 'Hold your face steady inside the oval.');
      } else {
        const sim = cosineSimilarity(template.vector, res.vector);
        if (sim > bestScore) bestScore = sim;
        setSimilarityPct(Math.max(0, Math.min(100, Math.round(sim * 100))));
        setProgress(Math.min(95, Math.round(((i + 1) / maxAttempts) * 100)));

        if (sim >= FACE_MATCH_THRESHOLD) {
          consecutiveHits++;
          setStatus('Verifying match...');
          if (consecutiveHits >= 2) {
            setScanning(false);
            setProgress(100);
            setMatched(true);
            setStatus('Face verified! Unlocking Chathub...');
            stopStream();
            setTimeout(() => onSuccess(), 550);
            return;
          }
        } else {
          consecutiveHits = 0;
          setStatus('Keep looking straight at the camera...');
        }
      }
      await new Promise((r) => setTimeout(r, 260));
    }

    setScanning(false);
    setProgress(0);
    const pct = Math.max(0, Math.min(100, Math.round(bestScore * 100)));
    setSimilarityPct(pct);
    setError(
      `Face did not match closely enough (${pct}%). Ensure good lighting, remove glare, or use Fingerprint / PIN.`,
    );
  };

  // Auto-start verification shortly after front camera warms up
  useEffect(() => {
    if (mode === 'verify' && cameraReady && !scanning && !matched && !error) {
      const t = setTimeout(() => {
        void handleVerify();
      }, 350);
      return () => clearTimeout(t);
    }
  }, [mode, cameraReady]);

  const radius = 118;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress / 100);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/95 p-4 text-white">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6 shadow-2xl text-center space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ScanFace className="h-5 w-5 text-blue-400" />
            <h3 className="font-display text-base font-bold">
              {mode === 'enroll' ? 'Set Up Face Unlock' : 'Face Unlock'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close Face Unlock"
            className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Oval Scanner */}
        <div className="relative mx-auto h-64 w-64 flex items-center justify-center">
          <svg
            className="absolute inset-0 h-full w-full -rotate-90 pointer-events-none"
            viewBox="0 0 260 260"
          >
            <circle
              cx="130"
              cy="130"
              r={radius}
              fill="none"
              stroke="rgba(148,163,184,0.22)"
              strokeWidth="8"
            />
            <circle
              cx="130"
              cy="130"
              r={radius}
              fill="none"
              stroke={matched ? '#22c55e' : '#3b82f6'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-300"
            />
          </svg>

          <div className="relative h-52 w-52 rounded-full overflow-hidden bg-black border-2 border-slate-700 flex items-center justify-center">
            {error && !cameraReady ? (
              <Camera className="h-10 w-10 text-slate-500" />
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover scale-x-[-1]"
              />
            )}
            {matched && (
              <div className="absolute inset-0 bg-emerald-500/25 flex items-center justify-center">
                <CheckCircle2 className="h-16 w-16 text-emerald-400 drop-shadow-lg" />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-200">{status}</p>
          {mode === 'verify' && similarityPct !== null && !matched && (
            <p className="text-xs text-slate-400 tabular-nums">
              Match signal: {similarityPct}%
            </p>
          )}
          {error && <p className="text-xs font-medium text-rose-400 pt-1">{error}</p>}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="flex-1 rounded-xl border border-slate-700 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!cameraReady || scanning || matched}
            onClick={() => void (mode === 'enroll' ? handleEnroll() : handleVerify())}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {error ? <RefreshCw className="h-3.5 w-3.5" /> : <ScanFace className="h-3.5 w-3.5" />}
            {scanning
              ? 'Scanning...'
              : error
                ? 'Try Again'
                : mode === 'enroll'
                  ? 'Start Face Scan'
                  : 'Scan Face'}
          </button>
        </div>

        <p className="inline-flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          Processed privately on your device — no photos stored or uploaded.
        </p>
      </div>
    </div>
  );
};
