/**
 * The PromptPay code a boat shows, so a traveller's bank app can pay it.
 *
 * THE MONEY NEVER PASSES THROUGH THIS APP. The code is built from the boat's
 * own PromptPay id: scanning it pays the boat directly, bank to bank, and the
 * app learns nothing about whether it happened. That is why the seller still
 * confirms every booking by hand (boat-desk.ts) - "the traveller scanned" is
 * not "the boat was paid".
 *
 * The format is the Thai QR Payment standard (EMVCo merchant-presented, with
 * PromptPay's application id A000000677010111). It is checked against the
 * published examples of the promptpay-qr library in promptpay.test.ts.
 */

const PROMPTPAY_AID = 'A000000677010111';

/** One tag-length-value field. The length is two digits, as the standard says. */
const field = (tag: string, value: string): string => `${tag}${String(value.length).padStart(2, '0')}${value}`;

/** Digits only: what a person typed, with the dashes and spaces taken out. */
export const normalisePromptPayId = (raw: string): string => raw.replace(/[^0-9]/g, '');

/**
 * A Thai mobile number (ten digits, starting 0) or a thirteen-digit national
 * or tax id. Nothing else is offered: e-wallet ids are fifteen digits, and a
 * boat that gives one is asked again rather than having it guessed at.
 */
export function isPromptPayId(raw: string): boolean {
  const digits = normalisePromptPayId(raw);
  return /^0\d{9}$/.test(digits) || /^\d{13}$/.test(digits);
}

/** CRC-16/CCITT-FALSE, upper-case hex, four digits. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * The text to draw as a QR code.
 *
 * With an amount it is a one-time code (point of initiation 12), so the bank
 * app opens with the fare already filled in; without one it is the boat's
 * standing code (11) and the traveller types the amount.
 */
export function promptPayPayload(id: string, amountThb?: number): string {
  if (!isPromptPayId(id)) throw new Error('Not a PromptPay id');
  if (amountThb !== undefined && (!Number.isFinite(amountThb) || amountThb < 0)) {
    throw new Error('Not an amount');
  }

  const digits = normalisePromptPayId(id);
  const who = digits.length === 13
    ? field('02', digits)
    // A phone number is written as 0066 and the number without its leading 0.
    : field('01', `0066${digits.slice(1)}`.padStart(13, '0'));

  const body = [
    field('00', '01'),
    field('01', amountThb === undefined ? '11' : '12'),
    field('29', field('00', PROMPTPAY_AID) + who),
    field('58', 'TH'),
    field('53', '764'),
    amountThb === undefined ? '' : field('54', amountThb.toFixed(2)),
  ].join('');

  const withCrcTag = `${body}6304`;
  return withCrcTag + crc16(withCrcTag);
}
