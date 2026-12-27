import type { Mark } from "./view";

const LONGEST_SIDE = 1568;
const QUALITY = 0.86;
const PHOTO_TYPE = "image/jpeg";
const MARK_SHARE = 0.03;
const SMALLEST_MARK = 14;
const MARK_COLOUR = "#d4541d";
const UNREADABLE = "This photo could not be opened. Try another one.";

export function fitted(width: number, height: number, longest = LONGEST_SIDE) {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function readPicture(source: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(source);
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    return picture;
  } catch {
    throw new Error(UNREADABLE);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function redraw(source: Blob, decorate?: (pen: CanvasRenderingContext2D, width: number, height: number) => void): Promise<Blob> {
  const picture = await readPicture(source);
  const { width, height } = fitted(picture.naturalWidth, picture.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  if (!pen) {
    throw new Error(UNREADABLE);
  }
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, width, height);
  pen.drawImage(picture, 0, 0, width, height);
  decorate?.(pen, width, height);
  return new Promise((done, failed) =>
    canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error(UNREADABLE))), PHOTO_TYPE, QUALITY),
  );
}

export const shrink = (file: Blob) => redraw(file);

export async function withMark(url: string, { x, y }: Mark): Promise<Blob> {
  const original = await (await fetch(url)).blob();
  return redraw(original, (pen, width, height) => {
    const radius = Math.max(SMALLEST_MARK, width * MARK_SHARE);
    pen.beginPath();
    pen.arc(x * width, y * height, radius, 0, 2 * Math.PI);
    pen.lineWidth = radius / 2;
    pen.strokeStyle = "#ffffff";
    pen.stroke();
    pen.lineWidth = radius / 4;
    pen.strokeStyle = MARK_COLOUR;
    pen.stroke();
  });
}
