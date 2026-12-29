import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Circle,
  Crop,
  Download,
  Eraser,
  Eye,
  FlipHorizontal,
  FlipVertical,
  Grid3x3,
  Highlighter,
  Minus,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Send,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import {
  buildCssFilter,
  combineAdjustments,
  CROP_ASPECTS,
  CropAspectId,
  DEFAULT_ADJUSTMENTS,
  DRAW_COLORS,
  getWarmthOverlayColor,
  PHOTO_FILTER_PRESETS,
  PhotoAdjustments,
  STICKER_CATEGORIES,
} from '../lib/photoFilters';

export interface PhotoEditResult {
  dataUrl: string;
  fileName: string;
  caption?: string;
  viewOnce?: boolean;
  isHd?: boolean;
}

interface PhotoEditorModalProps {
  imageSrc: string;
  fileName?: string;
  title?: string;
  initialCaption?: string;
  initialAspect?: CropAspectId;
  showCaption?: boolean;
  showViewOnce?: boolean;
  showHd?: boolean;
  initialViewOnce?: boolean;
  submitLabel?: string;
  onSave: (result: PhotoEditResult) => void;
  onCancel: () => void;
  cancelLabel?: string;
}

interface CropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0.08..1
  h: number; // 0.08..1
}

type DrawTool = 'pen' | 'highlighter' | 'neon' | 'blur' | 'arrow' | 'rect' | 'circle' | 'line' | 'eraser';

interface DrawStroke {
  id: string;
  tool: Exclude<DrawTool, 'eraser'>;
  color: string;
  size: number; // relative fraction of min(width, height) * 100 scale
  points: Array<{ x: number; y: number }>; // normalized 0..1 inside cropped frame
}

type TextStyleVariant = 'plain' | 'solid' | 'translucent' | 'inverted';
type TextFontVariant = 'sans' | 'display' | 'serif' | 'mono';

interface TextOverlay {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  bgStyle: TextStyleVariant;
  font: TextFontVariant;
  size: number; // 16..64 normalized to 600px ref width
  rotation: number; // degrees
  align: 'left' | 'center' | 'right';
}

interface StickerOverlay {
  id: string;
  type: 'emoji' | 'badge';
  value: string;
  bg?: string;
  fg?: string;
  x: number;
  y: number;
  scale: number; // 0.5..3
  rotation: number; // degrees
}

interface EditorState {
  crop: CropRect;
  aspect: CropAspectId;
  rotation90: number; // 0, 90, 180, 270
  straighten: number; // -45..45
  flipH: boolean;
  flipV: boolean;
  presetId: string;
  adjustments: PhotoAdjustments;
  strokes: DrawStroke[];
  texts: TextOverlay[];
  stickers: StickerOverlay[];
}

type EditorTab = 'crop' | 'filter' | 'adjust' | 'draw' | 'text' | 'sticker';

const DEFAULT_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

function makeInitialState(aspect: CropAspectId = 'free'): EditorState {
  return {
    crop: { ...DEFAULT_CROP },
    aspect,
    rotation90: 0,
    straighten: 0,
    flipH: false,
    flipV: false,
    presetId: 'original',
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    strokes: [],
    texts: [],
    stickers: [],
  };
}

function getFontCss(font: TextFontVariant, px: number): string {
  switch (font) {
    case 'serif':
      return `700 ${px}px Georgia, "Times New Roman", serif`;
    case 'mono':
      return `700 ${px}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    case 'display':
      return `800 ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
    default:
      return `700 ${px}px system-ui, -apple-system, BlinkMacSystemFont, sans-serif`;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function renderBaseTransformed(
  img: HTMLImageElement,
  state: EditorState,
  maxDim: number,
  applyFilters: boolean,
): HTMLCanvasElement {
  const rad90 = (state.rotation90 * Math.PI) / 180;
  const swap = Math.abs(state.rotation90 % 180) === 90;
  const rawW = swap ? img.naturalHeight || img.height : img.naturalWidth || img.width;
  const rawH = swap ? img.naturalWidth || img.width : img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(rawW, rawH, 1));
  const outW = Math.max(1, Math.round(rawW * scale));
  const outH = Math.max(1, Math.round(rawH * scale));

  const c = document.createElement('canvas');
  c.width = outW;
  c.height = outH;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);

  const totalAngle = rad90 + (state.straighten * Math.PI) / 180;
  if (Math.abs(state.straighten) > 0.2) {
    // Auto-zoom slightly while straightening so corners stay filled
    const theta = Math.abs((state.straighten * Math.PI) / 180);
    const zoom = 1 + Math.sin(theta) * 0.45;
    ctx.scale(zoom, zoom);
  }
  ctx.rotate(totalAngle);

  const preset =
    PHOTO_FILTER_PRESETS.find((p) => p.id === state.presetId) || PHOTO_FILTER_PRESETS[0];
  if (applyFilters) {
    ctx.filter = buildCssFilter(preset, state.adjustments);
  }

  const drawW = (img.naturalWidth || img.width) * scale;
  const drawH = (img.naturalHeight || img.height) * scale;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (applyFilters) {
    const combined = combineAdjustments(preset, state.adjustments);
    const warmth = getWarmthOverlayColor(combined.warmth);
    if (warmth) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = warmth.color;
      ctx.globalAlpha = warmth.alpha;
      ctx.fillRect(0, 0, outW, outH);
      ctx.restore();
    }
    if (combined.fade > 0) {
      ctx.save();
      ctx.fillStyle = '#e2e8f0';
      ctx.globalAlpha = (combined.fade / 100) * 0.24;
      ctx.fillRect(0, 0, outW, outH);
      ctx.restore();
    }
  }

  return c;
}

function renderStrokesAndOverlays(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseCanvas: HTMLCanvasElement,
  state: EditorState,
  sourceCrop: CropRect,
  selectedTextId?: string | null,
  selectedStickerId?: string | null,
) {
  const ref = Math.min(w, h);

  // Pixelate & vector strokes
  for (const stroke of state.strokes) {
    if (stroke.points.length === 0) continue;
    const strokePx = Math.max(2, (stroke.size / 100) * ref * 0.22);

    if (stroke.tool === 'blur') {
      // Sample actual pixels from baseCanvas and paint mosaic blocks along path
      const bCtx = baseCanvas.getContext('2d');
      if (!bCtx) continue;
      const block = Math.max(8, Math.round(strokePx * 1.15));
      const radius = Math.max(block, strokePx * 1.7);
      const painted = new Set<string>();
      const sx0 = sourceCrop.x * baseCanvas.width;
      const sy0 = sourceCrop.y * baseCanvas.height;
      const sw = Math.max(1, sourceCrop.w * baseCanvas.width);
      const sh = Math.max(1, sourceCrop.h * baseCanvas.height);

      for (const pt of stroke.points) {
        const cx = pt.x * w;
        const cy = pt.y * h;
        const gxStart = Math.floor((cx - radius) / block);
        const gxEnd = Math.floor((cx + radius) / block);
        const gyStart = Math.floor((cy - radius) / block);
        const gyEnd = Math.floor((cy + radius) / block);
        for (let gx = gxStart; gx <= gxEnd; gx++) {
          for (let gy = gyStart; gy <= gyEnd; gy++) {
            const key = `${gx},${gy}`;
            if (painted.has(key)) continue;
            painted.add(key);
            const px = gx * block;
            const py = gy * block;
            if (px + block < 0 || py + block < 0 || px > w || py > h) continue;
            const sampleX = Math.max(
              0,
              Math.min(baseCanvas.width - 1, Math.round(sx0 + ((px + block / 2) / w) * sw)),
            );
            const sampleY = Math.max(
              0,
              Math.min(baseCanvas.height - 1, Math.round(sy0 + ((py + block / 2) / h) * sh)),
            );
            const data = bCtx.getImageData(sampleX, sampleY, 1, 1).data;
            ctx.fillStyle = `rgb(${data[0]},${data[1]},${data[2]})`;
            ctx.fillRect(px, py, block + 0.5, block + 0.5);
          }
        }
      }
      continue;
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;

    if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = strokePx * 2.2;
    } else if (stroke.tool === 'neon') {
      ctx.lineWidth = strokePx * 0.9;
      ctx.shadowColor = stroke.color;
      ctx.shadowBlur = strokePx * 2.5;
    } else {
      ctx.lineWidth = strokePx;
    }

    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];

    if (stroke.tool === 'line' && stroke.points.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(first.x * w, first.y * h);
      ctx.lineTo(last.x * w, last.y * h);
      ctx.stroke();
    } else if (stroke.tool === 'arrow' && stroke.points.length >= 2) {
      const x1 = first.x * w;
      const y1 = first.y * h;
      const x2 = last.x * w;
      const y2 = last.y * h;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(14, strokePx * 3.1);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    } else if (stroke.tool === 'rect' && stroke.points.length >= 2) {
      const x = Math.min(first.x, last.x) * w;
      const y = Math.min(first.y, last.y) * h;
      const rw = Math.abs(last.x - first.x) * w;
      const rh = Math.abs(last.y - first.y) * h;
      ctx.strokeRect(x, y, rw, rh);
    } else if (stroke.tool === 'circle' && stroke.points.length >= 2) {
      const cx = ((first.x + last.x) / 2) * w;
      const cy = ((first.y + last.y) / 2) * h;
      const rx = Math.max(2, (Math.abs(last.x - first.x) * w) / 2);
      const ry = Math.max(2, (Math.abs(last.y - first.y) * h) / 2);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(first.x * w, first.y * h);
      if (stroke.points.length === 1) {
        ctx.arc(first.x * w, first.y * h, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let i = 1; i < stroke.points.length; i++) {
          const prev = stroke.points[i - 1];
          const curr = stroke.points[i];
          const mx = ((prev.x + curr.x) / 2) * w;
          const my = ((prev.y + curr.y) / 2) * h;
          ctx.quadraticCurveTo(prev.x * w, prev.y * h, mx, my);
        }
        ctx.lineTo(last.x * w, last.y * h);
        ctx.stroke();
      }
      if (stroke.tool === 'neon') {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.5, strokePx * 0.32);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // Vignette (after filter, before text/stickers so text stays crisp)
  const preset =
    PHOTO_FILTER_PRESETS.find((p) => p.id === state.presetId) || PHOTO_FILTER_PRESETS[0];
  const combined = combineAdjustments(preset, state.adjustments);
  if (combined.vignette > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.25,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.72,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, (combined.vignette / 100) * 0.85)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Stickers
  for (const st of state.stickers) {
    ctx.save();
    ctx.translate(st.x * w, st.y * h);
    ctx.rotate((st.rotation * Math.PI) / 180);
    const basePx = (w / 600) * 52 * st.scale;
    if (st.type === 'emoji') {
      ctx.font = `${basePx}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.value, 0, 0);
      if (selectedStickerId === st.id) {
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(-basePx * 0.65, -basePx * 0.65, basePx * 1.3, basePx * 1.3);
      }
    } else {
      const fpx = Math.max(12, Math.round((w / 600) * 20 * st.scale));
      ctx.font = `800 ${fpx}px system-ui, -apple-system, sans-serif`;
      const metrics = ctx.measureText(st.value);
      const padX = fpx * 0.65;
      const padY = fpx * 0.38;
      const bw = metrics.width + padX * 2;
      const bh = fpx + padY * 2;
      ctx.fillStyle = st.bg || '#2563eb';
      drawRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = st.fg || '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.value, 0, 1);
      if (selectedStickerId === st.id) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8);
      }
    }
    ctx.restore();
  }

  // Text Overlays
  for (const t of state.texts) {
    ctx.save();
    ctx.translate(t.x * w, t.y * h);
    ctx.rotate((t.rotation * Math.PI) / 180);
    const px = Math.max(12, Math.round((w / 600) * t.size));
    ctx.font = getFontCss(t.font, px);
    ctx.textAlign = t.align;
    ctx.textBaseline = 'middle';

    const lines = t.text.split('\n');
    const lineH = px * 1.24;
    const maxLineW = Math.max(...lines.map((line) => ctx.measureText(line || ' ').width), 20);
    const totalH = lines.length * lineH;
    const boxX = t.align === 'center' ? -maxLineW / 2 : t.align === 'right' ? -maxLineW : 0;
    const padX = px * 0.42;
    const padY = px * 0.24;

    if (t.bgStyle === 'solid') {
      ctx.fillStyle = t.color;
      drawRoundedRectPath(ctx, boxX - padX, -totalH / 2 - padY, maxLineW + padX * 2, totalH + padY * 2, px * 0.3);
      ctx.fill();
      ctx.fillStyle = t.color.toLowerCase() === '#ffffff' || t.color.toLowerCase() === '#facc15' ? '#0f172a' : '#ffffff';
    } else if (t.bgStyle === 'translucent') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
      drawRoundedRectPath(ctx, boxX - padX, -totalH / 2 - padY, maxLineW + padX * 2, totalH + padY * 2, px * 0.3);
      ctx.fill();
      ctx.fillStyle = t.color;
    } else if (t.bgStyle === 'inverted') {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      drawRoundedRectPath(ctx, boxX - padX, -totalH / 2 - padY, maxLineW + padX * 2, totalH + padY * 2, px * 0.3);
      ctx.fill();
      ctx.fillStyle = t.color.toLowerCase() === '#ffffff' ? '#0f172a' : t.color;
    } else {
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = Math.max(3, px * 0.14);
      ctx.lineJoin = 'round';
      ctx.fillStyle = t.color;
    }

    lines.forEach((line, idx) => {
      const ly = -totalH / 2 + lineH * (idx + 0.5);
      if (t.bgStyle === 'plain') {
        ctx.strokeText(line, 0, ly);
      }
      ctx.fillText(line, 0, ly);
    });

    if (selectedTextId === t.id) {
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(
        boxX - padX - 4,
        -totalH / 2 - padY - 4,
        maxLineW + padX * 2 + 8,
        totalH + padY * 2 + 8,
      );
    }
    ctx.restore();
  }
}

export const PhotoEditorModal: React.FC<PhotoEditorModalProps> = ({
  imageSrc,
  fileName = `chathub_photo_${Date.now()}.jpg`,
  title = 'Edit Photo',
  initialCaption = '',
  initialAspect = 'free',
  showCaption = false,
  showViewOnce = false,
  showHd = true,
  initialViewOnce = false,
  submitLabel = 'Use Photo',
  onSave,
  onCancel,
  cancelLabel = 'Cancel',
}) => {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [tab, setTab] = useState<EditorTab>(initialAspect !== 'free' ? 'crop' : 'filter');
  const [state, setState] = useState<EditorState>(() => makeInitialState(initialAspect));
  const [past, setPast] = useState<EditorState[]>([]);
  const [future, setFuture] = useState<EditorState[]>([]);
  const [compareOriginal, setCompareOriginal] = useState(false);

  // Output options
  const [caption, setCaption] = useState(initialCaption);
  const [isHd, setIsHd] = useState(true);
  const [viewOnce, setViewOnce] = useState(initialViewOnce);
  const [exporting, setExporting] = useState(false);

  // Draw settings
  const [drawTool, setDrawTool] = useState<DrawTool>('pen');
  const [drawColor, setDrawColor] = useState('#ef4444');
  const [brushSize, setBrushSize] = useState(14);
  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const [draftStrokeVersion, setDraftStrokeVersion] = useState(0);

  // Text settings
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [newTextDraft, setNewTextDraft] = useState('');
  const [textColor, setTextColor] = useState('#ffffff');
  const [textBgStyle, setTextBgStyle] = useState<TextStyleVariant>('solid');
  const [textFont, setTextFont] = useState<TextFontVariant>('sans');
  const [textSize, setTextSize] = useState(32);

  // Sticker settings
  const [stickerCat, setStickerCat] = useState(STICKER_CATEGORIES[0].id);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);

  // Drag refs
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<
    | null
    | {
        kind: 'text' | 'sticker';
        id: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        snapshot: EditorState;
      }
    | {
        kind: 'crop';
        mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
        startX: number;
        startY: number;
        origCrop: CropRect;
        snapshot: EditorState;
      }
  >(null);

  const [thumbDataUrls, setThumbDataUrls] = useState<Record<string, string>>({});

  // Load source image
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      setImgEl(img);
      if (initialAspect !== 'free') {
        const aspectDef = CROP_ASPECTS.find((a) => a.id === initialAspect);
        if (aspectDef?.ratio) {
          const imgRatio = (img.naturalWidth || img.width) / Math.max(1, img.naturalHeight || img.height);
          const crop = fitAspectCrop(imgRatio, aspectDef.ratio);
          setState((prev) => ({ ...prev, crop, aspect: initialAspect }));
        }
      }
    };
    img.src = imageSrc;
  }, [imageSrc, initialAspect]);

  // Generate small filter preview thumbnails once image loads
  useEffect(() => {
    if (!imgEl) return;
    const tCanvas = document.createElement('canvas');
    const size = 96;
    const ratio = (imgEl.naturalWidth || imgEl.width) / Math.max(1, imgEl.naturalHeight || imgEl.height);
    tCanvas.width = ratio >= 1 ? size : Math.round(size * ratio);
    tCanvas.height = ratio >= 1 ? Math.round(size / ratio) : size;
    const ctx = tCanvas.getContext('2d');
    if (!ctx) return;

    const map: Record<string, string> = {};
    for (const preset of PHOTO_FILTER_PRESETS) {
      ctx.clearRect(0, 0, tCanvas.width, tCanvas.height);
      ctx.save();
      ctx.filter = buildCssFilter(preset, DEFAULT_ADJUSTMENTS);
      ctx.drawImage(imgEl, 0, 0, tCanvas.width, tCanvas.height);
      ctx.restore();
      const warmth = getWarmthOverlayColor(preset.adjustments.warmth ?? 0);
      if (warmth) {
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = warmth.color;
        ctx.globalAlpha = warmth.alpha;
        ctx.fillRect(0, 0, tCanvas.width, tCanvas.height);
        ctx.restore();
      }
      map[preset.id] = tCanvas.toDataURL('image/jpeg', 0.7);
    }
    setThumbDataUrls(map);
  }, [imgEl]);

  const commitState = useCallback((next: EditorState | ((prev: EditorState) => EditorState)) => {
    setState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      setPast((p) => [...p.slice(-24), prev]);
      setFuture([]);
      return resolved;
    });
  }, []);

  const handleUndo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [state, ...f.slice(0, 24)]);
    setState(previous);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-24), state]);
    setState(next);
  };

  function fitAspectCrop(imgRatio: number, targetRatio: number): CropRect {
    let w = 1;
    let h = 1;
    if (imgRatio > targetRatio) {
      w = targetRatio / imgRatio;
      h = 1;
    } else {
      w = 1;
      h = imgRatio / targetRatio;
    }
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }

  const getCurrentImageRatio = useCallback(() => {
    if (!imgEl) return 1;
    const swap = Math.abs(state.rotation90 % 180) === 90;
    const w = swap ? imgEl.naturalHeight || imgEl.height : imgEl.naturalWidth || imgEl.width;
    const h = swap ? imgEl.naturalWidth || imgEl.width : imgEl.naturalHeight || imgEl.height;
    return w / Math.max(1, h);
  }, [imgEl, state.rotation90]);

  const handleSelectAspect = (aspectId: CropAspectId) => {
    const def = CROP_ASPECTS.find((a) => a.id === aspectId);
    if (!def || !def.ratio) {
      commitState((prev) => ({ ...prev, aspect: 'free' }));
      return;
    }
    const crop = fitAspectCrop(getCurrentImageRatio(), def.ratio);
    commitState((prev) => ({ ...prev, aspect: aspectId, crop }));
  };

  // Render preview canvas whenever state changes
  const renderPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !imgEl) return;

    const showFullForCrop = tab === 'crop';
    const base = renderBaseTransformed(imgEl, state, 960, !compareOriginal);

    if (showFullForCrop || compareOriginal) {
      canvas.width = base.width;
      canvas.height = base.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(base, 0, 0);
      if (showFullForCrop && !compareOriginal) {
        // Draw subtle dark scrim outside crop rect + crisp rule-of-thirds grid
        const cx = state.crop.x * canvas.width;
        const cy = state.crop.y * canvas.height;
        const cw = state.crop.w * canvas.width;
        const ch = state.crop.h * canvas.height;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.fillRect(0, 0, canvas.width, cy);
        ctx.fillRect(0, cy + ch, canvas.width, canvas.height - (cy + ch));
        ctx.fillRect(0, cy, cx, ch);
        ctx.fillRect(cx + cw, cy, canvas.width - (cx + cw), ch);
        ctx.restore();
      }
      return;
    }

    const sx = Math.round(state.crop.x * base.width);
    const sy = Math.round(state.crop.y * base.height);
    const sw = Math.max(1, Math.round(state.crop.w * base.width));
    const sh = Math.max(1, Math.round(state.crop.h * base.height));

    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(base, sx, sy, sw, sh, 0, 0, sw, sh);

    const previewState = activeStrokeRef.current
      ? { ...state, strokes: [...state.strokes, activeStrokeRef.current] }
      : state;
    renderStrokesAndOverlays(
      ctx,
      sw,
      sh,
      base,
      previewState,
      state.crop,
      tab === 'text' ? selectedTextId : null,
      tab === 'sticker' ? selectedStickerId : null,
    );
  }, [imgEl, state, tab, compareOriginal, selectedTextId, selectedStickerId, draftStrokeVersion]);

  useEffect(() => {
    renderPreview();
  }, [renderPreview]);

  const getCanvasPoint = (e: React.PointerEvent): { x: number; y: number } => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0.5, y: 0.5 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  // Hit-testing helpers for text / sticker dragging
  const findHitText = (pt: { x: number; y: number }): TextOverlay | null => {
    for (let i = state.texts.length - 1; i >= 0; i--) {
      const t = state.texts[i];
      if (Math.abs(pt.x - t.x) < 0.22 && Math.abs(pt.y - t.y) < 0.08) return t;
    }
    return null;
  };

  const findHitSticker = (pt: { x: number; y: number }): StickerOverlay | null => {
    for (let i = state.stickers.length - 1; i >= 0; i--) {
      const st = state.stickers[i];
      const tol = 0.09 * Math.max(0.8, st.scale);
      if (Math.abs(pt.x - st.x) < tol && Math.abs(pt.y - st.y) < tol) return st;
    }
    return null;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tab === 'crop' || compareOriginal) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);

    if (tab === 'draw') {
      if (drawTool === 'eraser') {
        // Erase nearest stroke
        const threshold = 0.06;
        const kept = state.strokes.filter(
          (s) => !s.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < threshold),
        );
        if (kept.length !== state.strokes.length) {
          commitState((prev) => ({ ...prev, strokes: kept }));
        }
        return;
      }
      activeStrokeRef.current = {
        id: `stk_${Date.now()}`,
        tool: drawTool,
        color: drawColor,
        size: brushSize,
        points: [pt],
      };
      setDraftStrokeVersion((v) => v + 1);
      return;
    }

    if (tab === 'text') {
      const hit = findHitText(pt);
      if (hit) {
        setSelectedTextId(hit.id);
        setTextColor(hit.color);
        setTextBgStyle(hit.bgStyle);
        setTextFont(hit.font);
        setTextSize(hit.size);
        dragRef.current = {
          kind: 'text',
          id: hit.id,
          startX: pt.x,
          startY: pt.y,
          origX: hit.x,
          origY: hit.y,
          snapshot: state,
        };
      } else {
        setSelectedTextId(null);
      }
      return;
    }

    if (tab === 'sticker') {
      const hit = findHitSticker(pt);
      if (hit) {
        setSelectedStickerId(hit.id);
        dragRef.current = {
          kind: 'sticker',
          id: hit.id,
          startX: pt.x,
          startY: pt.y,
          origX: hit.x,
          origY: hit.y,
          snapshot: state,
        };
      } else {
        setSelectedStickerId(null);
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tab === 'draw' && activeStrokeRef.current) {
      const stroke = activeStrokeRef.current;
      if (['arrow', 'rect', 'circle', 'line'].includes(stroke.tool)) {
        stroke.points = [stroke.points[0], pt];
      } else {
        stroke.points.push(pt);
      }
      setDraftStrokeVersion((v) => v + 1);
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'text') {
      const nx = Math.max(0.05, Math.min(0.95, drag.origX + (pt.x - drag.startX)));
      const ny = Math.max(0.05, Math.min(0.95, drag.origY + (pt.y - drag.startY)));
      setState((prev) => ({
        ...prev,
        texts: prev.texts.map((t) => (t.id === drag.id ? { ...t, x: nx, y: ny } : t)),
      }));
    } else if (drag.kind === 'sticker') {
      const nx = Math.max(0.05, Math.min(0.95, drag.origX + (pt.x - drag.startX)));
      const ny = Math.max(0.05, Math.min(0.95, drag.origY + (pt.y - drag.startY)));
      setState((prev) => ({
        ...prev,
        stickers: prev.stickers.map((s) => (s.id === drag.id ? { ...s, x: nx, y: ny } : s)),
      }));
    }
  };

  const handleCanvasPointerUp = () => {
    if (tab === 'draw' && activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      commitState((prev) => ({ ...prev, strokes: [...prev.strokes, finished] }));
      return;
    }
    if (dragRef.current && (dragRef.current.kind === 'text' || dragRef.current.kind === 'sticker')) {
      const snap = dragRef.current.snapshot;
      setPast((p) => [...p.slice(-24), snap]);
      setFuture([]);
      dragRef.current = null;
    }
  };

  // Crop overlay pointer interaction
  const startCropDrag = (
    e: React.PointerEvent,
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w',
  ) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: 'crop',
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origCrop: { ...state.crop },
      snapshot: state,
    };
  };

  const moveCropDrag = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.kind !== 'crop') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, rect.height);
    const o = drag.origCrop;
    const minSize = 0.12;
    let { x, y, w, h } = o;

    if (drag.mode === 'move') {
      x = Math.max(0, Math.min(1 - o.w, o.x + dx));
      y = Math.max(0, Math.min(1 - o.h, o.y + dy));
    } else {
      if (drag.mode.includes('e')) w = Math.max(minSize, Math.min(1 - o.x, o.w + dx));
      if (drag.mode.includes('s')) h = Math.max(minSize, Math.min(1 - o.y, o.h + dy));
      if (drag.mode.includes('w')) {
        const nextX = Math.max(0, Math.min(o.x + o.w - minSize, o.x + dx));
        w = o.x + o.w - nextX;
        x = nextX;
      }
      if (drag.mode.includes('n')) {
        const nextY = Math.max(0, Math.min(o.y + o.h - minSize, o.y + dy));
        h = o.y + o.h - nextY;
        y = nextY;
      }

      const aspectDef = CROP_ASPECTS.find((a) => a.id === state.aspect);
      if (aspectDef?.ratio) {
        const imgRatio = getCurrentImageRatio();
        // target w/h in normalized coords = targetRatio / imgRatio
        const normTarget = aspectDef.ratio / imgRatio;
        if (drag.mode === 'n' || drag.mode === 's') {
          w = Math.min(1 - x, h * normTarget);
          h = w / normTarget;
        } else {
          h = Math.min(1 - y, w / normTarget);
          w = h * normTarget;
        }
      }
    }

    setState((prev) => ({ ...prev, crop: { x, y, w, h } }));
  };

  const endCropDrag = () => {
    if (dragRef.current?.kind === 'crop') {
      const snap = dragRef.current.snapshot;
      setPast((p) => [...p.slice(-24), snap]);
      setFuture([]);
      dragRef.current = null;
    }
  };

  // Text helpers
  const selectedText = useMemo(
    () => state.texts.find((t) => t.id === selectedTextId) || null,
    [state.texts, selectedTextId],
  );
  const selectedSticker = useMemo(
    () => state.stickers.find((s) => s.id === selectedStickerId) || null,
    [state.stickers, selectedStickerId],
  );

  const handleAddText = () => {
    const content = newTextDraft.trim();
    if (!content) return;
    const id = `txt_${Date.now()}`;
    const item: TextOverlay = {
      id,
      text: content,
      x: 0.5,
      y: 0.48,
      color: textColor,
      bgStyle: textBgStyle,
      font: textFont,
      size: textSize,
      rotation: 0,
      align: 'center',
    };
    if (editingTextId) {
      commitState((prev) => ({
        ...prev,
        texts: prev.texts.map((t) =>
          t.id === editingTextId
            ? { ...t, text: content, color: textColor, bgStyle: textBgStyle, font: textFont, size: textSize }
            : t,
        ),
      }));
      setSelectedTextId(editingTextId);
      setEditingTextId(null);
    } else {
      commitState((prev) => ({ ...prev, texts: [...prev.texts, item] }));
      setSelectedTextId(id);
    }
    setNewTextDraft('');
  };

  const handleAddSticker = (item: { type: 'emoji' | 'badge'; value: string; bg?: string; fg?: string }) => {
    const id = `st_${Date.now()}`;
    const offset = (state.stickers.length % 5) * 0.03;
    const next: StickerOverlay = {
      id,
      type: item.type,
      value: item.value,
      bg: item.bg,
      fg: item.fg,
      x: 0.5 + offset - 0.06,
      y: 0.5 + offset - 0.06,
      scale: item.type === 'badge' ? 1.05 : 1.15,
      rotation: 0,
    };
    commitState((prev) => ({ ...prev, stickers: [...prev.stickers, next] }));
    setSelectedStickerId(id);
  };

  const handleAddTimeStamp = () => {
    const now = new Date();
    const label = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    handleAddSticker({ type: 'badge', value: label, bg: '#0f172a', fg: '#ffffff' });
  };

  const handleAutoEnhance = () => {
    commitState((prev) => ({
      ...prev,
      adjustments: {
        brightness: 7,
        contrast: 15,
        saturation: 14,
        warmth: 4,
        fade: 0,
        vignette: 8,
        blur: 0,
      },
    }));
  };

  // Render full final image into JPEG data URL
  const renderFinalDataUrl = async (maxDim: number, forDownload = false): Promise<string> => {
    if (!imgEl) return imageSrc;
    const base = renderBaseTransformed(imgEl, state, maxDim, true);
    const sx = Math.round(state.crop.x * base.width);
    const sy = Math.round(state.crop.y * base.height);
    const sw = Math.max(1, Math.round(state.crop.w * base.width));
    const sh = Math.max(1, Math.round(state.crop.h * base.height));

    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext('2d');
    if (!ctx) return imageSrc;
    ctx.drawImage(base, sx, sy, sw, sh, 0, 0, sw, sh);
    renderStrokesAndOverlays(ctx, sw, sh, base, state, state.crop, null, null);

    if (forDownload) {
      return out.toDataURL('image/jpeg', 0.92);
    }

    // Respect Firestore 250KB document bound smoothly while keeping best clarity
    let q = isHd ? 0.86 : 0.72;
    let dataUrl = out.toDataURL('image/jpeg', q);
    while (dataUrl.length > 238000 && q > 0.36) {
      q -= 0.12;
      dataUrl = out.toDataURL('image/jpeg', q);
    }
    if (dataUrl.length > 245000) {
      const scaled = document.createElement('canvas');
      scaled.width = Math.max(320, Math.round(out.width * 0.72));
      scaled.height = Math.max(320, Math.round(out.height * 0.72));
      const sCtx = scaled.getContext('2d');
      if (sCtx) {
        sCtx.drawImage(out, 0, 0, scaled.width, scaled.height);
        dataUrl = scaled.toDataURL('image/jpeg', 0.62);
      }
    }
    return dataUrl;
  };

  const handleDownload = async () => {
    const url = await renderFinalDataUrl(1440, true);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.jpg') ? fileName : `${fileName}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleConfirm = async () => {
    setExporting(true);
    try {
      const finalUrl = await renderFinalDataUrl(isHd ? 1080 : 720, false);
      onSave({
        dataUrl: finalUrl,
        fileName: fileName.endsWith('.jpg') ? fileName : `${fileName}.jpg`,
        caption: caption.trim() || undefined,
        viewOnce: showViewOnce ? viewOnce : undefined,
        isHd: showHd ? isHd : undefined,
      });
    } finally {
      setExporting(false);
    }
  };

  const tabs: Array<{ id: EditorTab; label: string; icon: React.ReactNode }> = [
    { id: 'crop', label: 'Crop', icon: <Crop className="h-4 w-4" /> },
    { id: 'filter', label: 'Filters', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal className="h-4 w-4" /> },
    { id: 'draw', label: 'Draw', icon: <PenTool className="h-4 w-4" /> },
    { id: 'text', label: 'Text', icon: <Type className="h-4 w-4" /> },
    { id: 'sticker', label: 'Stickers', icon: <Smile className="h-4 w-4" /> },
  ];

  const adjustSliders: Array<{
    key: keyof PhotoAdjustments;
    label: string;
    min: number;
    max: number;
  }> = [
    { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
    { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
    { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
    { key: 'warmth', label: 'Warmth', min: -100, max: 100 },
    { key: 'fade', label: 'Fade', min: 0, max: 100 },
    { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
    { key: 'blur', label: 'Blur', min: 0, max: 16 },
  ];

  const activeStickerList =
    STICKER_CATEGORIES.find((c) => c.id === stickerCat)?.items || STICKER_CATEGORIES[0].items;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-950 text-white select-none">
      {/* Top Studio Bar */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-slate-800/80 bg-slate-950 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            aria-label={cancelLabel}
            className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
          <span className="font-display text-sm sm:text-base font-semibold truncate">{title}</span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {showHd && (
            <button
              type="button"
              onClick={() => setIsHd((v) => !v)}
              title="Toggle HD resolution"
              className={`h-9 px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                isHd
                  ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                  : 'border-slate-700 text-slate-400 hover:bg-slate-800'
              }`}
            >
              HD
            </button>
          )}
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            aria-label="Undo"
            title="Undo"
            className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-slate-800 disabled:opacity-30 transition-colors"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            aria-label="Redo"
            title="Redo"
            className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-slate-800 disabled:opacity-30 transition-colors"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onPointerDown={() => setCompareOriginal(true)}
            onPointerUp={() => setCompareOriginal(false)}
            onPointerLeave={() => setCompareOriginal(false)}
            aria-label="Hold to compare original"
            title="Hold to compare original"
            className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors ${
              compareOriginal ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleDownload()}
            aria-label="Save copy"
            title="Download edited photo"
            className="h-9 w-9 rounded-lg flex items-center justify-center hover:bg-slate-800 text-slate-300 transition-colors"
          >
            <Download className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Interactive Canvas Stage */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 flex items-center justify-center bg-black overflow-hidden p-3 sm:p-5"
      >
        <div className="relative flex items-center justify-center max-w-full max-h-full">
          <canvas
            ref={previewCanvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className={`block max-w-full max-h-[54vh] sm:max-h-[58vh] w-auto h-auto rounded-lg touch-none ${
              tab === 'draw' ? 'cursor-crosshair' : tab === 'text' || tab === 'sticker' ? 'cursor-move' : 'cursor-default'
            }`}
          />

          {/* Interactive Crop Frame Overlay */}
          {tab === 'crop' && !compareOriginal && (
            <div
              className="absolute border-2 border-white touch-none"
              style={{
                left: `${state.crop.x * 100}%`,
                top: `${state.crop.y * 100}%`,
                width: `${state.crop.w * 100}%`,
                height: `${state.crop.h * 100}%`,
              }}
              onPointerDown={(e) => startCropDrag(e, 'move')}
              onPointerMove={moveCropDrag}
              onPointerUp={endCropDrag}
            >
              {/* Rule of thirds lines */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="border border-white/25" />
                ))}
              </div>
              {/* Corner handles */}
              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                <div
                  key={corner}
                  onPointerDown={(e) => startCropDrag(e, corner)}
                  onPointerMove={moveCropDrag}
                  onPointerUp={endCropDrag}
                  className={`absolute h-7 w-7 touch-none ${
                    corner === 'nw'
                      ? '-top-1.5 -left-1.5 border-t-4 border-l-4 cursor-nwse-resize'
                      : corner === 'ne'
                        ? '-top-1.5 -right-1.5 border-t-4 border-r-4 cursor-nesw-resize'
                        : corner === 'sw'
                          ? '-bottom-1.5 -left-1.5 border-b-4 border-l-4 cursor-nesw-resize'
                          : '-bottom-1.5 -right-1.5 border-b-4 border-r-4 cursor-nwse-resize'
                  } border-blue-400`}
                />
              ))}
              {/* Edge handles */}
              {(['n', 's', 'e', 'w'] as const).map((edge) => (
                <div
                  key={edge}
                  onPointerDown={(e) => startCropDrag(e, edge)}
                  onPointerMove={moveCropDrag}
                  onPointerUp={endCropDrag}
                  className={`absolute touch-none ${
                    edge === 'n'
                      ? 'top-[-5px] left-1/2 -translate-x-1/2 w-10 h-2.5 cursor-ns-resize'
                      : edge === 's'
                        ? 'bottom-[-5px] left-1/2 -translate-x-1/2 w-10 h-2.5 cursor-ns-resize'
                        : edge === 'w'
                          ? 'left-[-5px] top-1/2 -translate-y-1/2 h-10 w-2.5 cursor-ew-resize'
                          : 'right-[-5px] top-1/2 -translate-y-1/2 h-10 w-2.5 cursor-ew-resize'
                  } rounded-full bg-white/85`}
                />
              ))}
            </div>
          )}

          {compareOriginal && (
            <div className="pointer-events-none absolute top-3 left-3 rounded-lg bg-black/75 px-2.5 py-1 text-xs font-semibold text-white">
              Original
            </div>
          )}
        </div>
      </div>

      {/* Tool Controls Panel */}
      <div className="bg-slate-900/95 border-t border-slate-800 px-3 sm:px-5 pt-3 pb-2 shrink-0 max-h-[34vh] overflow-y-auto">
        {tab === 'crop' && (
          <div className="space-y-3 max-w-2xl mx-auto">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CROP_ASPECTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => handleSelectAspect(a.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    state.aspect === a.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  commitState((prev) => ({
                    ...prev,
                    rotation90: (prev.rotation90 + 270) % 360,
                    crop: { ...DEFAULT_CROP },
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rotate Left
              </button>
              <button
                type="button"
                onClick={() =>
                  commitState((prev) => ({
                    ...prev,
                    rotation90: (prev.rotation90 + 90) % 360,
                    crop: { ...DEFAULT_CROP },
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate Right
              </button>
              <button
                type="button"
                onClick={() => commitState((prev) => ({ ...prev, flipH: !prev.flipH }))}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                  state.flipH ? 'bg-blue-600 text-white' : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                <FlipHorizontal className="h-3.5 w-3.5" />
                Flip H
              </button>
              <button
                type="button"
                onClick={() => commitState((prev) => ({ ...prev, flipV: !prev.flipV }))}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                  state.flipV ? 'bg-blue-600 text-white' : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                <FlipVertical className="h-3.5 w-3.5" />
                Flip V
              </button>
              <button
                type="button"
                onClick={() =>
                  commitState((prev) => ({
                    ...prev,
                    crop: { ...DEFAULT_CROP },
                    aspect: 'free',
                    straighten: 0,
                    rotation90: 0,
                    flipH: false,
                    flipV: false,
                  }))
                }
                className="ml-auto px-3 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800"
              >
                Reset
              </button>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-400 w-20 shrink-0 tabular-nums">
                Straighten {state.straighten > 0 ? `+${state.straighten}°` : `${state.straighten}°`}
              </span>
              <input
                type="range"
                min={-45}
                max={45}
                value={state.straighten}
                onChange={(e) => setState((prev) => ({ ...prev, straighten: Number(e.target.value) }))}
                className="flex-1 accent-blue-500"
              />
            </div>
          </div>
        )}

        {tab === 'filter' && (
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 max-w-4xl mx-auto">
            {PHOTO_FILTER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => commitState((prev) => ({ ...prev, presetId: preset.id }))}
                className="flex flex-col items-center gap-1.5 shrink-0 group"
              >
                <div
                  className={`h-16 w-16 rounded-xl overflow-hidden border-2 transition-colors ${
                    state.presetId === preset.id
                      ? 'border-blue-500'
                      : 'border-slate-700 group-hover:border-slate-500'
                  }`}
                >
                  {thumbDataUrls[preset.id] ? (
                    <img
                      src={thumbDataUrls[preset.id]}
                      alt={preset.label}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-slate-800" />
                  )}
                </div>
                <span
                  className={`text-[11px] font-semibold ${
                    state.presetId === preset.id ? 'text-blue-400' : 'text-slate-300'
                  }`}
                >
                  {preset.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {tab === 'adjust' && (
          <div className="space-y-2.5 max-w-2xl mx-auto">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handleAutoEnhance}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-300 border border-blue-500/40 text-xs font-semibold hover:bg-blue-600/30"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Auto Enhance
              </button>
              <button
                type="button"
                onClick={() => commitState((prev) => ({ ...prev, adjustments: { ...DEFAULT_ADJUSTMENTS } }))}
                className="text-xs font-semibold text-slate-400 hover:text-white"
              >
                Reset Adjustments
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
              {adjustSliders.map((s) => (
                <div key={s.key} className="flex items-center gap-2.5">
                  <span className="text-xs text-slate-300 w-20 shrink-0">{s.label}</span>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={state.adjustments[s.key]}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        adjustments: { ...prev.adjustments, [s.key]: Number(e.target.value) },
                      }))
                    }
                    className="flex-1 accent-blue-500"
                  />
                  <span className="text-xs text-slate-400 w-8 text-right tabular-nums">
                    {state.adjustments[s.key]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'draw' && (
          <div className="space-y-2.5 max-w-2xl mx-auto">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { id: 'pen', label: 'Pen', icon: <PenTool className="h-3.5 w-3.5" /> },
                  { id: 'highlighter', label: 'Marker', icon: <Highlighter className="h-3.5 w-3.5" /> },
                  { id: 'neon', label: 'Neon', icon: <Sparkles className="h-3.5 w-3.5" /> },
                  { id: 'blur', label: 'Pixelate', icon: <Grid3x3 className="h-3.5 w-3.5" /> },
                  { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
                  { id: 'rect', label: 'Box', icon: <Square className="h-3.5 w-3.5" /> },
                  { id: 'circle', label: 'Circle', icon: <Circle className="h-3.5 w-3.5" /> },
                  { id: 'line', label: 'Line', icon: <Minus className="h-3.5 w-3.5" /> },
                  { id: 'eraser', label: 'Erase', icon: <Eraser className="h-3.5 w-3.5" /> },
                ] as const
              ).map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setDrawTool(tool.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    drawTool === tool.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {tool.icon}
                  {tool.label}
                </button>
              ))}
              {state.strokes.length > 0 && (
                <button
                  type="button"
                  onClick={() => commitState((prev) => ({ ...prev, strokes: [] }))}
                  className="ml-auto px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {drawTool !== 'blur' && drawTool !== 'eraser' && (
                <div className="flex items-center gap-1.5">
                  {DRAW_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setDrawColor(hex)}
                      aria-label={`Color ${hex}`}
                      className={`h-6 w-6 rounded-full border-2 transition-transform ${
                        drawColor === hex ? 'border-white scale-115' : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={drawColor}
                    onChange={(e) => setDrawColor(e.target.value)}
                    aria-label="Custom color"
                    className="h-6 w-6 rounded cursor-pointer bg-transparent border-0"
                  />
                </div>
              )}
              <div className="flex items-center gap-2 flex-1 min-w-[140px]">
                <span className="text-xs text-slate-400">Size</span>
                <input
                  type="range"
                  min={4}
                  max={40}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="flex-1 accent-blue-500"
                />
                <span className="text-xs text-slate-400 w-6 tabular-nums">{brushSize}</span>
              </div>
            </div>
          </div>
        )}

        {tab === 'text' && (
          <div className="space-y-2.5 max-w-2xl mx-auto">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newTextDraft}
                onChange={(e) => setNewTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddText();
                  }
                }}
                placeholder={editingTextId ? 'Update text...' : 'Type text to place on photo...'}
                className="flex-1 rounded-xl bg-slate-800 border border-slate-700 px-3.5 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleAddText}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {editingTextId ? 'Update' : 'Add Text'}
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {(['sans', 'display', 'serif', 'mono'] as TextFontVariant[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setTextFont(f);
                    if (selectedTextId) {
                      commitState((prev) => ({
                        ...prev,
                        texts: prev.texts.map((t) => (t.id === selectedTextId ? { ...t, font: f } : t)),
                      }));
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize ${
                    textFont === f ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {f}
                </button>
              ))}
              <span className="h-4 w-px bg-slate-700 mx-0.5" />
              {(['plain', 'solid', 'translucent', 'inverted'] as TextStyleVariant[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setTextBgStyle(s);
                    if (selectedTextId) {
                      commitState((prev) => ({
                        ...prev,
                        texts: prev.texts.map((t) => (t.id === selectedTextId ? { ...t, bgStyle: s } : t)),
                      }));
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize ${
                    textBgStyle === s ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                {DRAW_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setTextColor(hex);
                      if (selectedTextId) {
                        commitState((prev) => ({
                          ...prev,
                          texts: prev.texts.map((t) => (t.id === selectedTextId ? { ...t, color: hex } : t)),
                        }));
                      }
                    }}
                    className={`h-6 w-6 rounded-full border-2 ${
                      textColor === hex ? 'border-white scale-110' : 'border-slate-700'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2 flex-1 min-w-[120px]">
                <span className="text-xs text-slate-400">Size</span>
                <input
                  type="range"
                  min={18}
                  max={64}
                  value={textSize}
                  onChange={(e) => {
                    const sz = Number(e.target.value);
                    setTextSize(sz);
                    if (selectedTextId) {
                      setState((prev) => ({
                        ...prev,
                        texts: prev.texts.map((t) => (t.id === selectedTextId ? { ...t, size: sz } : t)),
                      }));
                    }
                  }}
                  className="flex-1 accent-blue-500"
                />
              </div>
              {selectedText && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setNewTextDraft(selectedText.text);
                      setEditingTextId(selectedText.id);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs font-semibold hover:bg-slate-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitState((prev) => ({
                        ...prev,
                        texts: prev.texts.map((t) =>
                          t.id === selectedText.id ? { ...t, rotation: (t.rotation + 15) % 360 } : t,
                        ),
                      }))
                    }
                    aria-label="Rotate text"
                    className="h-7 w-7 rounded-lg bg-slate-800 flex items-center justify-center hover:bg-slate-700"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commitState((prev) => ({
                        ...prev,
                        texts: prev.texts.filter((t) => t.id !== selectedText.id),
                      }));
                      setSelectedTextId(null);
                    }}
                    aria-label="Delete text"
                    className="h-7 w-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center hover:bg-rose-500/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'sticker' && (
          <div className="space-y-2.5 max-w-2xl mx-auto">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {STICKER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setStickerCat(cat.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                    stickerCat === cat.id ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleAddTimeStamp}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-800 text-blue-300 hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                Time Stamp
              </button>
              {selectedSticker && (
                <div className="ml-auto flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      commitState((prev) => ({
                        ...prev,
                        stickers: prev.stickers.map((s) =>
                          s.id === selectedSticker.id ? { ...s, scale: Math.max(0.5, s.scale - 0.2) } : s,
                        ),
                      }))
                    }
                    aria-label="Shrink sticker"
                    className="h-7 w-7 rounded-lg bg-slate-800 flex items-center justify-center"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitState((prev) => ({
                        ...prev,
                        stickers: prev.stickers.map((s) =>
                          s.id === selectedSticker.id ? { ...s, scale: Math.min(3, s.scale + 0.2) } : s,
                        ),
                      }))
                    }
                    aria-label="Enlarge sticker"
                    className="h-7 w-7 rounded-lg bg-slate-800 flex items-center justify-center"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitState((prev) => ({
                        ...prev,
                        stickers: prev.stickers.map((s) =>
                          s.id === selectedSticker.id ? { ...s, rotation: (s.rotation + 15) % 360 } : s,
                        ),
                      }))
                    }
                    aria-label="Rotate sticker"
                    className="h-7 w-7 rounded-lg bg-slate-800 flex items-center justify-center"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      commitState((prev) => ({
                        ...prev,
                        stickers: prev.stickers.filter((s) => s.id !== selectedSticker.id),
                      }));
                      setSelectedStickerId(null);
                    }}
                    aria-label="Delete sticker"
                    className="h-7 w-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {activeStickerList.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => handleAddSticker(item)}
                  className="shrink-0 min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center transition-transform active:scale-95"
                >
                  {item.type === 'emoji' ? (
                    <span className="text-2xl leading-none">{item.value}</span>
                  ) : (
                    <span
                      className="px-2.5 py-1 rounded-full text-xs font-extrabold"
                      style={{ backgroundColor: item.bg, color: item.fg }}
                    >
                      {item.value}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Tab Bar + Optional Caption & Send Action */}
      <div className="bg-slate-950 border-t border-slate-800/80 px-3 sm:px-5 pt-2 pb-3 pb-safe shrink-0 space-y-2.5">
        <div className="grid grid-cols-6 gap-1 max-w-xl mx-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-blue-600/20 text-blue-400'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 max-w-2xl mx-auto">
          {showCaption ? (
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption..."
              className="flex-1 min-h-[44px] rounded-full bg-slate-900 border border-slate-700 px-4 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 min-h-[44px] rounded-full bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700"
            >
              {cancelLabel}
            </button>
          )}

          {showViewOnce && (
            <button
              type="button"
              onClick={() => setViewOnce((v) => !v)}
              title="Toggle view-once photo"
              className={`h-11 w-11 rounded-full border text-sm font-extrabold flex items-center justify-center shrink-0 transition-colors ${
                viewOnce
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              1
            </button>
          )}

          <button
            type="button"
            disabled={exporting || !imgEl}
            onClick={() => void handleConfirm()}
            className="ml-auto inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-sm font-bold text-white whitespace-nowrap shrink-0 transition-colors"
          >
            {showCaption ? <Send className="h-4 w-4" /> : <Check className="h-4 w-4" />}
            {exporting ? 'Saving...' : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
