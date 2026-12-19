import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { crc16, isPromptPayId, normalisePromptPayId, promptPayPayload } from './promptpay.ts';

describe('the PromptPay code a boat shows', () => {
  test('the checksum is CRC-16/CCITT-FALSE, the one the Thai QR standard names', () => {
    // The check value every CRC catalogue gives for this variant.
    assert.equal(crc16('123456789'), '29B1');
  });

  test('a phone number with no amount is the boat\'s standing code', () => {
    const payload = promptPayPayload('0812345678');
    const body = '00020101021129370016A000000677010111011300668123456785802TH53037646304';
    assert.equal(payload.slice(0, -4), body, 'point of initiation 11, the number as 0066 and no leading 0, no amount');
    assert.equal(payload.slice(-4), crc16(body));
  });

  /*
    The published example of the widely used promptpay-qr library, which
    banks' apps have read for years. If it moves, a traveller's bank app is
    reading something it was never tested on.
  */

  test('a phone number with an amount, which makes it a one-time code', () => {
    assert.equal(
      promptPayPayload('000-000-0000', 4.22),
      '00020101021229370016A000000677010111011300660000000005802TH530376454044.226304E469',
    );
  });

  test('a thirteen-digit national or tax id goes in its own field', () => {
    const payload = promptPayPayload('1234567890123', 100);
    assert.ok(payload.includes('02131234567890123'), payload);
    assert.ok(payload.includes('5406100.00'), 'whole baht are written with two decimals');
  });

  test('only a mobile number or a thirteen-digit id is a PromptPay id', () => {
    for (const ok of ['0812345678', '081-234-5678', '1234567890123']) assert.equal(isPromptPayId(ok), true, ok);
    for (const bad of ['', '12345', '1812345678', '08123456789', 'abc', '123456789012']) {
      assert.equal(isPromptPayId(bad), false, bad);
    }
    assert.equal(normalisePromptPayId(' 081-234 5678 '), '0812345678');
  });

  test('a code for something that is not a PromptPay id is refused, never guessed at', () => {
    assert.throws(() => promptPayPayload('12345'));
    assert.throws(() => promptPayPayload('0812345678', -1));
    assert.throws(() => promptPayPayload('0812345678', Number.NaN));
  });
});
