import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { operatorMayOpen, operatorRedirect } from '../src/state/operator-shell.ts';
import type { ScreenKey } from '../src/state/store.tsx';

describe('a business account stays in its own part of the app', () => {
  test('IT CAN OPEN ITS OWN BUSINESS AND ITS OWN ACCOUNT', () => {
    for (const screen of ['stayDesk', 'shopManage', 'shop', 'profile', 'account', 'editProfile'] as const) {
      assert.equal(operatorMayOpen(screen), true, `${screen} is theirs`);
    }
  });

  test('signing in and out never depends on already being somewhere allowed', () => {
    assert.equal(operatorMayOpen('login'), true);
    assert.equal(operatorMayOpen('register'), true);
  });

  /*
    The whole point of the request: an operator is not a traveller with extra
    buttons. None of the front of house is theirs.
  */
  test('THE TRAVELLER FRONT OF HOUSE IS NOT THEIRS', () => {
    const travellerScreens: ScreenKey[] = [
      'home', 'map', 'place', 'quests', 'quest', 'wallet', 'market', 'impact',
      'trip', 'concierge', 'companion', 'passport', 'party', 'findParty', 'game',
      'adventure', 'journal', 'season', 'mascots', 'mascot', 'fashion', 'medals',
      'stays', 'fair', 'campus', 'buildings', 'summon', 'community', 'localPicks',
      'miniGame', 'onboarding',
    ];
    for (const screen of travellerScreens) {
      assert.equal(operatorMayOpen(screen), false, `${screen} is the traveller's, not an operator's`);
    }
  });

  /*
    Not a tidying-up decision. An operator standing on the same pier in the same
    weather needs the emergency numbers as much as anybody, so taking this away
    has to be a decision somebody makes on purpose, not a side effect.
  */
  test('THE EMERGENCY SCREEN IS DELIBERATELY STILL REACHABLE', () => {
    assert.equal(operatorMayOpen('safety'), true);
  });
});

describe('where a misplaced operator is sent', () => {
  test('somewhere allowed, they are left alone', () => {
    assert.equal(operatorRedirect('stayDesk', 'accommodation'), null);
    assert.equal(operatorRedirect('shopManage', 'restaurant'), null);
    assert.equal(operatorRedirect('profile', 'restaurant'), null);
  });

  test('A HOTEL LANDING ON THE TRAVELLER HOME IS SENT TO ITS OWN DESK', () => {
    assert.equal(operatorRedirect('home', 'accommodation'), 'stayDesk');
    assert.equal(operatorRedirect('game', 'accommodation'), 'stayDesk');
  });

  test('every other business is sent to the shop desk', () => {
    assert.equal(operatorRedirect('home', 'restaurant'), 'shopManage');
    assert.equal(operatorRedirect('map', null), 'shopManage');
  });
});

/*
  An allow-list only works while somebody reads it. A screen added to the app
  and forgotten here is simply unreachable for operators, which is the failure
  we chose - but it should be a decision, so this makes the list visible in a
  failure rather than leaving it to a bug report from a hotel owner.
*/
describe('the list is kept honest', () => {
  test('EVERY SCREEN IT NAMES STILL EXISTS IN THE APP', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../src/state/store.tsx', import.meta.url)), 'utf8',
    );
    const union = source.slice(source.indexOf('export type ScreenKey'));
    const named = ['stayDesk', 'shopManage', 'shop', 'account', 'profile', 'editProfile', 'login', 'register', 'safety'];
    for (const screen of named) {
      assert.ok(union.includes(`'${screen}'`), `${screen} is no longer a screen; update operator-shell.ts`);
    }
  });
});
