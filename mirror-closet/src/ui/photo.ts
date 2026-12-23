/** Shrinks a photo for storage and reads the garment color from its middle. */
export async function readPhoto(file: File): Promise<{ photo: string; color: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 420 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    const w = Math.max(1, Math.floor(c.width * 0.3));
    const h = Math.max(1, Math.floor(c.height * 0.3));
    const px = x.getImageData(Math.floor(c.width * 0.35), Math.floor(c.height * 0.35), w, h).data;
    // The median ignores buttons, prints and stray highlights.
    const median = [0, 1, 2].map((ch) => {
      const v: number[] = [];
      for (let i = ch; i < px.length; i += 4) v.push(px[i]);
      return v.sort((a, b) => a - b)[v.length >> 1];
    });
    return {
      photo: c.toDataURL('image/jpeg', 0.75),
      color: '#' + median.map((v) => v.toString(16).padStart(2, '0')).join(''),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
