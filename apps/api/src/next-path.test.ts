import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { nextFrom } from './next-path.ts';

const HOME = 'https://chivargo.com';

test('a page of this app is kept, with its query', () => {
  for (const path of ['/', '/?connect=instagram', '/th/', '/?clip=abc&x=1']) assert.equal(nextFrom(path), path);
});

test('nothing that a browser would read as another site gets through', () => {
  for (const raw of [
    undefined, null, 42, '', 'evil.example', 'https://evil.example', '//evil.example', '///evil.example',
    '/\\evil.example', '\\\\evil.example', '/\t/evil.example', '/\n\\evil.example', '/.//evil.example', '/x/..//evil.example', '//',
    'javascript:alert(1)',
  ]) {
    const next = nextFrom(raw);
    assert.equal(new URL(`${next}#google=ok.code`, HOME).origin, HOME, JSON.stringify(raw));
    assert.equal(next, '/', JSON.stringify(raw));
  }
});

test('a fragment is dropped, because the answer is written there', () => {
  assert.equal(nextFrom('/?a=1#line=ok.stolen'), '/?a=1');
});
