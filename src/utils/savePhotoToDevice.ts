/**
 * Saves an image Blob, File, or URL/data-URL string to the user's device.
 * Uses the native Web Share API (`files: [file]`) on mobile browsers that support
 * saving directly to Photos/Gallery, with an <a download> fallback.
 */
export async function savePhotoToDevice(
  imageSource: Blob | File | string,
  filename: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  let blob: Blob;
  if (imageSource instanceof Blob) {
    blob = imageSource;
  } else {
    const response = await fetch(imageSource);
    blob = await response.blob();
  }

  const jpegBlob =
    blob.type === 'image/jpeg' ? blob : new Blob([blob], { type: 'image/jpeg' });
  const file = new File([jpegBlob], filename, { type: 'image/jpeg' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: 'CinephileAtlas Shot',
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to direct file download if share sheet fails technically
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  return 'downloaded';
}
