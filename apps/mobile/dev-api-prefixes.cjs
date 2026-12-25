/**
 * Every top-level path the API owns, so the dev server can hand those requests
 * over instead of answering them itself (see `metro.config.js`).
 *
 * WHY A LIST AND NOT "ANYTHING METRO DOES NOT RECOGNISE"
 *
 * That was the first attempt and it is wrong. Expo's own middleware - the files
 * under `public/`, `/_expo/loading`, the debugger UI, the fallback that returns
 * index.html - is added to the stack AFTER the hook a config can reach, so a
 * catch-all placed there shadows all of it: `/robots.txt`, `/about.html` and
 * `favicon.ico` stopped being served and went to the API, which has never heard
 * of them in development. The API's surface is finite and written down in one
 * repository; the dev server's is neither. So the API is what gets listed.
 *
 * A prefix matches itself and everything under it: `/shops` and `/shops/x/tap`,
 * not `/shopsomething`.
 *
 * FOUR PREFIXES ARE DELIBERATELY ABSENT. `server-node.ts` also answers `/`,
 * `/_expo`, `/assets`, `/media` and `/favicon.ico`, but only to serve a built
 * web export - in development those belong to the dev server and to
 * `apps/mobile/public`, and proxying them would take the app's own files away
 * from it.
 *
 * `apps/api/src/transcode-service.ts` is not represented here either. It is a
 * separate container with its own port and its own `/air4thai`, and the API
 * reaches it over the network like any other client.
 *
 * `test/dev-api-prefixes.test.ts` re-derives this from the API's source and
 * fails if a route is added without updating it. A missing prefix is not a
 * broken app, only that one path still needing the API's own port, which is
 * the thing this file exists to avoid.
 */
module.exports = [
  '/accommodation',
  '/accommodation-media',
  '/account',
  '/admin',
  '/adventure',
  '/adventures',
  '/apply',
  '/areas',
  '/auth',
  '/board',
  '/boat-desk',
  '/boats',
  '/campus',
  '/checkins',
  '/claim',
  '/community',
  '/changchang',
  '/companions',
  '/concierge',
  '/config',
  '/console',
  '/debris-reports',
  '/devices',
  '/explored',
  '/guide',
  '/health',
  '/impact',
  '/inquiries',
  '/instagram',
  '/integrations',
  '/internal',
  '/invites',
  '/listing-media',
  '/listings',
  '/me',
  '/medals',
  '/notifications',
  '/offers',
  '/party',
  '/passport',
  '/places',
  '/prices',
  '/profile',
  '/quests',
  '/reviews',
  '/route',
  '/seasons',
  '/shield',
  '/shops',
  '/sos',
  '/standing',
  '/statements',
  '/stay',
  '/stories',
  '/summon',
  '/transit',
  '/travel',
  '/trip',
  '/trip-packages',
  '/verify',
  '/visits',
  '/vouchers',
  '/wallet',
  '/wellness',
];
