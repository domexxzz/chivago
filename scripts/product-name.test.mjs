/**
 * THE APP IS CALLED ChivarGo. It was "ChivaGo" until November 2026, and the
 * old name was still being read out seven weeks later on the party page, the QR
 * camera and in the chat. It came back because it is in the
 * repository's own name, so it is what fingers type. This reads every source
 * file a traveller, a host or a server log can hear from.
 */
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
/** As it is written to be read. In small letters it is a package, a key or a prefix, and stays. */
const OLD_NAME = /Chiva ?Go|\bChivago\b|\bCHIVA ?GO(?= )/;

/** Where the old letters are right, each with the reason. */
const KEPT = [
  // The Swift package and its folder: renaming them would break whoever imports it.
  /ChivaGoTests/,
  // The title of the document the quests came from, as it was written.
  /"Chiva Go x Sichang - 5 เควส"/,
  // The one place that knows the old name, so that rows written under it can be read.
  /export const OLD_NAME = 'ChivaGo'/,
];

test('a sentence is told from an identifier', () => {
  for (const line of ["en: 'GROQ AI · CHIVAGO VERIFIED DATA'", "'Welcome to Chivago'", "'ข้อมูล ChivaGo'", '<b>Chiva Go</b>']) assert.match(line, OLD_NAME);
  for (const line of ["from '@chivago/core'", 'env.CHIVAGO.getByName', 'CHIVAGO_FENCE_OFF', "tag: 'chivago-pending'", 'class ChivagoPilot', 'chivago:v1:', "'ChivarGo'"]) assert.doesNotMatch(line, OLD_NAME);
});

test('nothing the app says still uses its old name', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'apps', 'packages/core', 'packages/tokens', 'artifacts/qr'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((file) => /\.([cm]?[jt]sx?|html|css|json|svg|xml|txt|webmanifest)$/.test(file) && !/\.test\.|\/test\//.test(file));
  assert.ok(files.length > 500, `only ${files.length} files were read`);
  const found = files.flatMap((file) => readFileSync(ROOT + file, 'utf8').split('\n')
    .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
    .filter(({ line }) => OLD_NAME.test(line) && !KEPT.some((kept) => kept.test(line)))
    .map(({ line, at }) => `${at}  ${line.trim().slice(0, 120)}`));
  assert.deepEqual(found, []);
});
