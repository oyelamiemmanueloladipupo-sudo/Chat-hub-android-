import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, Upload, X } from 'lucide-react';
import { compressImageToDataUrl } from '../lib/mediaStore';

interface CameraModalProps {
  title?: string;
  onCapture: (dataUrl: string, fileName: string) => void;
  onClose: () => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  title = 'Chathub Camera',
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      stopStream();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Live camera access is unavailable in this browser. Choose or take a photo below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setError('Camera permission was denied or no camera was detected. Upload a photo instead.');
      }
    };
    void startCamera();
    return () => {
      active = false;
      stopStream();
    };
  }, [facing]);

  const handleSnap = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const raw = canvas.toDataURL('image/jpeg', 0.85);
    const compact = await compressImageToDataUrl(raw, 720, 0.72);
    setPreview(compact || raw);
    stopStream();
  };

  const handleFileFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    const compact = await compressImageToDataUrl(file, 720, 0.72);
    setBusy(false);
    if (compact) {
      setPreview(compact);
      stopStream();
    }
  };

  const handleConfirm = () => {
    if (!preview) return;
    onCapture(preview, `chathub_photo_${Date.now()}.jpg`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-0 sm:p-6">
      <div className="relative flex h-full sm:h-auto sm:max-h-[90vh] w-full sm:max-w-lg flex-col sm:rounded-3xl bg-slate-950 text-white overflow-hidden border-0 sm:border sm:border-slate-800">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80">
          <h3 className="font-display text-base font-semibold">{title}</h3>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close camera"
            className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-slate-800 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative flex-1 min-h-[340px] bg-black flex items-center justify-center overflow-hidden">
          {preview ? (
            <img src={preview} alt="Captured preview" className="max-h-[60vh] w-full object-contain" />
          ) : error ? (
            <div className="px-6 text-center max-w-sm">
              <Camera className="h-10 w-10 mx-auto mb-3 text-blue-400" />
              <p className="text-sm text-slate-300 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Upload className="h-4 w-4" />
                {busy ? 'Processing...' : 'Take or Pick Photo'}
              </button>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full max-h-[62vh] w-full object-cover"
            />
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFileFallback(e)}
          />
        </div>

        <div className="flex items-center justify-between px-6 py-5 bg-slate-950 border-t border-slate-800/80">
          {preview ? (
            <>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700 min-h-[44px]"
              >
                Retake
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px]"
              >
                <Check className="h-4 w-4" />
                Use Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload from gallery"
                className="h-12 w-12 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors"
              >
                <Upload className="h-5 w-5" />
              </button>
              <button
                type="button"
                disabled={Boolean(error)}
                onClick={() => void handleSnap()}
                aria-label="Capture photo"
                className="h-16 w-16 rounded-full border-4 border-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 transition-transform active:scale-95"
              />
              <button
                type="button"
                onClick={() => setFacing((prev) => (prev === 'user' ? 'environment' : 'user'))}
                aria-label="Switch camera"
                className="h-12 w-12 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors"
              >
                <RefreshCw className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
