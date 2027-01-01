import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { SEED_HOSTS } from './seed.ts';
import { strings } from './strings.ts';
import { TEAM_HOST_IDS, VERIFIER_ROLES, verifierRole } from './verifier-role.ts';

describe('who checked the work, said as a role', () => {
  test('the organisation speaks for itself', () => {
    for (const type of ['municipality', 'community', 'ngo', 'hotel'] as const) {
      assert.equal(verifierRole({ id: 'h-somebody', type }), type);
    }
  });

  test('our own team is the team, whatever its host record is filed under', () => {
    // The team's hosts on the island and the campuses are `community` rows.
    assert.equal(SEED_HOSTS.sichangTeam!.type, 'community');
    assert.equal(verifierRole(SEED_HOSTS.sichangTeam!), 'team');
    assert.equal(verifierRole({ id: 'h-anything', type: 'platform' }), 'team');
  });

  test('no host of ours is left off the list, and no one else is on it', () => {
    const ours = Object.values(SEED_HOSTS).filter((h) => h.name.startsWith('ChivarGo')).map((h) => h.id);
    assert.deepEqual([...TEAM_HOST_IDS].sort(), ours.sort());
  });

  test('a stand-in host from the seed credits nobody: no such municipality has agreed', () => {
    const standIns = Object.values(SEED_HOSTS).filter((h) => !TEAM_HOST_IDS.has(h.id));
    assert.ok(standIns.some((h) => h.type === 'municipality'));
    for (const host of standIns) assert.equal(verifierRole(host), null, host.id);
  });

  test('a tour operator checks nobody\'s work, and an unknown host is not guessed at', () => {
    assert.equal(verifierRole({ id: 'h-tours', type: 'operator' }), null);
    assert.equal(verifierRole({ id: 'h-new', type: 'something-later' }), null);
    assert.equal(verifierRole(null), null);
  });

  test('every role has its words in three languages', () => {
    for (const role of VERIFIER_ROLES) {
      const { th, en, zh } = strings.quest.verifiedBy[role];
      assert.match(th, /^ตรวจโดย/);
      assert.match(en, /^Checked by /);
      assert.ok(zh?.startsWith('由'));
    }
  });
});
