const MAX_WIDTH = 1280;
const JPEG_QUALITY = 0.82;

/**
 * Compresses an uploaded screenshot File using an offscreen <canvas>
 * capped at 1280px max width (preserving aspect ratio) and exported as JPEG (0.82).
 */
export async function compressProofImage(file: File): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Selected file is not a valid image.'));
      image.src = objectUrl;
    });

    let { width, height } = img;
    if (width > MAX_WIDTH) {
      const ratio = MAX_WIDTH / width;
      width = MAX_WIDTH;
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas 2D context is unavailable.');
    }

    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', JPEG_QUALITY);
    });

    if (!blob) {
      throw new Error('Failed to compress image screenshot.');
    }
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compresses an uploaded image File into a crisp JPEG data URL
 * for local offline fallback storage.
 */
export async function compressProofImageToDataUrl(file: File): Promise<string> {
  const blob = await compressProofImage(file);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not convert compressed image.'));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}
