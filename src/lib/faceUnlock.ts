/**
 * On-device, privacy-first Face Unlock template engine.
 * Computes an illumination-normalized facial structure descriptor entirely locally
 * on HTML5 Canvas — no photos are ever uploaded or stored.
 */

export interface FaceTemplate {
  version: number;
  vector: number[]; // L2-normalized 272-dim vector (intensity + gradients)
  enrolledAt: number;
  samples: number;
}

export interface FaceFrameAnalysis {
  ok: boolean;
  reason?: string;
  brightness: number;
  contrast: number;
  vector?: number[];
}

function faceStorageKey(uid: string): string {
  return `chathub_face_template_${uid}`;
}

export function isFaceUnlockEnabled(uid: string): boolean {
  try {
    const raw = localStorage.getItem(faceStorageKey(uid));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as FaceTemplate;
    return Array.isArray(parsed?.vector) && parsed.vector.length >= 64;
  } catch {
    return false;
  }
}

export function getFaceTemplate(uid: string): FaceTemplate | null {
  try {
    const raw = localStorage.getItem(faceStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FaceTemplate;
    if (!Array.isArray(parsed?.vector) || parsed.vector.length < 64) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveFaceTemplate(uid: string, vectors: number[][]): boolean {
  if (vectors.length === 0) return false;
  const dim = vectors[0].length;
  const avg = new Array<number>(dim).fill(0);
  for (const vec of vectors) {
    if (vec.length !== dim) continue;
    for (let i = 0; i < dim; i++) avg[i] += vec[i];
  }
  const normalized = l2Normalize(avg);
  const template: FaceTemplate = {
    version: 1,
    // Round to 4 decimals to keep localStorage tiny
    vector: normalized.map((n) => Math.round(n * 10000) / 10000),
    enrolledAt: Date.now(),
    samples: vectors.length,
  };
  try {
    localStorage.setItem(faceStorageKey(uid), JSON.stringify(template));
    return true;
  } catch {
    return false;
  }
}

export function disableFaceUnlock(uid: string): void {
  try {
    localStorage.removeItem(faceStorageKey(uid));
  } catch {
    // ignore
  }
}

function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq) || 1;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Extract an illumination-normalized facial descriptor from the center oval
 * of a live `<video>` element.
 */
export function extractFaceDescriptor(video: HTMLVideoElement): FaceFrameAnalysis {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) {
    return { ok: false, reason: 'Camera warming up...', brightness: 0, contrast: 0 };
  }

  // Crop central face oval region (portrait 4:5 centered)
  const cropH = Math.min(vh * 0.72, vw * 0.88);
  const cropW = cropH * 0.8;
  const sx = Math.max(0, (vw - cropW) / 2);
  const sy = Math.max(0, (vh - cropH) / 2 - vh * 0.02);

  const S = 32;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { ok: false, reason: 'Unable to analyze camera frame.', brightness: 0, contrast: 0 };
  }

  // Mirror horizontally to match selfie viewfinder
  ctx.save();
  ctx.translate(S, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, S, S);
  ctx.restore();

  const img = ctx.getImageData(0, 0, S, S).data;
  const gray = new Float32Array(S * S);
  let sum = 0;
  for (let i = 0; i < S * S; i++) {
    const p = i * 4;
    const g = 0.299 * img[p] + 0.587 * img[p + 1] + 0.114 * img[p + 2];
    gray[i] = g;
    sum += g;
  }

  const mean = sum / (S * S);
  let varSum = 0;
  for (let i = 0; i < S * S; i++) {
    const d = gray[i] - mean;
    varSum += d * d;
  }
  const std = Math.sqrt(varSum / (S * S));

  if (mean < 24) {
    return {
      ok: false,
      reason: 'Too dark — move to brighter light or turn toward your screen.',
      brightness: mean,
      contrast: std,
    };
  }
  if (mean > 240) {
    return {
      ok: false,
      reason: 'Too bright — step away from direct glare.',
      brightness: mean,
      contrast: std,
    };
  }
  if (std < 12) {
    return {
      ok: false,
      reason: 'Center your face clearly inside the oval frame.',
      brightness: mean,
      contrast: std,
    };
  }

  // Illumination normalization (z-score)
  const normGray = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    normGray[i] = (gray[i] - mean) / (std || 1);
  }

  const features: number[] = [];

  // 1. 12x12 pooled normalized intensity grid (weighted toward center face oval)
  const G1 = 12;
  const cell1 = S / G1;
  for (let gy = 0; gy < G1; gy++) {
    for (let gx = 0; gx < G1; gx++) {
      let acc = 0;
      let cnt = 0;
      const y0 = Math.floor(gy * cell1);
      const y1 = Math.min(S, Math.ceil((gy + 1) * cell1));
      const x0 = Math.floor(gx * cell1);
      const x1 = Math.min(S, Math.ceil((gx + 1) * cell1));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          acc += normGray[y * S + x];
          cnt++;
        }
      }
      // Subtle oval radial weight so background corners contribute less
      const dx = (gx + 0.5) / G1 - 0.5;
      const dy = (gy + 0.5) / G1 - 0.5;
      const dist = Math.sqrt((dx * dx) / 0.22 + (dy * dy) / 0.28);
      const w = dist <= 1 ? 1.0 : Math.max(0.15, 1 - (dist - 1) * 0.9);
      features.push((acc / Math.max(1, cnt)) * w);
    }
  }

  // 2. 8x8 horizontal & vertical edge-gradient grid (strong facial structure signature)
  const G2 = 8;
  const cell2 = S / G2;
  for (let gy = 0; gy < G2; gy++) {
    for (let gx = 0; gx < G2; gx++) {
      let gxAcc = 0;
      let gyAcc = 0;
      let cnt = 0;
      const y0 = Math.max(1, Math.floor(gy * cell2));
      const y1 = Math.min(S - 1, Math.ceil((gy + 1) * cell2));
      const x0 = Math.max(1, Math.floor(gx * cell2));
      const x1 = Math.min(S - 1, Math.ceil((gx + 1) * cell2));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          gxAcc += normGray[y * S + (x + 1)] - normGray[y * S + (x - 1)];
          gyAcc += normGray[(y + 1) * S + x] - normGray[(y - 1) * S + x];
          cnt++;
        }
      }
      const scale = 0.85 / Math.max(1, cnt);
      features.push(gxAcc * scale);
      features.push(gyAcc * scale);
    }
  }

  return {
    ok: true,
    brightness: mean,
    contrast: std,
    vector: l2Normalize(features),
  };
}

/** Threshold calibrated for on-device indoor/daylight matching */
export const FACE_MATCH_THRESHOLD = 0.78;
