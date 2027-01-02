/**
 * The escaping every console page is written through. On its own so the page
 * shell (shell.ts) and the page layout (html.ts) can both use it.
 */

/**
 * Escape text for HTML.
 *
 * Everything interpolated into a page goes through this. Quest names, review
 * notes and user ids all originate outside the console, and a review note is
 * literally free text typed by a person - exactly the shape of an injection.
 */
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * A string that is already safe HTML.
 *
 * This type is the whole escaping boundary. `html` returns one, so a nested
 * template composes instead of being escaped into visible tag soup - which is
 * exactly what happened the first time the photo gallery rendered. Anything
 * that is NOT a Raw is treated as untrusted text, so the default is safe and
 * the unsafe path has to be spelled out.
 */
export class Raw {
  readonly value: string;
  constructor(value: string) {
    this.value = value;
  }
  toString(): string {
    return this.value;
  }
}

/**
 * Mark a string as already-safe HTML.
 * Only ever call this on markup this codebase produced. Never on input.
 */
export const raw = (value: string): Raw => new Raw(value);

/** Render one interpolated value. Raw passes through; arrays recurse. */
function renderValue(v: unknown): string {
  if (v instanceof Raw) return v.value;
  if (Array.isArray(v)) return v.map(renderValue).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

/** Tagged template that escapes every interpolation by default. */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0] ?? '';
  for (let i = 0; i < values.length; i += 1) {
    out += renderValue(values[i]) + (strings[i + 1] ?? '');
  }
  return new Raw(out);
}
