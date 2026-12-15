/** Words under a clip: the tags in them, and adding one without writing it twice. */

export const CAPTION_MAX = 2000;
/** Letters, digits and underscores of any script, with the marks Thai writes above and below its letters. */
const TAG = /#[\p{L}\p{M}\p{N}_]+/gu;

export interface CaptionPart { text: string; tag: boolean }

export function captionParts(caption: string): CaptionPart[] {
  const parts: CaptionPart[] = [];
  let from = 0;
  for (const match of caption.matchAll(TAG)) {
    if (match.index > from) parts.push({ text: caption.slice(from, match.index), tag: false });
    parts.push({ text: match[0], tag: true });
    from = match.index + match[0].length;
  }
  if (from < caption.length) parts.push({ text: caption.slice(from), tag: false });
  return parts;
}

export const hasTag = (caption: string, tag: string): boolean =>
  captionParts(caption).some((part) => part.tag && part.text.toLowerCase() === `#${tag.toLowerCase()}`);

/** Put a tag at the end, or take it out if it is there. Unchanged if it would not fit. */
export function toggleTag(caption: string, tag: string): string {
  if (hasTag(caption, tag)) {
    return captionParts(caption)
      .filter((part) => !(part.tag && part.text.toLowerCase() === `#${tag.toLowerCase()}`))
      .map((part) => part.text).join('').replace(/ {2,}/g, ' ').trimEnd();
  }
  const next = `${caption.trimEnd()}${caption.trim() ? ' ' : ''}#${tag}`;
  return next.length > CAPTION_MAX ? caption : next;
}
