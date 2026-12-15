/**
 * The upright picture that stands for somebody else's clip in a story: its
 * cover, who made it, where it is, and where to watch it.
 */

import { mediaUri, type CommunityPost } from '../api/client.ts';
import { t } from '../i18n/locale.ts';

interface Size { width: number; height: number }

const CARD: Size = { width: 1080, height: 1920 };
const QUALITY = 0.9;
const INK = '#04141C';
const SIDE = 84;
/** Both apps lay their own buttons over the top 250 and the bottom 340, so nothing to read goes there. */
const LOWEST_WORD = 1560;
/** Taller than this and the picture fills the card, losing a little at its sides. Wider, and it is shown whole. */
const UPRIGHT = 1.45;

/** Where a picture of this size goes on the card. */
export function pictureBox(picture: Size, card: Size = CARD): { x: number; y: number; width: number; height: number } {
  const upright = picture.height / picture.width >= UPRIGHT;
  const scale = upright
    ? Math.max(card.width / picture.width, card.height / picture.height)
    : card.width / picture.width;
  const width = Math.round(picture.width * scale);
  const height = Math.round(picture.height * scale);
  return { x: Math.round((card.width - width) / 2), y: Math.round((card.height - height) / 2), width, height };
}

async function loadPicture(path: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const answer = await fetch(mediaUri(path), { signal });
  if (!answer.ok) throw new Error(`the cover could not be read (${answer.status})`);
  // Through an address of our own, or the canvas will not give the finished card back.
  const address = URL.createObjectURL(await answer.blob());
  try {
    const picture = new Image();
    picture.src = address;
    await picture.decode();
    return picture;
  } finally {
    URL.revokeObjectURL(address);
  }
}

function canvasOf({ width, height }: Size): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('this browser has no canvas to draw on');
  return { canvas, pen };
}

/** The words, or as many of them as fit. */
function fitted(pen: CanvasRenderingContext2D, words: string, room: number): string {
  if (pen.measureText(words).width <= room) return words;
  let kept = [...words];
  while (kept.length > 1 && pen.measureText(`${kept.join('')}…`).width > room) kept = kept.slice(0, -1);
  return `${kept.join('')}…`;
}

const face = (size: number, weight: 'Bold' | 'Medium') => {
  const family = weight === 'Bold' ? 'NotoSansThai_700Bold' : 'NotoSansThai_500Medium';
  return `${weight === 'Bold' ? 700 : 500} ${size}px ${family}, system-ui, sans-serif`;
};

/**
 * The card is drawn with the app's own letters. A canvas does not fetch a face
 * the page has not used yet, it draws in another one, so both are asked for by
 * name. A face that will not load leaves the card in the phone's own.
 */
async function loadLetters(clip: CommunityPost): Promise<void> {
  const words = `${clip.author.displayName}${clip.place ? t(clip.place.name) : ''}`;
  await Promise.allSettled([document.fonts?.load(face(68, 'Bold'), words), document.fonts?.load(face(44, 'Medium'), words)]);
}

function drawPicture(pen: CanvasRenderingContext2D, picture: HTMLImageElement): void {
  const box = pictureBox({ width: picture.naturalWidth, height: picture.naturalHeight });
  if (box.height < CARD.height) {
    // The same picture behind itself, out of focus. Through a tiny canvas and back, since Safari's has no blur.
    const small = canvasOf({ width: 18, height: 32 });
    const cover = Math.max(18 / picture.naturalWidth, 32 / picture.naturalHeight);
    const [w, h] = [picture.naturalWidth * cover, picture.naturalHeight * cover];
    small.pen.drawImage(picture, (18 - w) / 2, (32 - h) / 2, w, h);
    pen.globalAlpha = 0.55;
    pen.drawImage(small.canvas, 0, 0, CARD.width, CARD.height);
    pen.globalAlpha = 1;
  }
  pen.drawImage(picture, box.x, box.y, box.width, box.height);
}

function drawShade(pen: CanvasRenderingContext2D): void {
  const shade = pen.createLinearGradient(0, 1020, 0, CARD.height);
  shade.addColorStop(0, 'rgba(4,20,28,0)');
  shade.addColorStop(0.55, 'rgba(4,20,28,0.82)');
  shade.addColorStop(1, 'rgba(4,20,28,0.94)');
  pen.fillStyle = shade;
  pen.fillRect(0, 1020, CARD.width, CARD.height - 1020);
}

function drawPlay(pen: CanvasRenderingContext2D): void {
  const [x, y, r] = [CARD.width / 2, CARD.height * 0.44, 92];
  pen.fillStyle = 'rgba(4,20,28,0.5)';
  pen.beginPath();
  pen.arc(x, y, r, 0, Math.PI * 2);
  pen.fill();
  pen.fillStyle = '#FFFFFF';
  pen.beginPath();
  pen.moveTo(x - 26, y - 42);
  pen.lineTo(x + 46, y);
  pen.lineTo(x - 26, y + 42);
  pen.closePath();
  pen.fill();
}

function drawWords(pen: CanvasRenderingContext2D, clip: CommunityPost): void {
  const room = CARD.width - SIDE * 2;
  pen.textBaseline = 'alphabetic';
  pen.fillStyle = '#9BE7FF';
  pen.font = face(40, 'Medium');
  pen.fillText(fitted(pen, t({ en: 'Watch it at chivargo.com', th: 'ดูคลิปเต็มที่ chivargo.com', zh: '在 chivargo.com 观看' }), room), SIDE, LOWEST_WORD);
  pen.fillStyle = '#FFFFFF';
  if (clip.place) {
    pen.font = face(44, 'Medium');
    pen.fillText(fitted(pen, t(clip.place.name), room), SIDE, LOWEST_WORD - 76);
  }
  pen.font = face(68, 'Bold');
  pen.fillText(fitted(pen, clip.author.displayName, room), SIDE, LOWEST_WORD - (clip.place ? 162 : 88));
}

export async function drawCard(clip: CommunityPost, signal: AbortSignal): Promise<Blob> {
  const { canvas, pen } = canvasOf(CARD);
  const cover = clip.media?.kind === 'image' ? clip.media.url : clip.media?.cover;
  const picture = cover ? await loadPicture(cover, signal) : null;
  await loadLetters(clip);
  pen.fillStyle = INK;
  pen.fillRect(0, 0, CARD.width, CARD.height);
  if (picture) drawPicture(pen, picture);
  drawShade(pen);
  if (clip.media?.kind === 'video') drawPlay(pen);
  drawWords(pen, clip);
  return new Promise((done, failed) => {
    canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error('the card could not be saved'))), 'image/jpeg', QUALITY);
  });
}
