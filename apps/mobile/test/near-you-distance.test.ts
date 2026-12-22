/**
 * "NEAREST TO YOU", WHEN THE READER IS NOWHERE NEAR.
 *
 * Ko Sichang is four kilometres long. Opened from the mainland - which is
 * where somebody plans a trip from - every place on it rounds to the same
 * distance, and the list carried four rows under "Nearest to you" all
 * reading "234 km south-west". Four identical facts about the READER,
 * printed where four different facts about the island belong.
 *
 * This is the shape of that bug and the shape of the fix, held apart from
 * the live map because it needs a position fix to happen at all.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { ScoredPlace } from '@chivago/core';
import { NearYou } from '../src/components/map-parts.tsx';

const place = (id: string, lat: number, lng: number): ScoredPlace => ({
  id, name: { en: id, th: id }, short: id, layer: 'green', lat, lng,
  meta: '', blurb: { en: '', th: '' }, tags: [], province: 'TH-20', photo: null,
  metrics: { crowdDensity: 0, aqi: 0, safetyIndex: 0, walkability: 0 },
  healthyScore: 60, breakdown: {} as ScoredPlace['breakdown'],
} as unknown as ScoredPlace);

/* Four real points on Ko Sichang, within about two kilometres of each other. */
const ISLAND = [
  place('pier', 13.1619, 100.8086),
  place('hospital', 13.1575, 100.8117),
  place('beach', 13.1456, 100.8103),
  place('palace', 13.1497, 100.8155),
];

/** Standing on the pier. */
const ON_THE_ISLAND = { lat: 13.1619, lng: 100.8086 };
/** Roughly 230 km away, which is where the bug was seen. */
const FAR_AWAY = { lat: 11.5, lng: 99.6 };

const texts = (tree: ReactTestRenderer): string[] => {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') { found.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node && typeof node === 'object') walk((node as { children?: unknown }).children);
  };
  walk(tree.toJSON());
  return found;
};

const mount = (here: { lat: number; lng: number } | null) => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(h(NearYou, { places: ISLAND, here, onSelect: () => {} })); });
  return tree;
};

describe('standing in the area', () => {
  test('it is a near list, and says so', () => {
    assert.match(texts(mount(ON_THE_ISLAND)).join(' | '), /ใกล้คุณที่สุด|Nearest to you/);
  });

  test('each row carries its own distance', () => {
    const said = texts(mount(ON_THE_ISLAND));
    const distances = said.filter((line) => /\b(ม\.|กม\.|km|m)\b/.test(line) && /\d/.test(line));
    assert.ok(distances.length >= 2, `only ${distances.length} rows carry a distance`);
    assert.ok(new Set(distances).size > 1, 'every row says the same thing');
  });
});

describe('FAR OUTSIDE IT, THE DISTANCE IS SAID ONCE AND NOT PER ROW', () => {
  test('it stops calling itself a near list', () => {
    const said = texts(mount(FAR_AWAY)).join(' | ');
    assert.doesNotMatch(said, /ใกล้คุณที่สุด|Nearest to you/);
    assert.match(said, /สถานที่ในพื้นที่นี้|Places in this area/);
  });

  test('THE SAME NUMBER IS NOT PRINTED FOUR TIMES', () => {
    const said = texts(mount(FAR_AWAY));
    const distances = said.filter((line) => /\d/.test(line) && /(กม\.|km)/.test(line));
    assert.equal(distances.length, 1, `the distance appears ${distances.length} times: ${distances.join(' / ')}`);
  });

  test('and every place is still listed, with its score', () => {
    const said = texts(mount(FAR_AWAY));
    for (const p of ISLAND) assert.ok(said.includes(p.id), `${p.id} is missing from the list`);
    assert.ok(said.includes('60'), 'the scores went with the distances');
  });
});

describe('with no fix at all, nothing changed', () => {
  test('it says the distance is unknown and lists the places', () => {
    const said = texts(mount(null));
    assert.match(said.join(' | '), /สถานที่ในพื้นที่นี้|Places in this area/);
    for (const p of ISLAND) assert.ok(said.includes(p.id));
  });

  test('and claims no distance for any of them', () => {
    const said = texts(mount(null));
    assert.equal(said.filter((line) => /\d/.test(line) && /(กม\.|km)/.test(line)).length, 0);
  });
});
