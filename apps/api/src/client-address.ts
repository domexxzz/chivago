/**
 * Whose connection a request came over. Every limit counted per address goes
 * through here: signing in, opening an account, applying to list a business,
 * taps on a Local Picks card, the market's lookups.
 *
 * CLOUDFLARE'S OWN HEADER FIRST. Cloudflare sets `cf-connecting-ip` itself,
 * and adds to the END of whatever `x-forwarded-for` arrived with, so on the
 * live site only the first of the two is an address the caller did not write.
 * A server with no Cloudflare in front cannot tell either way: put nothing
 * there that a limit has to protect.
 */
export function clientAddress(c: { req: { header: (name: string) => string | undefined } }): string {
  return network(
    c.req.header('cf-connecting-ip')?.trim()
    || c.req.header('x-forwarded-for')?.split(',')[0]!.trim()
    || c.req.header('x-real-ip')
    || 'local',
  );
}

/**
 * An IPv6 connection is handed a whole /64, so the first four groups say who
 * it is and the other four are the caller's to change. Anything else, and an
 * IPv4 address written inside an IPv6 one, is returned as it came.
 */
function network(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address;
  const [head = '', tail] = address.toLowerCase().split('::');
  const left = head.split(':').filter(Boolean);
  const right = (tail ?? '').split(':').filter(Boolean);
  const zeros = Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':');
}
