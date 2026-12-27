/** What an answer is based on, said in the reader's language and not in the server's codes. */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import type { ConciergeEvidence, PlaceRecommendation } from '@chivago/core';

import { evidenceLine, readingAge, recordLine } from '../src/i18n/concierge-sources.ts';

const evidence = (over: Partial<ConciergeEvidence>): ConciergeEvidence => ({
  kind: 'places', label: 'ChivarGo places', source: 'ChivarGo database', fetchedAt: null, validity: 'recent', ...over,
});
const KINDS: ConciergeEvidence['kind'][] = ['places', 'weather', 'crowd', 'routing'];
const AGES: ConciergeEvidence['validity'][] = ['live', 'recent', 'stale', 'estimated', 'unavailable'];
const STATUSES: PlaceRecommendation['verificationStatus'][] = ['partially-verified', 'source-documented'];

describe('what an answer is based on', () => {
  test('is said in Thai and Chinese without an English word but the name', () => {
    const said = [
      ...STATUSES.map(recordLine), ...AGES.map(readingAge),
      ...KINDS.flatMap((kind) => AGES.map((validity) => evidenceLine(evidence({ kind, validity, source: 'Open-Meteo · forecast and marine · checked against TMD' })))),
    ];
    for (const line of said) for (const words of [line.th, line.zh ?? '']) {
      assert.ok(words.length > 0);
      assert.doesNotMatch(words.replace(/ChivarGo/g, ''), /[A-Za-z]/, words);
    }
  });

  test('never calls a record checked that is not', () => {
    assert.match(recordLine('partially-verified').en, /not confirmed/);
    for (const status of STATUSES) assert.doesNotMatch(Object.values(recordLine(status)).join(' '), /verified|จริง|已验证/);
  });

  test('a weather reading says when it is an old one', () => {
    assert.ok(evidenceLine(evidence({ kind: 'weather', validity: 'stale' })).th.includes(readingAge('stale').th));
    assert.notEqual(readingAge('stale').th, readingAge('live').th);
  });

  test('a route with no destination asks for one', () => {
    assert.notEqual(evidenceLine(evidence({ kind: 'routing', validity: 'unavailable' })).en, evidenceLine(evidence({ kind: 'routing' })).en);
  });
});
