/**
 * The island itself: the part of the diorama's page that reads the model,
 * lays the ground picture over it and draws the sea.
 *
 * IT IS A PROGRAM IN A STRING, like the page it is pasted into, because a
 * WebView is handed bare HTML and has nothing to import from. So NO BACKTICKS
 * and no dollar-brace anywhere below, and no backslash that JavaScript would
 * eat first.
 *
 * THE LIGHT IS ALREADY IN THE PICTURE. Blender photographs the island from
 * straight above with the sun, the sky and the shade of ninety thousand trees
 * in it, and bakes the same light into every wall. The phone only lays the
 * photograph over the land and shows the walls: no lamps, no shadows and no
 * normals to work out, which is why this can look like the place and still
 * run on a cheap phone. How it is made: scripts/island-blender, docs/76.
 */

/**
 * The model's number, in every file name. A NEW MODEL GETS A NEW NUMBER: a
 * phone that has opened the island once keeps these files and does not ask
 * for them again.
 */
const MODEL = 'v2';

/** The files of one island, beside the app's own build. */
export const islandFiles = (island: string, base: string) => {
  const at = (name: string) => `${base}/islands/${island}-${MODEL}.${name}`;
  return {
    /** Needed before anything can be shown. */
    land: at('land.glb'), small: at('small.webp'), anchors: at('anchors.json'),
    /** Asked for once the island is on the screen. */
    things: at('things.glb'), full: at('full.webp'),
  };
};

/**
 * How the page fetches those files, and keeps them.
 *
 * Signal comes and goes on this island, so what has been downloaded once is
 * kept on the phone and used from there: the map opens at once the next time,
 * and opens with no signal at all. A page that may not keep anything - a
 * WebView's bare HTML has no origin to keep it under - just downloads.
 * A classic script, run before the module, so nothing newer than ES5 syntax.
 */
export const ISLAND_FETCH = `
(function () {
  var NAME = 'chivago-island-${MODEL}', shelf;
  try {
    shelf = caches.open(NAME).catch(function () { return null; });
    caches.keys().then(function (names) {
      names.forEach(function (n) { if (n.indexOf('chivago-island-') === 0 && n !== NAME) caches.delete(n); });
    }).catch(function () {});
  } catch (e) { shelf = Promise.resolve(null); }
  function download(url, kept) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url.split('.').slice(-2).join('.') + ' ' + r.status);
      /* A full phone keeps nothing and still gets its island. */
      if (kept) kept.put(url, r.clone()).catch(function () {});
      return r;
    });
  }
  window.__get = function (url) {
    return shelf.then(function (kept) {
      if (!kept) return download(url, null);
      return kept.match(url).catch(function () { return null; }).then(function (r) { return r || download(url, kept); });
    });
  };
  /* For a file that would not read: wifi with a sign-in page answers 200 to everything. */
  window.__forget = function (url) {
    shelf.then(function (kept) { if (kept) return kept.delete(url); }).catch(function () {});
  };
})();
`;

export const ISLAND_MODEL = `
const HAZE = 0x6fafd0;

/*
  The whole of the glTF this page needs to understand: what
  scripts/island-blender/pack.py writes, and nothing else. Indexed triangles,
  positions in whole eighths of a metre, colours as a screen shows them. A file
  that is not that should throw here rather than be half-read.
*/
function readGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
  const jsonLength = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLength)));
  const start = 20 + jsonLength + 8;
  const array = (index, Kind) => {
    const accessor = json.accessors[index], view = json.bufferViews[accessor.bufferView];
    return new Kind(buf, start + view.byteOffset, view.byteLength / Kind.BYTES_PER_ELEMENT);
  };
  /* Three multiplies light, so a colour stored for the eye is opened up once, here. */
  const opened = new Uint16Array(256);
  for (let i = 0; i < 256; i += 1) {
    const c = i / 255;
    opened[i] = Math.round(65535 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  }
  const meshes = json.nodes.map((node) => {
    const primitive = json.meshes[node.mesh].primitives[0];
    if (json.accessors[primitive.attributes.POSITION].componentType !== 5122) throw new Error('positions are not 16-bit');
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(array(primitive.attributes.POSITION, Int16Array), 4));
    const wide = json.accessors[primitive.indices].componentType === 5125;
    geometry.setIndex(new THREE.BufferAttribute(array(primitive.indices, wide ? Uint32Array : Uint16Array), 1));
    if (primitive.attributes.COLOR_0 !== undefined) {
      const eye = array(primitive.attributes.COLOR_0, Uint8Array);
      const light = new Uint16Array(eye.length);
      for (let i = 0; i < eye.length; i += 1) light[i] = opened[eye[i]];
      geometry.setAttribute('color', new THREE.BufferAttribute(light, 4, true));
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: Boolean(geometry.getAttribute('color')) }));
    mesh.scale.fromArray(node.scale);
    mesh.position.fromArray(node.translation);
    mesh.updateMatrixWorld();
    return mesh;
  });
  return { meshes, picture: json.extras.picture, deep: json.extras.deep, outline: json.extras.outline };
}

/* A picture as a texture whose first row is the island's north. */
async function readPicture(blob) {
  let image;
  try { image = await createImageBitmap(blob); } catch (e) {
    image = await new Promise((done, no) => {
      const el = new Image();
      el.onload = () => done(el);
      el.onerror = () => no(new Error('the ground picture could not be read'));
      el.src = URL.createObjectURL(blob);
    });
  }
  const texture = new THREE.Texture(image);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;
  return texture;
}

/* Straight down: where a point is on the island is where it is in the picture. */
function layPicture(land, picture) {
  const pos = land.geometry.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    uv[i * 2] = (pos.getX(i) * land.scale.x + land.position.x - picture[0]) / picture[2];
    uv[i * 2 + 1] = (pos.getZ(i) * land.scale.z + land.position.z - picture[1]) / picture[3];
  }
  land.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/*
  THE SEA IS THE SAME PHOTOGRAPH, CARRIED ON. Towards its edge the picture
  fades into the one deep blue it was taken over, and that goes on to the
  horizon: no seam, and the pale shallows are where the coast really is. Ripples and
  the haze far off are worked out per pixel. They stand still, because a sea
  that moved would keep the phone drawing, and warm, with nobody touching it.
*/
function makeSea(texture, picture, deep) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: texture },
      rect: { value: new THREE.Vector4(picture[0], picture[1], picture[2], picture[3]) },
      deep: { value: new THREE.Vector3(deep[0], deep[1], deep[2]) },
      haze: { value: new THREE.Color(HAZE) },
    },
    vertexShader: [
      'varying vec3 at;',
      'void main() {',
      '  vec4 world = modelMatrix * vec4(position, 1.0);',
      '  at = world.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * world;',
      '}',
    ].join(' '),
    fragmentShader: [
      'uniform sampler2D map; uniform vec4 rect; uniform vec3 deep; uniform vec3 haze; varying vec3 at;',
      'void main() {',
      '  vec2 uv = (at.xz - rect.xy) / rect.zw; vec2 off = abs(uv - 0.5) * 2.0;',
      '  vec3 c = mix(texture2D(map, uv).rgb, deep, smoothstep(0.94, 0.995, max(off.x, off.y)));',
      '  vec3 to = cameraPosition - at; float away = length(to);',
      '  vec2 p = at.xz + 34.0 * vec2(sin(at.z * 0.013 + 1.3), sin(at.x * 0.011));',
      '  float swell = sin(dot(p, vec2(0.071, 0.034))) * sin(dot(p, vec2(-0.024, 0.083)) + 1.7);',
      '  float chop = sin(dot(p, vec2(0.19, 0.09)) + swell * 2.0) * sin(dot(p, vec2(-0.08, 0.23)) + 0.6);',
      '  float near = 1.0 - smoothstep(900.0, 5200.0, away);',
      '  c *= 1.0 + (swell * 0.04 + chop * 0.045) * near;',
      '  float low = 1.0 - max(to.y / away, 0.0);',
      '  c = mix(c, haze, pow(low, 6.0) * 0.4);',
      '  c = mix(c, haze, smoothstep(11000.0, 30000.0, away));',
      '  gl_FragColor = linearToOutputTexel(vec4(c, 1.0));',
      '}',
    ].join(' '),
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), material);
  sea.rotation.x = -Math.PI / 2;
  return sea;
}

/*
  THE GROUND UNDER A POINT, FROM A TABLE. It was a ray through every triangle
  of the island, once for each pin and twice for each step of a route: at
  forty thousand triangles that is a pause a thumb can feel. The land is
  drawn into a grid once instead, and asking costs four reads.
*/
function heightTable(land, picture) {
  const CELL = 6;
  const cols = Math.ceil(picture[2] / CELL) + 1, rows = Math.ceil(picture[3] / CELL) + 1;
  const table = new Float32Array(cols * rows);
  const pos = land.geometry.getAttribute('position'), index = land.geometry.getIndex();
  const col = (i) => (pos.getX(i) * land.scale.x + land.position.x - picture[0]) / CELL;
  const row = (i) => (pos.getZ(i) * land.scale.z + land.position.z - picture[1]) / CELL;
  const up = (i) => pos.getY(i) * land.scale.y + land.position.y;
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
    const ax = col(a), ay = row(a), bx = col(b), by = row(b), cx = col(c), cy = row(c);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const ah = up(a), bh = up(b), ch = up(c);
    const x1 = Math.min(cols - 1, Math.floor(Math.max(ax, bx, cx))), y1 = Math.min(rows - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= y1; y += 1) {
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= x1; x += 1) {
        const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
        const w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        if (v < -1e-6 || w < -1e-6 || v + w > 1.000001) continue;
        table[y * cols + x] = Math.max(table[y * cols + x], ah + (bh - ah) * v + (ch - ah) * w);
      }
    }
  }
  return (x, z) => {
    const u = (x - picture[0]) / CELL, v = (z - picture[1]) / CELL;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i + 1 >= cols || j + 1 >= rows) return 0;
    const s = u - i, r = v - j, k = j * cols + i;
    return (table[k] * (1 - s) + table[k + 1] * s) * (1 - r) + (table[k + cols] * (1 - s) + table[k + cols + 1] * s) * r;
  };
}

/* The sharp picture is 50 MB once it is on the graphics chip. A small phone keeps the small one. */
const roomForMore = () => renderer.capabilities.maxTextureSize >= 4096 && !(navigator.deviceMemory && navigator.deviceMemory < 3);
`;
