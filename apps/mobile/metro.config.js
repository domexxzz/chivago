/**
 * Metro config for the pnpm monorepo.
 *
 * Two things Metro does not do by default and this app needs:
 *  1. Watch the workspace root, so edits to @chivago/core and @chivago/tokens
 *     trigger a rebuild instead of silently serving a stale bundle.
 *  2. Resolve pnpm's symlinked node_modules, which are not hoisted.
 *
 * The shared packages ship raw TypeScript (`main: src/index.ts`) rather than a
 * build artifact - one fewer build step, and Metro transpiles them anyway.
 */

const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// pnpm symlinks every dependency; without this Metro follows the link to a
// real path outside the project and then refuses to serve it.
config.resolver.unstable_enableSymlinks = true;

// Hierarchical lookup MUST stay on for pnpm. Expo's monorepo guide disables it,
// but that guide assumes npm/yarn hoisting: with pnpm, a package's own
// dependencies live under .pnpm/<pkg>/node_modules and Metro only reaches them
// by walking up from the module's real path. Disabling it here fails to resolve
// expo-modules-core and @babel/runtime.
config.resolver.disableHierarchicalLookup = false;

/*
  `.wasm` AS AN ASSET, which Metro does not recognise on its own.

  expo-sqlite 16 (SDK 54) builds its web driver on wa-sqlite and reaches it
  with a static `import wasmModule from './wa-sqlite/wa-sqlite.wasm'`. Metro
  resolves only extensions it knows, so the web export died on a file that was
  sitting right there:

    Unable to resolve module ./wa-sqlite/wa-sqlite.wasm ... None of these files
    exist: .../web/wa-sqlite/wa-sqlite.wasm

  expo-sqlite 15 loaded its wasm at runtime instead, which is why SDK 52 never
  needed this.

  NOTE THIS IS DEAD CODE ON WEB. `src/offline/storage.ts` chooses its adapter at
  runtime and a browser gets `storage-web.ts` (IndexedDB); expo-sqlite is only
  ever used on a device. But both branches are `import()`ed, so Metro still has
  to RESOLVE the native one for web. The 604K wasm is therefore emitted as an
  asset nobody requests - it costs deploy size, not a single byte of anyone's
  data plan.
*/
config.resolver.assetExts.push('wasm');

/*
  ONE ADDRESS IN DEVELOPMENT: http://localhost:8081.

  The API answers on its own port and the host console is a page the API
  renders, so opening the console used to mean knowing a second port and typing
  http://localhost:8787/console - a number nobody should have to carry around,
  and one that is wrong the moment PORT is set to anything else.

  So the dev server forwards the API's own paths to it. The app keeps every
  path of its own: the list in `dev-api-prefixes.cjs` names what the API owns
  and deliberately leaves out the five it answers only when serving a built
  export, so a bundle, an asset, a file under `public/` and the app shell are
  all served here exactly as before.

  This is the same arrangement `scripts/serve-promo-app.mjs` already gives the
  exported build - the app on 8081, the API behind it - so the two local setups
  now answer the same URLs.

  HTTP only. Metro's websocket endpoints (`/hot`, the inspector) are attached to
  the server itself and never reach a middleware.
*/
const { request: apiRequest } = require('node:http');
const API_PREFIXES = require('./dev-api-prefixes.cjs');

const API_PORT = Number(process.env.CHIVAGO_API_PORT ?? 8787);
const API_HOST = process.env.CHIVAGO_API_HOST ?? '127.0.0.1';

/** A prefix matches itself and what is under it, never a longer name. */
const belongsToApi = (url) => {
  const path = url.split('?')[0].split('#')[0];
  return API_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
};

config.server.enhanceMiddleware = (metroMiddleware, _server) => (req, res, next) => {
  if (!belongsToApi(req.url ?? '/')) {
    metroMiddleware(req, res, next);
    return;
  }

  /*
    `host` IS PASSED THROUGH UNCHANGED, deliberately.

    `server.ts` builds absolute links from `new URL(c.req.url).origin`, which is
    this header - the console's redirect after a sign-in, a verification link.
    Giving the API its own address here would mint links back on 8787 and undo
    the whole point of this. The API does not route on the header, so the only
    thing it decides is which address those links carry, and the right answer is
    the one the developer is looking at.
  */
  const upstream = apiRequest(
    { hostname: API_HOST, port: API_PORT, path: req.url, method: req.method, headers: req.headers },
    (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(res);
    },
  );

  /*
    A reply a developer can act on. The usual cause is that only half of
    `pnpm api` / `pnpm mobile` is running, and a bare socket error reaches the
    app as an unexplained network failure.
  */
  upstream.on('error', () => {
    if (res.headersSent) { res.destroy(); return; }
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({
      error: 'LOCAL_API_UNAVAILABLE',
      message: `Nothing is answering on ${API_HOST}:${API_PORT}. Start it with: pnpm api`,
    }));
  });

  req.pipe(upstream);
};

module.exports = config;
