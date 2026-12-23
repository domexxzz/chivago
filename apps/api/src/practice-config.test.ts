/**
 * The practice server and chivargo.com share code and nothing else.
 *
 * The practice server lets anybody check in from anywhere and can be wiped with
 * one request. Pointed at the live database or the live photographs, either of
 * those would be the end of the pilot, so what keeps them apart is a test.
 */
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

const SRC = dirname(fileURLToPath(import.meta.url));
const configIn = (name: string): any => {
  const path = join(SRC, '..', name);
  const read = ts.parseConfigFileTextToJson(path, readFileSync(path, 'utf8'));
  assert.equal(read.error, undefined, `${name} does not parse`);
  return read.config;
};
const live = configIn('wrangler.jsonc');
const practice = configIn('practice.wrangler.jsonc');

/** Every file of ours that `entry` pulls in, static imports and dynamic ones alike. */
function reaches(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (path: string): void => {
    if (seen.has(path) || !existsSync(path)) return;
    seen.add(path);
    for (const { fileName } of ts.preProcessFile(readFileSync(path, 'utf8'), true, true).importedFiles) {
      if (fileName.startsWith('.')) visit(resolve(dirname(path), fileName));
    }
  };
  visit(join(SRC, entry));
  return seen;
}

describe('the practice server is not chivargo.com', () => {
  test('its own name, and no custom domain', () => {
    assert.notEqual(practice.name, live.name);
    assert.equal(practice.routes, undefined);
    assert.equal(practice.route, undefined);
    assert.equal(practice.workers_dev, true);
  });

  test('its own database', () => {
    for (const binding of practice.durable_objects.bindings) {
      assert.equal(binding.script_name, undefined, 'a script_name would reach another Worker\'s database');
    }
    assert.deepEqual(practice.durable_objects.bindings.map((b: { class_name: string }) => b.class_name), ['PracticePilot']);
    assert.deepEqual(practice.migrations, [{ tag: 'v1', new_sqlite_classes: ['PracticePilot'] }]);
  });

  test('its own photographs', () => {
    const buckets = (c: any): string[] => c.r2_buckets.map((b: { bucket_name: string }) => b.bucket_name);
    assert.equal(buckets(practice).length, 1);
    for (const name of buckets(practice)) assert.equal(buckets(live).includes(name), false, `${name} is the live bucket`);
  });

  test('nothing it calls itself is a live address', () => {
    assert.doesNotMatch(JSON.stringify(practice.vars), /chivargo\.com/);
    assert.equal(practice.vars.CHIVAGO_ORIGINS, practice.vars.CHIVAGO_PUBLIC_URL);
  });

  test('positions go unchecked there, and only there', () => {
    assert.equal(practice.vars.CHIVAGO_FENCE_OFF, '1');
    assert.equal(live.vars.CHIVAGO_FENCE_OFF, undefined);
  });

  test('it runs the same runtime and ships the same app, behind the same check', () => {
    for (const key of ['compatibility_date', 'compatibility_flags', 'assets', 'build']) {
      assert.deepEqual(practice[key], live[key], `${key} has drifted from the live server`);
    }
  });

  test('no secret is written in it', () => {
    const named = Object.keys(practice.vars).filter((k) => /KEY|SECRET|TOKEN|PASSWORD/.test(k));
    assert.deepEqual(named, []);
  });
});

describe('the wipe is not in the live server', () => {
  test('nothing chivargo.com runs can reach it', () => {
    const files = reaches(live.main.replace('src/', ''));
    assert.ok(files.has(join(SRC, 'server.ts')), 'the walk follows the dynamic import too');
    for (const name of ['practice.ts', 'worker-practice.ts']) assert.equal(files.has(join(SRC, name)), false, name);
  });

  test('and the practice server does have it', () => {
    const files = reaches(practice.main.replace('src/', ''));
    for (const name of ['practice.ts', 'worker.ts', 'server.ts']) assert.ok(files.has(join(SRC, name)), name);
  });
});
