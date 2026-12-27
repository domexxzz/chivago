/**
 * The room's light is written into three.js's own shaders by replacing pieces of their text.
 *
 * A piece that is no longer there replaces nothing, and says nothing: the room would open with a grey ChangChang and
 * no shadow. So each one is looked for here, against the three.js that ships.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { dappleSun, roomFilm, shadowCatcher } from './room-materials.ts';

const compiled = (lib: { vertexShader: string; fragmentShader: string }, change: (s: never) => void) => {
  const shader = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  change(shader as never);
  return shader;
};

describe("the room's light", () => {
  test('ChangChang is developed on the film the room was, contrast and all', () => {
    const film = roomFilm();
    assert.match(film, /vec3 roomFilm\( vec3 color \)/);
    assert.match(film, /0\.60606 \+ \( color - 0\.60606 - 0\.01515 \) \* 1\.2/);
    assert.equal(film.split('{').length, film.split('}').length);
  });

  test('the sun reaches ChangChang through the windows', () => {
    const s = compiled(THREE.ShaderLib.standard, dappleSun(new THREE.Texture()));
    assert.match(s.vertexShader, /vRoom = \(modelMatrix/);
    assert.match(s.fragmentShader, /directLight\.color \*= texture2D\(uDapple/);
    assert.match(s.fragmentShader, /gl_FragColor\.rgb = roomFilm/);
    assert.ok(!s.fragmentShader.includes('#include <tonemapping_fragment>'), 'developed twice');
  });

  test('a shadow takes the sun away and leaves the colour', () => {
    const material = shadowCatcher('shell', new THREE.Texture(), new THREE.Texture(), 0).material as THREE.ShadowMaterial;
    const s = compiled(THREE.ShaderLib.shadow, (x) => material.onBeforeCompile(x, null as never));
    assert.match(s.vertexShader, /vLayer = uv/);
    assert.match(s.fragmentShader, /1\.0 - sun \* \(1\.0 - getShadowMask\(\)\)/);
    assert.ok(!/vec4\( color, opacity/.test(s.fragmentShader), 'black is still laid over the wall');
    assert.equal(material.blendDst, THREE.SrcColorFactor);
  });

  test('the wall a shadow falls on has a direction, or three.js puts the shadow nowhere', () => {
    const normals = shadowCatcher('shell', new THREE.Texture(), new THREE.Texture(), 0).geometry.getAttribute('normal');
    let none = 0;
    for (let i = 0; i < normals.count; i += 1) {
      const long = Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i));
      assert.ok(!Number.isNaN(long));
      if (long < 0.5) none += 1;
    }
    assert.ok(none < normals.count * 0.15, `${none} of ${normals.count} have none`);
  });
});
