export interface PhotoAdjustments {
  brightness: number; // -100 to 100
  contrast: number;   // -100 to 100
  saturation: number; // -100 to 100
  warmth: number;     // -100 to 100
  fade: number;       // 0 to 100
  vignette: number;   // 0 to 100
  blur: number;       // 0 to 20 (px)
}

export const DEFAULT_ADJUSTMENTS: PhotoAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  vignette: 0,
  blur: 0,
};

export interface PhotoFilterPreset {
  id: string;
  label: string;
  adjustments: Partial<PhotoAdjustments>;
  sepia?: number; // 0 to 1
  grayscale?: number; // 0 to 1
  hueRotate?: number; // degrees
}

export const PHOTO_FILTER_PRESETS: PhotoFilterPreset[] = [
  { id: 'original', label: 'Original', adjustments: {} },
  {
    id: 'vivid',
    label: 'Vivid',
    adjustments: { brightness: 6, contrast: 18, saturation: 28 },
  },
  {
    id: 'warm',
    label: 'Warm',
    adjustments: { brightness: 5, contrast: 6, saturation: 12, warmth: 38 },
  },
  {
    id: 'cool',
    label: 'Cool',
    adjustments: { brightness: 3, contrast: 8, saturation: 6, warmth: -36 },
  },
  {
    id: 'chrome',
    label: 'Chrome',
    adjustments: { brightness: 4, contrast: 26, saturation: 18 },
    hueRotate: -4,
  },
  {
    id: 'film',
    label: 'Film',
    adjustments: { brightness: 4, contrast: -6, saturation: -14, warmth: 18, fade: 22, vignette: 24 },
    sepia: 0.14,
  },
  {
    id: 'matte',
    label: 'Matte',
    adjustments: { brightness: 6, contrast: -12, saturation: -8, fade: 34 },
  },
  {
    id: 'moody',
    label: 'Moody',
    adjustments: { brightness: -10, contrast: 22, saturation: -24, warmth: -12, vignette: 45 },
  },
  {
    id: 'sepia',
    label: 'Sepia',
    adjustments: { contrast: 6, warmth: 15, vignette: 22 },
    sepia: 0.72,
  },
  {
    id: 'bw',
    label: 'B&W',
    adjustments: { brightness: 4, contrast: 16 },
    grayscale: 1,
  },
  {
    id: 'noir',
    label: 'Noir',
    adjustments: { brightness: -6, contrast: 42, vignette: 50 },
    grayscale: 1,
  },
  {
    id: 'fade',
    label: 'Fade',
    adjustments: { brightness: 10, contrast: -18, saturation: -22, fade: 42 },
  },
];

export type CropAspectId = 'free' | '1:1' | '4:5' | '4:3' | '3:4' | '16:9' | '9:16';

export const CROP_ASPECTS: Array<{ id: CropAspectId; label: string; ratio: number | null }> = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export const DRAW_COLORS = [
  '#ffffff',
  '#0f172a',
  '#2563eb',
  '#06b6d4',
  '#22c55e',
  '#facc15',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
];

export const STICKER_CATEGORIES: Array<{
  id: string;
  label: string;
  items: Array<{ type: 'emoji' | 'badge'; value: string; bg?: string; fg?: string }>;
}> = [
  {
    id: 'reactions',
    label: 'Reactions',
    items: [
      { type: 'emoji', value: '😂' },
      { type: 'emoji', value: '🔥' },
      { type: 'emoji', value: '😍' },
      { type: 'emoji', value: '👏' },
      { type: 'emoji', value: '💯' },
      { type: 'emoji', value: '🤩' },
      { type: 'emoji', value: '😎' },
      { type: 'emoji', value: '🥳' },
      { type: 'emoji', value: '🙌' },
      { type: 'emoji', value: '🤯' },
      { type: 'emoji', value: '👀' },
      { type: 'emoji', value: '✨' },
    ],
  },
  {
    id: 'hearts',
    label: 'Love & Mood',
    items: [
      { type: 'emoji', value: '❤️' },
      { type: 'emoji', value: '💙' },
      { type: 'emoji', value: '🤍' },
      { type: 'emoji', value: '💕' },
      { type: 'emoji', value: '🌟' },
      { type: 'emoji', value: '👑' },
      { type: 'emoji', value: '💎' },
      { type: 'emoji', value: '🎉' },
      { type: 'emoji', value: '🚀' },
      { type: 'emoji', value: '⚡' },
      { type: 'emoji', value: '☀️' },
      { type: 'emoji', value: '🌙' },
    ],
  },
  {
    id: 'labels',
    label: 'Stamps',
    items: [
      { type: 'badge', value: 'LIVE', bg: '#ef4444', fg: '#ffffff' },
      { type: 'badge', value: 'NEW', bg: '#2563eb', fg: '#ffffff' },
      { type: 'badge', value: 'HD', bg: '#0f172a', fg: '#ffffff' },
      { type: 'badge', value: 'MOOD', bg: '#8b5cf6', fg: '#ffffff' },
      { type: 'badge', value: 'VIP', bg: '#f59e0b', fg: '#0f172a' },
      { type: 'badge', value: 'CHATHUB', bg: '#2563eb', fg: '#ffffff' },
      { type: 'badge', value: 'SAVED', bg: '#16a34a', fg: '#ffffff' },
      { type: 'badge', value: 'FOCUS', bg: '#0284c7', fg: '#ffffff' },
    ],
  },
];

export function combineAdjustments(
  preset: PhotoFilterPreset,
  custom: PhotoAdjustments,
): PhotoAdjustments {
  return {
    brightness: Math.max(-100, Math.min(100, (preset.adjustments.brightness ?? 0) + custom.brightness)),
    contrast: Math.max(-100, Math.min(100, (preset.adjustments.contrast ?? 0) + custom.contrast)),
    saturation: Math.max(-100, Math.min(100, (preset.adjustments.saturation ?? 0) + custom.saturation)),
    warmth: Math.max(-100, Math.min(100, (preset.adjustments.warmth ?? 0) + custom.warmth)),
    fade: Math.max(0, Math.min(100, (preset.adjustments.fade ?? 0) + custom.fade)),
    vignette: Math.max(0, Math.min(100, (preset.adjustments.vignette ?? 0) + custom.vignette)),
    blur: Math.max(0, Math.min(20, (preset.adjustments.blur ?? 0) + custom.blur)),
  };
}

export function buildCssFilter(
  preset: PhotoFilterPreset,
  custom: PhotoAdjustments,
  extraBlurPx = 0,
): string {
  const adj = combineAdjustments(preset, custom);
  const brightness = 1 + adj.brightness / 100;
  const contrast = 1 + adj.contrast / 100 - adj.fade / 420;
  const saturate = Math.max(0, 1 + adj.saturation / 100);
  const parts = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${Math.max(0.2, contrast).toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  if (preset.sepia) parts.push(`sepia(${preset.sepia.toFixed(2)})`);
  if (preset.grayscale) parts.push(`grayscale(${preset.grayscale.toFixed(2)})`);
  const warmHue = preset.hueRotate ?? 0;
  if (warmHue) parts.push(`hue-rotate(${warmHue}deg)`);
  const totalBlur = adj.blur + extraBlurPx;
  if (totalBlur > 0.1) parts.push(`blur(${totalBlur.toFixed(1)}px)`);
  return parts.join(' ');
}

export function getWarmthOverlayColor(warmth: number): { color: string; alpha: number } | null {
  if (Math.abs(warmth) < 2) return null;
  if (warmth > 0) {
    return { color: '#ff9d2e', alpha: Math.min(0.28, (warmth / 100) * 0.28) };
  }
  return { color: '#3b82f6', alpha: Math.min(0.28, (Math.abs(warmth) / 100) * 0.28) };
}
