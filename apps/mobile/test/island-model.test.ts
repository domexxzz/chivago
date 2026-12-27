/**
 * The island a phone downloads, read the way the phone reads it.
 *
 * The page's program is a string, so no typechecker sees it, and the model is
 * a binary, so no reviewer does. This takes the REAL files from `public/` and
 * the REAL functions out of the page, and checks what a traveller would feel:
 * how much has to arrive, how much there is to draw, and that a place on the
 * map is where the place is. docs/76 has the reasons for the numbers.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import * as THREE from 'three';

import { CAMERA, dioramaPage } from '../src/components/IslandDiorama.tsx';
import { ISLAND_FETCH, ISLAND_MODEL, islandFiles } from '../src/components/island-model.ts';

const FOLDER = new URL('../public/islands/', import.meta.url);
const files = islandFiles('koh-sichang', '');
const pathOf = (url: string) => fileURLToPath(new URL(url.replace('/islands/', ''), FOLDER));
const KB = 1024;
const kb = (...urls: string[]) => urls.reduce((sum, url) => sum + statSync(pathOf(url)).size, 0) / KB;

interface Mesh { geometry: THREE.BufferGeometry; position: THREE.Vector3; scale: THREE.Vector3 }
interface Island { meshes: Mesh[]; picture: number[]; deep: number[]; outline: number[][] }
interface Program {
  readGlb: (buf: ArrayBuffer) => Island;
  heightTable: (land: Mesh, picture: number[]) => (x: number, z: number) => number;
  layPicture: (land: Mesh, picture: number[]) => void;
}

/** The page's own functions, lifted out of its program and made callable. */
// eslint-disable-next-line no-new-func
const program = new Function('THREE', `${ISLAND_MODEL}; return { readGlb, heightTable, layPicture };`)(THREE) as Program;
const read = (url: string) => {
  const file = readFileSync(pathOf(url));
  return program.readGlb(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
};

const land = read(files.land);
const things = read(files.things);
const ground = program.heightTable(land.meshes[0]!, land.picture);
const triangles = (island: Island) => island.meshes.reduce((sum, m) => sum + m.geometry.getIndex()!.count / 3, 0);

interface Anchor { id: string; x: number; y: number; z: number }
const anchorsIn = (name: string) => JSON.parse(readFileSync(new URL(name, FOLDER), 'utf8')) as Anchor[];
const anchors = anchorsIn('koh-sichang-v2.anchors.json');

describe('an island opened once opens again without signal', () => {
  const URL_LAND = 'https://x.test/islands/koh-sichang-v2.land.glb';
  /** A browser's shelf of kept answers, and a network that can be cut. */
  const phone = (kept: Map<string, string>, network: () => Promise<Response>, noShelf = false) => {
    const shelves = new Set(['chivago-island-v1', 'something-else']);
    const caches = {
      open: async (name: string) => {
        if (noShelf) throw new Error('refused');
        shelves.add(name);
        return {
          match: async (url: string) => (kept.has(url) ? new Response(kept.get(url)) : undefined),
          put: async (url: string, r: Response) => { kept.set(url, await r.text()); },
          delete: async (url: string) => kept.delete(url),
        };
      },
      keys: async () => [...shelves],
      delete: async (name: string) => shelves.delete(name),
    };
    const page: { __get?: (url: string) => Promise<Response>; __forget?: (url: string) => void } = {};
    // eslint-disable-next-line no-new-func
    new Function('window', 'caches', 'fetch', ISLAND_FETCH)(page, noShelf ? undefined : caches, network);
    return { get: page.__get!, forget: page.__forget!, shelves };
  };
  const settle = () => new Promise((done) => { setTimeout(done, 5); });
  const cut = () => Promise.reject(new Error('no signal'));

  test('the first time comes from the network and is kept, the next needs none', async () => {
    const kept = new Map<string, string>();
    const first = phone(kept, async () => new Response('land'));
    assert.equal(await (await first.get(URL_LAND)).text(), 'land');
    await settle();
    assert.deepEqual([...kept], [[URL_LAND, 'land']]);
    assert.equal(await (await phone(kept, cut).get(URL_LAND)).text(), 'land');
  });

  test('an older island is thrown away, and nothing else on the shelf is', async () => {
    const { get, shelves } = phone(new Map(), async () => new Response('land'));
    await get(URL_LAND);
    await settle();
    assert.deepEqual([...shelves].sort(), ['chivago-island-v2', 'something-else']);
  });

  test('a page with no shelf, which is what a WebView gives, still gets its files', async () => {
    const { get } = phone(new Map(), async () => new Response('land'), true);
    assert.equal(await (await get(URL_LAND)).text(), 'land');
  });

  test('A KEPT FILE THAT CANNOT BE READ IS LET GO, so the next try asks the network again', async () => {
    // Pier wifi with a sign-in page answers 200 to everything, and its page was being kept as the island.
    const kept = new Map([[URL_LAND, '<html>sign in</html>'], ['other', 'fine']]);
    phone(kept, cut).forget(URL_LAND);
    await settle();
    assert.deepEqual([...kept.keys()], ['other']);
    assert.equal(await (await phone(kept, async () => new Response('land')).get(URL_LAND)).text(), 'land');
    assert.doesNotThrow(() => phone(new Map(), cut, true).forget(URL_LAND));

    const page = dioramaPage('koh-sichang', '');
    for (const url of Object.values(islandFiles('koh-sichang', ''))) {
      assert.ok(page.includes(`window.__forget('${url}')`), `${url} is kept for ever, readable or not`);
    }
  });

  test('a file that is not there is an error, and is not kept', async () => {
    const kept = new Map<string, string>();
    await assert.rejects(phone(kept, async () => new Response('', { status: 404 })).get(URL_LAND), /404/);
    await settle();
    assert.equal(kept.size, 0);
    await assert.rejects(phone(new Map(), cut).get(URL_LAND), /no signal/);
  });
});

describe('a phone or a signal that is too slow', () => {
  const page = dioramaPage('koh-sichang', '');

  test('LATENESS IS THE GAP TO THE NEXT FRAME, not the wait since the finger moved', () => {
    /*
      A browser hands over a finger's move just before the frame it draws, so
      the wait from asking to drawing is nothing even at ten frames a second,
      and a slow phone would never have been given the lighter picture.
    */
    assert.match(page, /requestAnimationFrame\(\(next\) => pace\(next - now\)\)/);
    const body = page.slice(page.indexOf('let moving = SHARP'), page.indexOf('function draw(now)'))
      .replace(/function sharpen[\s\S]*?\n}\n/, '');
    // eslint-disable-next-line no-new-func
    const make = new Function('SHARP', `${body}; return { pace, at: () => moving };`) as
      (sharp: number) => { pace: (gap: number) => void; at: () => number };
    const run = (gap: number, frames: number, phone = make(2)) => {
      for (let i = 0; i < frames; i += 1) phone.pace(gap);
      return phone;
    };
    assert.equal(run(33, 200).at(), 2, 'thirty a second is a phone saving its battery');
    assert.equal(run(90, 60).at(), 1);
    assert.equal(run(5000, 60).at(), 2, 'a page that was put away is not a slow one');
    assert.equal(run(16, 2000, run(90, 60)).at(), 2, 'and it gets its sharpness back');
  });

  test('a download that stalls gives way to the road map', () => {
    assert.match(page, /if \(!window\.__drawn\)/);
    assert.match(page, /window\.__drawn = true/);
  });

  test('A NEW MODEL GETS A NEW NUMBER', () => {
    /*
      Phones keep these files under their names and never ask again. Files that
      changed under the same number are an island most people will not see.
      Remade it? Raise MODEL, and the names pack.py writes, then this line.
    */
    const sum = createHash('sha256');
    for (const url of [files.land, files.small, files.things, files.full]) sum.update(readFileSync(pathOf(url)));
    assert.equal(`v2 ${sum.digest('hex').slice(0, 16)}`, `${/-(v\d+)\./.exec(files.land)![1]} 71d85792c98458e0`);
  });
});

describe('what a phone has to download', () => {
  test('the island is on the screen after 700 KB of its own', () => {
    assert.ok(kb(files.land, files.small, files.anchors) < 700, `${kb(files.land, files.small, files.anchors).toFixed(0)} KB`);
  });

  test('all of it together stays under the 3.5 MB of docs/76', () => {
    const all = kb(files.land, files.small, files.anchors, files.things, files.full);
    assert.ok(all < 3.5 * KB, `${all.toFixed(0)} KB`);
  });

  test('the buildings and the sharp picture are not waited for', () => {
    const page = dioramaPage('koh-sichang', '');
    const first = page.slice(page.indexOf('window.__island = Promise.all'), page.indexOf('<script type="module">'));
    assert.ok(first.includes(files.land) && first.includes(files.small));
    assert.ok(!first.includes(files.things) && !first.includes(files.full));
  });
});

describe('what a phone has to draw', () => {
  test('no more than 120,000 triangles in no more than six pieces', () => {
    assert.ok(triangles(land) + triangles(things) <= 120_000, `${triangles(land) + triangles(things)} triangles`);
    assert.ok(land.meshes.length + things.meshes.length + 1 <= 6);
  });

  test('the light is in the colours: nothing asks the phone to work it out', () => {
    for (const mesh of [...land.meshes, ...things.meshes]) assert.equal(mesh.geometry.getAttribute('normal'), undefined);
    assert.ok(!/DirectionalLight|HemisphereLight|MeshLambert/.test(dioramaPage('koh-sichang', '')));
  });

  test('a picture is drawn when something asks, not for as long as the page is open', () => {
    const page = dioramaPage('koh-sichang', '');
    assert.equal(page.split('requestAnimationFrame(draw)').length - 1, 1, 'only ask() may book the next picture');
    assert.match(page, /if \(flight\) ask\(\);/);
  });

  test('no wall is left black by the light it was measured in', () => {
    const colour = things.meshes[0]!.geometry.getAttribute('color') as THREE.BufferAttribute;
    let black = 0;
    for (let i = 0; i < colour.count; i += 1) if (colour.getX(i) + colour.getY(i) + colour.getZ(i) < 0.004) black += 1;
    assert.ok(black / colour.count < 0.01, `${black} of ${colour.count} corners are black`);
  });
});

describe('the map says where things are', () => {
  test('a new model moved no place', () => {
    for (const old of anchorsIn('koh-sichang.anchors.json')) {
      const now = anchors.find((a) => a.id === old.id);
      assert.ok(now, `${old.id} is gone`);
      assert.deepEqual([now.x, now.z], [old.x, old.z], old.id);
    }
  });

  test('every place is inside the picture, and its mark is above the ground there', () => {
    const [x0, z0, width, depth] = land.picture as [number, number, number, number];
    for (const a of anchors) {
      assert.ok(a.x > x0 && a.x < x0 + width && a.z > z0 && a.z < z0 + depth, a.id);
      assert.ok(a.y > ground(a.x, a.z) - 12, `${a.id}: mark at ${a.y}, ground at ${ground(a.x, a.z).toFixed(1)}`);
    }
  });

  test('the hill with the footprint is a hill, the pier is by the water, the open sea is flat', () => {
    const at = (id: string) => { const a = anchors.find((q) => q.id === id)!; return ground(a.x, a.z); };
    assert.ok(at('sc-buddha-footprint') > 180, `${at('sc-buddha-footprint')}`);
    assert.ok(at('sc-pier') < 20, `${at('sc-pier')}`);
    assert.equal(ground(2200, 800), 0);
    assert.equal(ground(99_999, 0), 0);
  });

  test('the picture lies on the land by where a point is, corner to corner', () => {
    const mesh = land.meshes[0]!;
    program.layPicture(mesh, land.picture);
    const uv = mesh.geometry.getAttribute('uv'), pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i += 997) {
      assert.ok(uv.getX(i) > 0 && uv.getX(i) < 1 && uv.getY(i) > 0 && uv.getY(i) < 1);
      const x = pos.getX(i) * mesh.scale.x + mesh.position.x;
      assert.ok(Math.abs(land.picture[0]! + uv.getX(i) * land.picture[2]! - x) < 0.01);
    }
  });
});

describe('the page that shows it', () => {
  const page = dioramaPage('koh-sichang', '');
  const module = page.slice(page.indexOf('<script type="module">') + 22, page.lastIndexOf('</script>'));

  test('its program is a program: a stray backtick or a lost backslash would leave a blank blue page', () => {
    // eslint-disable-next-line no-new-func
    assert.doesNotThrow(() => new Function('THREE', module.replace(/^\s*import .*$/m, '')));
  });

  test('credit is on the map itself, as the licence of its coast and roads asks', () => {
    assert.match(page, /© OpenStreetMap contributors/);
  });

  test('nobody can come so near that the ground turns to smears', () => {
    // 1.7 m of ground to a dot of the picture: at 700 m that is about four dots of a phone.
    assert.ok(CAMERA.zoomMin >= 700);
  });

  test('a file that is not the island is refused, not half-read', () => {
    assert.throws(() => program.readGlb(new ArrayBuffer(64)), /not a glb/);
  });
});
