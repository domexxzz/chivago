import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { clientAddress } from './client-address.ts';

const from = (headers: Record<string, string>) => clientAddress({ req: { header: (name) => headers[name] } });

test('the address Cloudflare saw wins over every other header', () => {
  assert.equal(from({ 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1, 203.0.113.7', 'x-real-ip': '198.51.100.2' }), '203.0.113.7');
});

test('without Cloudflare it is the first hop, then x-real-ip, then one shared bucket', () => {
  assert.equal(from({ 'x-forwarded-for': ' 198.51.100.1 , 10.0.0.1', 'x-real-ip': '198.51.100.2' }), '198.51.100.1');
  assert.equal(from({ 'x-real-ip': '198.51.100.2' }), '198.51.100.2');
  assert.equal(from({}), 'local');
});

test('an empty header is no address', () => {
  assert.equal(from({ 'cf-connecting-ip': ' ', 'x-forwarded-for': '', 'x-real-ip': '198.51.100.2' }), '198.51.100.2');
});

test('an IPv6 caller is its network, since the rest of the address is theirs to pick', () => {
  const home = '2001:db8:1:2';
  for (const address of ['2001:db8:1:2::1', '2001:DB8:1:2:aaaa:bbbb:cccc:dddd', '2001:0db8:0001:0002:0:0:0:9']) {
    assert.equal(from({ 'cf-connecting-ip': address }), home);
  }
  assert.equal(from({ 'cf-connecting-ip': '2001:db8:1:3::1' }), '2001:db8:1:3', 'next door is somebody else');
  assert.equal(from({ 'cf-connecting-ip': '2001:db8::1' }), '2001:db8:0:0');
  assert.equal(from({ 'x-forwarded-for': '::ffff:198.51.100.1' }), '::ffff:198.51.100.1', 'an IPv4 address written the long way stays whole');
});
