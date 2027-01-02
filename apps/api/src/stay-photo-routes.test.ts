import { strict as assert } from 'node:assert';
import { test } from 'node:test';

/**
 * PUTTING UP A PHOTOGRAPH, OVER THE WIRE.
 *
 * `stay-setup.test.ts` proves the rules. This proves the things only the
 * real route shows, and BOTH of the bugs it pins were found by sending a
 * file, not by a test:
 *
 *   - A PDF came back as "Something went wrong on our side", because
 *     `sniff` throws `UnsupportedUpload` and nothing in the stay routes
 *     knew that class. The refusal was right; the words blamed us.
 *   - A nine-megabyte photo was refused with "under 9 MB", because the
 *     bound passed to `boundedForm` is 8 MB plus the form's own overhead
 *     and `BodyTooLarge` writes back the number it was handed. A limit
 *     that is not the limit is worse than no number at all.
 *
 * Both are invisible to a unit test, which sees only that something threw.
 */

delete process.env.CHIVAGO_OPEN_IDENTITY;
process.env.CHIVAGO_DB = ':memory:';
const { app } = await import('./server-node.ts');

const parse = async (res: Response): Promise<any> => res.json();

/* One account for the file, registered once: the email is taken after that. */
let signedIn: Record<string, string> | null = null;

const owner = async () => {
  if (signedIn) return signedIn;
  const res = await app.request('/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Stay Owner', email: 'stayphoto@example.com', phone: '0820000777',
      password: 'password123', accountType: 'operator', businessName: 'ที่พักทดสอบ',
    }),
  });
  const body = await parse(res);
  assert.equal(res.status, 200, JSON.stringify(body));
  signedIn = { 'x-chivago-device-key': body.data.deviceKey as string };
  return signedIn;
};

const send = (path: string, headers: Record<string, string>, file: Blob, name: string) => {
  const form = new FormData();
  form.append('photo', file, name);
  return app.request(path, { method: 'POST', headers, body: form });
};

const JPEG = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], { type: 'image/jpeg' });

test('a photograph goes up, and is then served on the address it was given', async () => {
  const key = await owner();
  /* An owner with no property yet is told to open one, not crashed at. */
  const early = await parse(await send('/stay/photos/property', key, JPEG(), 'a.jpg'));
  assert.equal(early.code, 'NO_STAY_YET', JSON.stringify(early));

  const service = await import('./accommodation-service.ts');
  const { db } = await import('./server-node.ts');
  const hostId = (db.prepare('SELECT host_id h FROM user_accounts WHERE host_id IS NOT NULL').get() as any)?.h
    ?? (await import('./stay-desk-service.ts')).stayHostFor(
      db, (db.prepare('SELECT id FROM user_accounts').get() as any).id,
    );
  service.createProperty(db, hostId, {
    nameTh: 'ที่พักทดสอบ', nameEn: 'Test Stay', propertyType: 'resort',
    descriptionTh: 'คำอธิบายที่ยาวพอจะผ่านการตรวจของระบบ', descriptionEn: 'A description long enough to pass.',
  });

  const up = await parse(await send('/stay/photos/property', key, JPEG(), 'a.jpg'));
  assert.ok(up.ok, JSON.stringify(up));
  const url = up.data.property[0].url as string;
  assert.match(url, /^\/accommodation-media\/[0-9a-f-]{36}\.jpg$/);

  const served = await app.request(url);
  assert.equal(served.status, 200, 'the address it handed back actually serves the file');
  assert.equal(served.headers.get('content-type'), 'image/jpeg');
});

/*
  WHOSE FAULT THE REFUSAL SAYS IT IS. "Something went wrong on our side"
  tells an owner to wait and try again, which will never work, instead of
  telling them to pick a different file, which will.
*/
test('A FILE THAT IS NOT A PHOTOGRAPH IS A REFUSAL, NOT A CRASH', async () => {
  const key = await owner();
  const bad = new Blob([new TextEncoder().encode('<?php echo 1; ?>')], { type: 'image/jpeg' });

  const body = await parse(await send('/stay/photos/property', key, bad, 'shell.jpg'));

  assert.equal(body.ok, false);
  assert.notEqual(body.code, 'INTERNAL', 'a bad file is the file\u2019s problem, not ours');
  assert.equal(body.code, 'INVALID_PHOTO', JSON.stringify(body));
});

/*
  The number in the refusal has to be the number in the rule.

  Sent the way a phone sends it: with the size DECLARED, which both mobile
  runtimes and every browser do for a form body. `boundedForm` refuses on
  the declaration before it reads a byte, so this is the path a real
  oversized photo takes, and it costs the server nothing.

  (A body that lies about its size is cut while being read instead. That
  path is not exercised here: cancelling the read leaves the sender's
  stream rejecting after the request is over - pre-existing behaviour of
  `boundedForm`, shared by every upload route in this server, and not
  something this work changed or fixes.)
*/
test('AN OVERSIZED PHOTO IS REFUSED, AND NO OTHER LIMIT IS NAMED', async () => {
  const key = await owner();

  const res = await app.request('/stay/photos/property', {
    method: 'POST',
    headers: {
      ...key,
      'content-type': 'multipart/form-data; boundary=x',
      'content-length': String(9 * 1024 * 1024),
    },
    body: '--x--',
  });
  const body = await parse(res);

  assert.equal(body.code, 'PHOTO_TOO_BIG', JSON.stringify(body));
  assert.match(body.error, /8 MB/);
  assert.doesNotMatch(body.error, /9 MB/, 'the bound includes form overhead; the owner\u2019s limit is 8');
});

test('a request with no file at all is told so', async () => {
  const key = await owner();

  const body = await parse(await app.request('/stay/photos/property', {
    method: 'POST', headers: key, body: new FormData(),
  }));

  assert.equal(body.code, 'PHOTO_REQUIRED', JSON.stringify(body));
});
