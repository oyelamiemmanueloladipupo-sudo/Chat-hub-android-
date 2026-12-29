import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw } from 'lucide-react';

export interface MotionScene {
  headline: string;
  subtitle: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  durationSec: number;
}

export interface MotionSpec {
  title: string;
  motionStyle: 'orbs' | 'waves' | 'particles' | 'rings' | 'grid';
  aspectRatio: '16:9' | '9:16' | '1:1';
  scenes: MotionScene[];
}

interface MotionClipPlayerProps {
  spec: MotionSpec;
  onToast?: (msg: string) => void;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export const MotionClipPlayer: React.FC<MotionClipPlayerProps> = ({ spec, onToast }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const elapsedRef = useRef<number>(0);

  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [exporting, setExporting] = useState(false);

  const dimensions = useMemo(() => {
    if (spec.aspectRatio === '9:16') return { w: 540, h: 960 };
    if (spec.aspectRatio === '1:1') return { w: 720, h: 720 };
    return { w: 960, h: 540 };
  }, [spec.aspectRatio]);

  const totalDurationMs = useMemo(
    () => Math.max(2000, spec.scenes.reduce((acc, s) => acc + (s.durationSec || 3) * 1000, 0)),
    [spec.scenes],
  );

  const drawFrame = (ctx: CanvasRenderingContext2D, elapsedMs: number) => {
    const { w, h } = dimensions;
    const t = (elapsedMs % totalDurationMs);

    // Find current scene
    let cursor = 0;
    let scene = spec.scenes[0];
    let sceneLocal = 0;
    let sceneDur = 3000;
    for (const s of spec.scenes) {
      const dur = (s.durationSec || 3) * 1000;
      if (t < cursor + dur) {
        scene = s;
        sceneLocal = t - cursor;
        sceneDur = dur;
        break;
      }
      cursor += dur;
    }

    const p = Math.min(1, sceneLocal / sceneDur);
    const sec = elapsedMs / 1000;

    // Gradient Background
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, scene.bgStart);
    grad.addColorStop(1, scene.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Motion Graphics Layer
    ctx.save();
    if (spec.motionStyle === 'orbs') {
      for (let i = 0; i < 6; i++) {
        const cx = w * (0.2 + 0.6 * ((Math.sin(sec * (0.4 + i * 0.08) + i * 1.4) + 1) / 2));
        const cy = h * (0.15 + 0.7 * ((Math.cos(sec * (0.35 + i * 0.07) + i * 2.1) + 1) / 2));
        const r = Math.min(w, h) * (0.14 + (i % 3) * 0.05);
        const rad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        rad.addColorStop(0, `${scene.accent}55`);
        rad.addColorStop(1, `${scene.accent}00`);
        ctx.fillStyle = rad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (spec.motionStyle === 'waves') {
      for (let layer = 0; layer < 4; layer++) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 24) {
          const y =
            h * (0.58 + layer * 0.1) +
            Math.sin(x * 0.008 + sec * (1.2 + layer * 0.3) + layer) * 28;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = `${scene.accent}${Math.round(28 + layer * 14).toString(16).padStart(2, '0')}`;
        ctx.fill();
      }
    } else if (spec.motionStyle === 'rings') {
      const cx = w / 2;
      const cy = h / 2;
      ctx.strokeStyle = `${scene.accent}44`;
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const radius = (((sec * 60 + i * 85) % (Math.max(w, h) * 0.7)) + 20);
        ctx.globalAlpha = Math.max(0.06, 1 - radius / (Math.max(w, h) * 0.7));
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (spec.motionStyle === 'grid') {
      const step = 52;
      const shift = (sec * 36) % step;
      ctx.strokeStyle = `${scene.accent}2A`;
      ctx.lineWidth = 1.5;
      for (let x = shift - step; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = shift - step; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else {
      // particles
      ctx.fillStyle = `${scene.accent}88`;
      for (let i = 0; i < 42; i++) {
        const x = ((Math.sin(i * 19.3) * 0.5 + 0.5) * w + sec * (18 + (i % 5) * 8)) % w;
        const y = ((Math.cos(i * 7.7) * 0.5 + 0.5) * h - sec * (22 + (i % 4) * 10) + h * 10) % h;
        const r = 2 + (i % 4) * 1.4;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Soft scrim for crisp text legibility
    ctx.fillStyle = 'rgba(2, 6, 23, 0.24)';
    ctx.fillRect(0, 0, w, h);

    // Kinetic fade/slide curve
    const easeIn = Math.min(1, p / 0.18);
    const easeOut = p > 0.85 ? Math.max(0, (1 - p) / 0.15) : 1;
    const alpha = easeIn * easeOut;
    const offsetY = (1 - easeIn) * 32;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Top pill mark
    const badgeY = h * 0.14;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 72, badgeY - 15, 144, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.fillText('chathub.ai', w / 2, badgeY + 1);

    // Headline
    const headlineSize = spec.aspectRatio === '9:16' ? 44 : 46;
    ctx.font = `800 ${headlineSize}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    const headlineLines = wrapText(ctx, scene.headline, w * 0.82);
    const lineHeight = headlineSize * 1.18;
    const baseY = h / 2 - ((headlineLines.length - 1) * lineHeight) / 2 - 18 + offsetY;
    headlineLines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, baseY + idx * lineHeight);
    });

    // Accent bar
    ctx.fillStyle = scene.accent;
    const barW = Math.min(140, w * 0.22) * easeIn;
    ctx.fillRect(w / 2 - barW / 2, baseY + headlineLines.length * lineHeight - 10, barW, 5);

    // Subtitle
    if (scene.subtitle) {
      const subSize = spec.aspectRatio === '9:16' ? 22 : 22;
      ctx.font = `500 ${subSize}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
      const subLines = wrapText(ctx, scene.subtitle, w * 0.76);
      const subStartY = baseY + headlineLines.length * lineHeight + 24;
      subLines.forEach((line, idx) => {
        ctx.fillText(line, w / 2, subStartY + idx * (subSize * 1.32));
      });
    }
    ctx.restore();

    // Bottom progress rail
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillStyle = scene.accent;
    ctx.fillRect(0, h - 6, w * (t / totalDurationMs), 6);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loop = (now: number) => {
      if (!startTimeRef.current) startTimeRef.current = now - elapsedRef.current;
      if (playing) {
        elapsedRef.current = now - startTimeRef.current;
      }
      drawFrame(ctx, elapsedRef.current);
      setProgress((elapsedRef.current % totalDurationMs) / totalDurationMs);
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, spec, dimensions, totalDurationMs]);

  const handleRestart = () => {
    elapsedRef.current = 0;
    startTimeRef.current = performance.now();
    setPlaying(true);
  };

  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      onToast?.('Video export is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    setExporting(true);
    setPlaying(false);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setExporting(false);
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const done = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'chathub_clip'}.webm`;
          a.click();
          URL.revokeObjectURL(url);
          resolve();
        };
      });

      recorder.start();
      const startedAt = performance.now();
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const elapsed = now - startedAt;
          drawFrame(ctx, Math.min(elapsed, totalDurationMs - 1));
          setProgress(Math.min(1, elapsed / totalDurationMs));
          if (elapsed < totalDurationMs) {
            requestAnimationFrame(tick);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(tick);
      });
      recorder.stop();
      await done;
      onToast?.('Video clip downloaded (.webm)');
    } catch {
      onToast?.('Could not export video clip.');
    } finally {
      setExporting(false);
      elapsedRef.current = 0;
      startTimeRef.current = performance.now();
      setPlaying(true);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-sm flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={dimensions.w}
          height={dimensions.h}
          className={`w-full h-auto block ${
            spec.aspectRatio === '9:16'
              ? 'max-h-[440px] w-auto mx-auto'
              : spec.aspectRatio === '1:1'
                ? 'max-h-[380px] w-auto mx-auto'
                : 'max-h-[400px]'
          }`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              if (!playing) {
                startTimeRef.current = performance.now() - elapsedRef.current;
              }
              setPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleRestart}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Replay
          </button>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {Math.round(progress * 100)}%
          </span>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportVideo()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? 'Recording Video...' : 'Download Video (.webm)'}
        </button>
      </div>
    </div>
  );
};
