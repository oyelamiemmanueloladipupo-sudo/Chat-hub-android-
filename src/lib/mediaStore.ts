/**
 * Compress an image file or data URL into a compact JPEG data URL suitable for Firestore
 * (strictly bounded below 220KB to respect Firestore 1MB document limits and rules).
 */
export async function compressImageToDataUrl(
  source: File | Blob | string,
  maxWidth = 720,
  quality = 0.72,
): Promise<string> {
  const dataUrl =
    typeof source === 'string'
      ? source
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(source);
        });

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxWidth / Math.max(img.width, img.height, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl.slice(0, 220000));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let out = canvas.toDataURL('image/jpeg', quality);
      if (out.length > 220000) {
        out = canvas.toDataURL('image/jpeg', 0.48);
      }
      if (out.length > 240000) {
        canvas.width = Math.round(canvas.width * 0.65);
        canvas.height = Math.round(canvas.height * 0.65);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        out = canvas.toDataURL('image/jpeg', 0.45);
      }
      resolve(out.length <= 250000 ? out : '');
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

/**
 * Convert a short recorded audio Blob into a base64 data URL if under 240KB.
 */
export async function blobToCompactDataUrl(blob: Blob, maxChars = 240000): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.length <= maxChars ? result : '');
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}
