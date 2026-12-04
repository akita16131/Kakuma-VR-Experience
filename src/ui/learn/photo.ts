/**
 * Evidence photos are shrunk on the phone before they are stored: longest side 960 px, JPEG ~0.7.
 * A typical photo becomes 60–150 kB, so a learner's whole portfolio stays small enough to sync over
 * a weak connection and to fit in a backup file.
 */
export const MAX_SIDE = 960;

export async function shrinkPhoto(file: Blob, maxSide = MAX_SIDE, quality = 0.7): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('not an image'));
      i.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
