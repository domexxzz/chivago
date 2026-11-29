# 81 — The market asks who you are

MarketVerse is a separate product in a separate repository
(`github.com/domexxzz/MarketVerse`): a 3D market you walk through, with its own
Worker, its own D1 database and its own back-office accounts.

It has **no users table and no sign-in for buyers**, on purpose. The browser
standing in that market already holds a ChivaGo device key, so the market asks
this side who that is and keeps **the returned user id and nothing else** — no
name, no email, no phone. Loyalty points can then follow one person across both
products, which is a commitment in the grant proposal, without the market ever
holding a person's details. What is never held cannot leak.

This document is the ChivaGo half: one route, one secret. After it, the market
needs nothing further from this repository.

## The route

```
POST /internal/identity
     x-market-secret: <CHIVAGO_MARKET_SECRET>
     content-type: application/json

     { "deviceKey": "chv_..." }
```

```
200  { "userId": "u_AbC..." }    a key this side knows
200  { "userId": null }          anything else about the key
403  { "ok": false, ... }        not the market
429  { "ok": false, ... }        too many lookups from this address
```

`apps/api/src/server.ts` holds the handler; `apps/api/src/market-identity.ts`
holds the secret check and the body parsing;
`apps/api/src/market-identity-routes.test.ts` holds the tests.

**The answer is NOT in this API's `{ ok, data }` envelope**, and that is
deliberate. The caller — `server/identity.ts` in the market, written and
deployed before this existed — reads `userId` at the top level of the body, and
treats anything that is not a non-empty string as "unknown". An envelope here
would read as "nobody is signed in" to a caller nobody is going to change. It
is the one route in this API that answers a bare object, and it carries exactly
one field.

Three properties the tests exist to keep:

- **One field.** A reviewer checking the privacy claim looks at this body
  first. The test asserts the key list is exactly `['userId']` and that the
  user's display name is nowhere in it.
- **An unknown key is a negative answer, not an error.** Missing, malformed,
  revoked and never-issued all answer `200` with `null`. A `400` on one and a
  `200` on another would be a way to ask "does this key exist?" without
  holding it.
- **Missing and wrong secrets are one refusal.** Both return the same `403`
  with the same body, after the same constant-time comparison — an unarmed
  deployment must not be measurably faster than an armed one, and the answer
  never says which it was. See the note on `UNARMED` in `market-identity.ts`.

The key itself is resolved by `resolveDevice` in `account-service.ts`, the same
lookup every authenticated request in this API already makes, so a revoked
device and a disabled account stop being an identity here the moment they stop
being one everywhere else.

Rate limited at **240 lookups a minute per calling address**, using the
limiter this API already has (`concierge-rate-limit.ts`), keyed on the caller's
address and applied *before* the secret is checked so that a guesser works
against a ceiling rather than against the clock. The market caches a positive
answer for sixty seconds per device key, so 240 is 240 distinct people a minute
arriving from one POP, not 240 page loads. Like every other limiter in this
API, it is a Map in the isolate's memory: a nuisance, not a wall. A ceiling
that survives a restart belongs at Cloudflare, in front of the Worker.

## The secret

**`CHIVAGO_MARKET_SECRET`** — shared with MarketVerse and nothing else.

```sh
# 32 random characters, minimum 24 (MIN_MARKET_SECRET_LENGTH)
pnpm --filter @chivago/api wrangler secret put CHIVAGO_MARKET_SECRET
```

Never in `wrangler.jsonc`: anything written there is in the repository for
ever. Move it with a pipe, from a file into `wrangler secret put`, and log only
its length — handoff section 2.

Shorter than 24 characters and the route refuses everybody and says so in the
log (by length, never by value). There is no throttle tight enough to make a
six-character secret a door rather than a doorway, so the length is the lock.

Until it is set, **every caller in the market is anonymous**. That is the safe
direction: the market's own `userFor` fails closed for the same reason, because
a misconfiguration that quietly made everybody a signed-in stranger is the
failure nothing on screen would look wrong for.

## The other side

On the MarketVerse Worker, set the same secret as `CHIVAGO_IDENTITY_SECRET`,
and the endpoint as:

```
CHIVAGO_IDENTITY_URL = https://chivargo.com/internal/identity
```

That is the production address — the Worker serves `chivargo.com` as a custom
domain (see `apps/api/wrangler.jsonc`). Against a laptop it is
`http://localhost:8787/internal/identity`.
