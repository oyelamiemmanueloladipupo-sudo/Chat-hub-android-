import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Flashlight,
  FlipHorizontal,
  Grid3x3,
  ImagePlus,
  RefreshCw,
  Sparkles,
  Timer,
  Upload,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import {
  buildCssFilter,
  CropAspectId,
  DEFAULT_ADJUSTMENTS,
  PHOTO_FILTER_PRESETS,
} from '../lib/photoFilters';
import { PhotoEditorModal, PhotoEditResult } from './PhotoEditorModal';

export interface CameraCaptureMeta {
  caption?: string;
  viewOnce?: boolean;
  isHd?: boolean;
}

interface CameraModalProps {
  title?: string;
  onCapture: (dataUrl: string, fileName: string, meta?: CameraCaptureMeta) => void;
  onClose: () => void;
  showCaption?: boolean;
  showViewOnce?: boolean;
  initialViewOnce?: boolean;
  initialAspect?: CropAspectId;
  submitLabel?: string;
}

type CameraMode = 'photo' | 'night' | 'portrait' | 'square' | 'story' | 'burst';
type FlashMode = 'off' | 'on' | 'auto';
type GridMode = 'off' | 'thirds' | 'level';

const CAMERA_MODES: Array<{ id: CameraMode; label: string }> = [
  { id: 'photo', label: 'Photo' },
  { id: 'night', label: 'Night' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'square', label: '1:1' },
  { id: 'story', label: 'Story' },
  { id: 'burst', label: 'Burst' },
];

const TIMER_OPTIONS = [0, 3, 5, 10] as const;
const ZOOM_OPTIONS = [1, 1.5, 2, 3] as const;

export const CameraModal: React.FC<CameraModalProps> = ({
  title = 'Chathub Camera',
  onCapture,
  onClose,
  showCaption = false,
  showViewOnce = false,
  initialViewOnce = false,
  initialAspect = 'free',
  submitLabel = 'Use Photo',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [mirrorSelfie, setMirrorSelfie] = useState(true);
  const [mode, setMode] = useState<CameraMode>(
    initialAspect === '1:1' ? 'square' : initialAspect === '9:16' ? 'story' : 'photo',
  );
  const [flash, setFlash] = useState<FlashMode>('off');
  const [grid, setGrid] = useState<GridMode>('off');
  const [timerSec, setTimerSec] = useState<number>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [filterId, setFilterId] = useState<string>('original');
  const [showFilters, setShowFilters] = useState(false);

  const [screenFlash, setScreenFlash] = useState(false);
  const [focusRing, setFocusRing] = useState<{ x: number; y: number; key: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Captured photo or burst choices
  const [editorSrc, setEditorSrc] = useState<string | null>(null);
  const [editorName, setEditorName] = useState<string>(`chathub_photo_${Date.now()}.jpg`);
  const [burstShots, setBurstShots] = useState<string[] | null>(null);

  const activePreset = useMemo(
    () => PHOTO_FILTER_PRESETS.find((p) => p.id === filterId) || PHOTO_FILTER_PRESETS[0],
    [filterId],
  );

  const liveCssFilter = useMemo(() => {
    const nightBoost =
      mode === 'night'
        ? { brightness: 26, contrast: 14, saturation: 8 }
        : { brightness: 0, contrast: 0, saturation: 0 };
    return buildCssFilter(activePreset, { ...DEFAULT_ADJUSTMENTS, ...nightBoost });
  }, [activePreset, mode]);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  // Start / restart live camera stream
  useEffect(() => {
    if (editorSrc || burstShots) return;
    let active = true;
    const startCamera = async () => {
      setError(null);
      stopStream();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('Live camera access is unavailable in this browser. Pick or take a photo below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: facing,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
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
        setError('Camera permission was denied or no camera was detected. Pick a photo from your device instead.');
      }
    };
    void startCamera();
    return () => {
      active = false;
      stopStream();
    };
  }, [facing, editorSrc, burstShots]);

  // Apply hardware torch & zoom when supported
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') return;
    try {
      const caps = track.getCapabilities() as {
        torch?: boolean;
        zoom?: { min: number; max: number };
      };
      const advanced: Record<string, unknown> = {};
      if (caps.torch && facing === 'environment') {
        advanced.torch = flash === 'on';
      }
      if (caps.zoom) {
        advanced.zoom = Math.max(caps.zoom.min, Math.min(caps.zoom.max, zoom));
      }
      if (Object.keys(advanced).length > 0) {
        void track.applyConstraints({ advanced: [advanced as MediaTrackConstraintSet] });
      }
    } catch {
      // Fallback handled visually and during canvas capture
    }
  }, [flash, zoom, facing]);

  const handleTapFocus = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setFocusRing({ x, y, key: Date.now() });
    setTimeout(() => {
      setFocusRing((curr) => (curr && Date.now() - curr.key >= 950 ? null : curr));
    }, 1000);

    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      void track.applyConstraints({
        advanced: [
          {
            focusMode: 'single-shot',
            pointsOfInterest: [{ x: x / Math.max(1, rect.width), y: y / Math.max(1, rect.height) }],
          } as MediaTrackConstraintSet,
        ],
      });
    } catch {
      // Ignore if device camera does not support point focus
    }
  };

  const captureSingleFrame = (): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Apply digital zoom crop
    let sw = vw / zoom;
    let sh = vh / zoom;
    let sx = (vw - sw) / 2;
    let sy = (vh - sh) / 2;

    // Apply aspect crop for Square / Story modes
    if (mode === 'square') {
      const side = Math.min(sw, sh);
      sx = (vw - side) / 2;
      sy = (vh - side) / 2;
      sw = side;
      sh = side;
    } else if (mode === 'story') {
      const target = 9 / 16;
      if (sw / sh > target) {
        const nextW = sh * target;
        sx = (vw - nextW) / 2;
        sw = nextW;
      } else {
        const nextH = sw / target;
        sy = (vh - nextH) / 2;
        sh = nextH;
      }
    }

    const scale = Math.min(1, 1440 / Math.max(sw, sh, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.save();
    if (facing === 'user' && mirrorSelfie) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.filter = liveCssFilter;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    if (mode === 'portrait') {
      const grad = ctx.createRadialGradient(
        canvas.width / 2,
        canvas.height / 2,
        Math.min(canvas.width, canvas.height) * 0.28,
        canvas.width / 2,
        canvas.height / 2,
        Math.max(canvas.width, canvas.height) * 0.72,
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.42)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const executeSnap = async () => {
    // Soft screen flash effect for selfie camera or auto flash
    const shouldPulse = flash === 'on' || (facing === 'user' && flash !== 'off');
    if (shouldPulse) {
      setScreenFlash(true);
      await new Promise((r) => setTimeout(r, 120));
    }

    if (mode === 'burst') {
      const shots: string[] = [];
      for (let i = 0; i < 3; i++) {
        const frame = captureSingleFrame();
        if (frame) shots.push(frame);
        if (i < 2) await new Promise((r) => setTimeout(r, 220));
      }
      setScreenFlash(false);
      if (shots.length > 0) {
        stopStream();
        setBurstShots(shots);
      }
      return;
    }

    const frame = captureSingleFrame();
    setScreenFlash(false);
    if (frame) {
      stopStream();
      setEditorName(`chathub_photo_${Date.now()}.jpg`);
      setEditorSrc(frame);
    }
  };

  const handleShutter = () => {
    if (error || countdown !== null) return;
    if (timerSec > 0) {
      setCountdown(timerSec);
      let left = timerSec;
      const interval = setInterval(() => {
        left -= 1;
        if (left <= 0) {
          clearInterval(interval);
          setCountdown(null);
          void executeSnap();
        } else {
          setCountdown(left);
        }
      }, 1000);
    } else {
      void executeSnap();
    }
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      setBusy(false);
      const dataUrl = String(reader.result || '');
      if (dataUrl) {
        stopStream();
        setEditorName(file.name.replace(/\.[^.]+$/, '') + '.jpg');
        setEditorSrc(dataUrl);
      }
    };
    reader.onerror = () => setBusy(false);
    reader.readAsDataURL(file);
  };

  const handleEditorSave = (result: PhotoEditResult) => {
    onCapture(result.dataUrl, result.fileName, {
      caption: result.caption,
      viewOnce: result.viewOnce,
      isHd: result.isHd,
    });
    onClose();
  };

  // Once a photo is snapped or picked, jump right into the full Pro Photo Editor!
  if (editorSrc) {
    return (
      <PhotoEditorModal
        imageSrc={editorSrc}
        fileName={editorName}
        title={title}
        initialAspect={mode === 'square' ? '1:1' : mode === 'story' ? '9:16' : initialAspect}
        showCaption={showCaption}
        showViewOnce={showViewOnce}
        initialViewOnce={initialViewOnce}
        submitLabel={submitLabel}
        cancelLabel="Retake"
        onSave={handleEditorSave}
        onCancel={() => {
          setEditorSrc(null);
          setBurstShots(null);
        }}
      />
    );
  }

  // Burst selector tray
  if (burstShots) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-800">
          <h3 className="font-display text-base font-semibold">Pick Best Burst Shot</h3>
          <button
            type="button"
            onClick={() => setBurstShots(null)}
            className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-4xl mx-auto">
            {burstShots.map((shot, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setEditorName(`chathub_burst_${idx + 1}_${Date.now()}.jpg`);
                  setEditorSrc(shot);
                  setBurstShots(null);
                }}
                className="group relative rounded-2xl overflow-hidden border-2 border-slate-800 hover:border-blue-500 transition-colors bg-black"
              >
                <img src={shot} alt={`Burst shot ${idx + 1}`} className="w-full h-72 object-cover" />
                <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-between">
                  <span className="text-xs font-bold">Shot {idx + 1}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2.5 py-1 text-xs font-semibold">
                    <Check className="h-3 w-3" /> Edit
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white select-none">
      {/* Top Camera Bar */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 bg-slate-950/90 border-b border-slate-800/70 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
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
          <span className="hidden sm:inline font-display text-sm font-semibold truncate">{title}</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              setFlash((f) => (f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off'))
            }
            title={`Flash: ${flash}`}
            className={`h-10 px-2.5 rounded-full flex items-center gap-1 text-xs font-semibold transition-colors ${
              flash !== 'off' ? 'bg-amber-400/20 text-amber-300' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            {flash === 'off' ? (
              <ZapOff className="h-4 w-4" />
            ) : flash === 'on' ? (
              <Flashlight className="h-4 w-4" />
            ) : (
              <Zap className="h-4 w-4" />
            )}
            <span className="hidden sm:inline capitalize">{flash}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const idx = TIMER_OPTIONS.indexOf(timerSec as (typeof TIMER_OPTIONS)[number]);
              setTimerSec(TIMER_OPTIONS[(idx + 1) % TIMER_OPTIONS.length]);
            }}
            title={timerSec ? `Timer: ${timerSec}s` : 'Timer off'}
            className={`h-10 px-2.5 rounded-full flex items-center gap-1 text-xs font-semibold transition-colors ${
              timerSec > 0 ? 'bg-blue-600/25 text-blue-300' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <Timer className="h-4 w-4" />
            {timerSec > 0 && <span className="tabular-nums">{timerSec}s</span>}
          </button>

          <button
            type="button"
            onClick={() =>
              setGrid((g) => (g === 'off' ? 'thirds' : g === 'thirds' ? 'level' : 'off'))
            }
            title={`Grid: ${grid}`}
            className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
              grid !== 'off' ? 'bg-blue-600/25 text-blue-300' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <Grid3x3 className="h-4 w-4" />
          </button>

          {facing === 'user' && (
            <button
              type="button"
              onClick={() => setMirrorSelfie((v) => !v)}
              title={mirrorSelfie ? 'Mirror selfie on' : 'Mirror selfie off'}
              className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
                mirrorSelfie ? 'bg-blue-600/25 text-blue-300' : 'hover:bg-slate-800 text-slate-300'
              }`}
            >
              <FlipHorizontal className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            title="Live camera filters"
            className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors ${
              showFilters || filterId !== 'original'
                ? 'bg-blue-600/25 text-blue-300'
                : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live Viewfinder */}
      <div
        onClick={handleTapFocus}
        className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden"
      >
        {error ? (
          <div className="px-6 text-center max-w-sm">
            <Camera className="h-12 w-12 mx-auto mb-3 text-blue-400" />
            <p className="text-sm text-slate-300 leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700"
            >
              <Upload className="h-4 w-4" />
              {busy ? 'Opening Editor...' : 'Pick Photo & Edit'}
            </button>
          </div>
        ) : (
          <div
            className={`relative flex items-center justify-center overflow-hidden ${
              mode === 'square'
                ? 'aspect-square h-full max-h-[68vh] w-auto max-w-full rounded-2xl border border-white/20'
                : mode === 'story'
                  ? 'aspect-[9/16] h-full max-h-[70vh] w-auto max-w-full rounded-2xl border border-white/20'
                  : 'h-full w-full'
            }`}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover transition-transform duration-200"
              style={{
                filter: liveCssFilter,
                transform: `${facing === 'user' && mirrorSelfie ? 'scaleX(-1) ' : ''}scale(${zoom})`,
              }}
            />

            {/* Portrait vignette preview */}
            {mode === 'portrait' && (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle, rgba(0,0,0,0) 45%, rgba(0,0,0,0.45) 100%)',
                }}
              />
            )}

            {/* Composition Grid */}
            {grid === 'thirds' && (
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/25" />
                ))}
              </div>
            )}
            {grid === 'level' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-24 w-24">
                  <div className="absolute left-0 right-0 top-1/2 h-px bg-white/60" />
                  <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/60" />
                  <div className="absolute inset-6 rounded-full border border-blue-400/80" />
                </div>
              </div>
            )}

            {/* Tap-to-Focus Indicator */}
            {focusRing && (
              <div
                key={focusRing.key}
                className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 border-amber-400 animate-ping"
                style={{ left: focusRing.x, top: focusRing.y, animationIterationCount: 1 }}
              />
            )}

            {/* Live Countdown Overlay */}
            {countdown !== null && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                <span className="font-display text-8xl font-extrabold text-white drop-shadow-lg tabular-nums">
                  {countdown}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Selfie / Flash Pulse Overlay */}
        {screenFlash && <div className="pointer-events-none fixed inset-0 bg-white z-50" />}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handlePickFile}
        />

        {/* Zoom Selector Overlay */}
        {!error && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-sm p-1">
            {ZOOM_OPTIONS.map((z) => (
              <button
                key={z}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoom(z);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-bold tabular-nums transition-colors ${
                  zoom === z ? 'bg-amber-400 text-slate-950' : 'text-white/85 hover:text-white'
                }`}
              >
                {z}×
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Live Filter Strip */}
      {showFilters && (
        <div className="bg-slate-950/95 border-t border-slate-800/80 px-3 py-2.5 shrink-0">
          <div className="flex items-center gap-2 overflow-x-auto max-w-3xl mx-auto">
            {PHOTO_FILTER_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilterId(p.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  filterId === p.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mode Switcher + Shutter Controls */}
      <div className="bg-slate-950 border-t border-slate-800/80 px-4 pt-2.5 pb-5 pb-safe shrink-0 space-y-3">
        <div className="flex items-center justify-center gap-1.5 overflow-x-auto max-w-xl mx-auto">
          {CAMERA_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                mode === m.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between max-w-md mx-auto">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Pick photo from gallery to edit"
            title="Pick from gallery & edit"
            className="h-12 w-12 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors"
          >
            <ImagePlus className="h-5 w-5" />
          </button>

          <button
            type="button"
            disabled={Boolean(error) || countdown !== null}
            onClick={handleShutter}
            aria-label={mode === 'burst' ? 'Capture 3-shot burst' : 'Capture photo'}
            className="relative h-[74px] w-[74px] rounded-full border-4 border-white flex items-center justify-center disabled:opacity-40 transition-transform active:scale-95"
          >
            <span
              className={`h-[58px] w-[58px] rounded-full ${
                mode === 'burst' ? 'bg-amber-400' : 'bg-blue-600'
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setFacing((prev) => (prev === 'user' ? 'environment' : 'user'))}
            aria-label="Switch front or back camera"
            title="Flip camera"
            className="h-12 w-12 rounded-full bg-slate-800 flex items-center justify-center hover:bg-slate-700 transition-colors"
          >
            <RefreshCw className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
