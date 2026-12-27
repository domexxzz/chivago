import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import { NOTIFICATION_KINDS, NOTIFICATIONS, renderNotification } from './strings.ts';

describe('a notice names the place or the quest in the language it is read in', () => {
  const work = { host: 'ChivarGo team', quest: 'Walk Instead of Riding', questTh: 'เดินแทนนั่งรถ', questZh: '以步代车' };

  test('each language gets its own name', () => {
    const { body } = renderNotification('quest_rejected', work);
    assert.match(body.en, /Walk Instead of Riding/);
    assert.match(body.th, /เดินแทนนั่งรถ/);
    assert.match(body.zh ?? '', /以步代车/);
    assert.doesNotMatch(`${body.th} ${body.zh}`, /Walk Instead/);
  });

  test('a row written before the names were kept still reads, in English', () => {
    const { body } = renderNotification('quest_approved_exp', { host: 'ChivarGo team', quest: 'Own Cup', exp: 100 });
    for (const line of [body.en, body.th, body.zh ?? '']) {
      assert.match(line, /Own Cup/);
      assert.doesNotMatch(line, /[{}]/, line);
    }
  });

  test('a name nobody has put into Chinese falls back to English, never to Thai', () => {
    const { body } = renderNotification('review_restored', { place: 'New Pier', placeTh: 'ท่าใหม่' });
    assert.match(body.zh ?? '', /New Pier/);
    assert.match(body.th, /ท่าใหม่/);
  });

  test('a reason is still said in words, not as its key', () => {
    const { body } = renderNotification('review_hidden', { place: 'A', placeTh: 'ก', placeZh: '甲', reason: 'personal_data' });
    assert.doesNotMatch(`${body.en}${body.th}${body.zh}`, /personal_data/);
  });

  test('no sentence asks for a language by name: the filler picks it', () => {
    for (const kind of NOTIFICATION_KINDS) {
      const { title, body } = NOTIFICATIONS[kind];
      for (const line of [title, body].flatMap((s) => [s.en, s.th, s.zh])) {
        assert.doesNotMatch(line ?? '', /\{\w+(Th|Zh)\}/, `${kind}: ${line}`);
      }
    }
  });
});
