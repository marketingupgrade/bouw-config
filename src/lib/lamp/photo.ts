// Turning an uploaded photo into a canvas. Same approach as MockupPanel: read the file
// as a data URL and redraw it on a canvas. createImageBitmap is tried first because it
// honours EXIF rotation and needs no <img> at all.

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

type Decoded = ImageBitmap | HTMLImageElement;

async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* older Safari rejects the options object */
    }
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through to FileReader */
    }
  }
  return loadImage(await readAsDataUrl(file));
}

export class NotAnImageError extends Error {}

/** Decode an image file and downscale it so its long edge is at most `max` px. */
export async function fileToCanvas(file: Blob, max = 2400): Promise<HTMLCanvasElement> {
  if (file.type && !file.type.startsWith("image/")) throw new NotAnImageError();
  const img = await decode(file);
  const w = "naturalWidth" in img ? img.naturalWidth : img.width;
  const h = "naturalHeight" in img ? img.naturalHeight : img.height;
  if (!w || !h) throw new Error("empty image");
  const s = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * s);
  canvas.height = Math.round(h * s);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  if ("close" in img) img.close();
  return canvas;
}

/** JPEG data URL of a canvas, downscaled for upload to the AI route. */
export function canvasToJpeg(source: HTMLCanvasElement, max = 1280, quality = 0.9): string {
  const s = Math.min(1, max / Math.max(source.width, source.height));
  const c = document.createElement("canvas");
  c.width = Math.round(source.width * s);
  c.height = Math.round(source.height * s);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}
