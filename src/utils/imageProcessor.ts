export async function compressImageFileToDataUrl(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; quality?: number } = {},
): Promise<string> {
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Image file must be under 12 MB.');
  }

  const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (file.type && !validTypes.includes(file.type)) {
    throw new Error('Unsupported image format. Choose a PNG, JPEG, or WEBP image.');
  }

  const maxWidth = options.maxWidth ?? 1000;
  const maxHeight = options.maxHeight ?? 1000;
  const quality = options.quality ?? 0.82;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image file.'));
    el.src = rawDataUrl;
  });

  const srcWidth = img.naturalWidth || img.width || maxWidth;
  const srcHeight = img.naturalHeight || img.height || maxHeight;
  const scale = Math.min(1, maxWidth / srcWidth, maxHeight / srcHeight);
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return rawDataUrl;
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  // Preserve PNG transparency only for reasonably small PNGs; otherwise encode compact JPEG
  if (file.type === 'image/png' && file.size < 250 * 1024) {
    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length < 400_000) return pngUrl;
  }

  return canvas.toDataURL('image/jpeg', quality);
}
