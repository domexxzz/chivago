/**
 * One menu, the same on every page, holding only what this person may open.
 *
 * Each page used to say for itself what the menu should show. They disagreed:
 * an administrator lost the admin tab on most pages, and a municipality lost
 * the debris desk on the page where it judges a job. So this walks the menu as
 * each kind of person: every line opens, and every page it opens has the same
 * menu on it.
 */
import { strict as assert } from 'node:assert';
import { before, describe, test } from 'node:test';

import { openTestDb, type DB } from '../db-node.ts';
import { hashApiKey, SESSION_COOKIE } from '../host-auth.ts';
import { MENU, menuFor, tabsFor } from './menu.ts';
import { consoleRoutes } from './routes.ts';

const PEOPLE = {
  group: { type: 'community', role: 'host', campus: null, key: 'chv_GROUA-GROUB-GROUC-GROUD' },
  town: { type: 'municipality', role: 'host', campus: 'koh-sichang', key: 'chv_TOWNA-TOWNB-TOWNC-TOWND' },
  team: { type: 'platform', role: 'moderator', campus: null, key: 'chv_TEAMA-TEAMB-TEAMC-TEAMD' },
  admin: { type: 'admin', role: 'admin', campus: null, key: 'chv_ADMIA-ADMIB-ADMIC-ADMID' },
  shop: { type: 'operator', role: 'host', campus: null, key: 'chv_SHOPA-SHOPB-SHOPC-SHOPD' },
} as const;
type Who = keyof typeof PEOPLE;
const STAFF: Who[] = ['group', 'town', 'team', 'admin'];

let db: DB;
let app: ReturnType<typeof consoleRoutes>;
const cookies = {} as Record<Who, string>;

before(async () => {
  db = openTestDb();
  app = consoleRoutes(db);
  for (const [who, p] of Object.entries(PEOPLE)) {
    db.prepare('INSERT INTO hosts (id,name,type,role,api_key_hash,created_at,campus) VALUES (?,?,?,?,?,?,?)')
      .run(`h-${who}`, `The ${who}`, p.type, p.role, hashApiKey(p.key), new Date().toISOString(), p.campus);
  }
  for (const who of Object.keys(PEOPLE) as Who[]) {
    const res = await app.request('/login', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ key: PEOPLE[who].key, reviewer: 'Nok', ...(who === 'admin' ? { username: 'h-admin' } : {}) }),
    });
    const token = /chivago_host=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
    assert.ok(token, `${who} could not sign in: ${res.status}`);
    cookies[who] = `${SESSION_COOKIE}=${token}`;
  }
});

const open = (who: Who, path: string, locale = 'th') =>
  app.request(path, { headers: { cookie: `${cookies[who]}; chivago_lang=${locale}` } });
const page = async (who: Who, path: string, locale = 'th') => (await open(who, path, locale)).text();
const hrefs = (text: string): string[] => [...text.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
const sideMenu = (text: string): string[] => hrefs(/<nav class="menu"[\s\S]*?<\/nav>/.exec(text)?.[0] ?? '');
const local = (href: string): string => href.replace(/^\/console(?=\/|$)/, '') || '/';

describe('the menu, walked as each person', () => {
  for (const who of STAFF) {
    test(`every line of the ${who}'s menu opens, and the menu is the same on every page`, async () => {
      const menu = sideMenu(await page(who, '/'));
      assert.ok(menu.length >= 15, `only ${menu.length} lines`);
      for (const href of menu.filter((h) => h.startsWith('/console'))) {
        const res = await open(who, local(href));
        assert.equal(res.status, 200, `${who} cannot open ${href}`);
        const text = await res.text();
        assert.deepEqual(sideMenu(text), menu, `${href} shows ${who} another menu`);
        const marked = [...(/<nav class="menu"[\s\S]*?<\/nav>/.exec(text)?.[0] ?? '').matchAll(/href="([^"]+)" class="on"/g)].map((m) => m[1]);
        assert.deepEqual(marked, [href], `${href} marks another line as where you are`);
      }
    });
  }

  test('the menu page has the same lines as the side menu', async () => {
    for (const who of STAFF) {
      const text = await page(who, '/menu');
      const body = /<main class="page">[\s\S]*<\/main>/.exec(text)?.[0] ?? '';
      const lines = [...body.matchAll(/<a class="line" href="([^"]+)"/g)].map((m) => m[1]!);
      assert.deepEqual(lines, sideMenu(text), who);
    }
  });
});

describe('who sees what', () => {
  test('a host sees no desk of the team', async () => {
    const menu = sideMenu(await page('group', '/'));
    for (const href of ['/console/admin', '/console/guides', '/console/quest-coupons', '/console/organisations', '/console/debris']) {
      assert.ok(!menu.includes(href), href);
      assert.notEqual((await open('group', local(href))).status, 200, `${href} is hidden but open`);
    }
  });

  test('the municipality of an island with a debris desk sees it, and the results of its island', async () => {
    const menu = sideMenu(await page('town', '/'));
    assert.ok(menu.includes('/console/debris'));
    assert.ok(menu.includes('/results'));
    assert.ok(!sideMenu(await page('group', '/')).includes('/results'));
  });

  test('only an administrator sees the administrator’s pages', async () => {
    assert.ok(sideMenu(await page('admin', '/')).includes('/console/admin'));
    assert.ok(!sideMenu(await page('team', '/')).includes('/console/admin'));
  });

  test('an operator keeps its own short menu and gets none of this', async () => {
    const text = await page('shop', '/inquiries');
    assert.match(text, /<nav class="nav">/);
    assert.doesNotMatch(text, /class="menu"|class="tabs"/);
    const refused = await open('shop', '/menu');
    assert.equal(refused.status, 403);
    assert.match(await refused.text(), /<header class="bar">/, 'and is not taken for a stranger when it is refused');
  });
});

describe('the tabs on a phone', () => {
  test('there are four or five, and the last opens the whole menu', async () => {
    for (const who of STAFF) {
      const tabs = hrefs(/<nav class="tabs"[\s\S]*?<\/nav>/.exec(await page(who, '/'))?.[0] ?? '');
      assert.ok(tabs.length === 4 || tabs.length === 5, `${who} has ${tabs.length}`);
      assert.equal(tabs[0], '/console');
      assert.equal(tabs.at(-1), '/console/menu');
    }
  });

  test('exactly one is lit, and it is called the current page only when it is', async () => {
    for (const [path, current] of [['/', 1], ['/history', 1], ['/menu', 1], ['/esg', 0]] as const) {
      const tabs = /<nav class="tabs"[\s\S]*?<\/nav>/.exec(await page('town', path))?.[0] ?? '';
      assert.equal(tabs.match(/class="on"/g)?.length, 1, path);
      assert.equal(tabs.match(/aria-current="page"/g)?.length ?? 0, current, path);
    }
  });

  test('news of a booking reaches a phone: its number is on the menu tab and on the line it opens', async () => {
    const text = await page('group', '/menu');
    for (const id of ['stay-badge', 'stay-badge-side', 'stay-badge-line', 'pending-badge', 'pending-badge-side', 'pending-badge-line']) {
      assert.equal(text.split(`id="${id}"`).length, 2, id);
    }
    assert.match(/<nav class="tabs"[\s\S]*?<\/nav>/.exec(text)?.[0] ?? '', /href="\/console\/menu"[^\n]*id="stay-badge"/);
  });
});

describe('a call for help', () => {
  test('every member of staff is told on their first page, above their own work, until it is over', async () => {
    assert.doesNotMatch(await page('town', '/'), /class="alarm"/);
    const now = new Date().toISOString();
    db.prepare("INSERT INTO users (id,display_name,created_at) VALUES ('u-sos','u-sos',?)").run(now);
    db.prepare(`INSERT INTO sos_alerts (id,user_id,status,lat,lng,location_label,fired_at,nearest_hospital)
      VALUES ('sos-1','u-sos','dispatching',13.15,100.81,'Koh Sichang',?,'Ko Sichang Hospital')`).run(now);
    for (const who of STAFF) {
      const text = await page(who, '/');
      const at = text.indexOf('<a class="alarm" href="/console/sos"');
      assert.ok(at > 0 && at < text.indexOf('<section class="wave-hero">'), who);
    }
    db.prepare("UPDATE sos_alerts SET status = 'resolved' WHERE id = 'sos-1'").run();
    assert.doesNotMatch(await page('town', '/'), /class="alarm"/);
  });
});

describe('what else is waiting', () => {
  const ASKING = `INSERT INTO operator_applications (id,business_name,kind,where_label,contact_name,contact_phone,submitted_at)
    VALUES (?,'Made-up shop','stay','Tha Lang','Made up','0800000000',?)`;

  test('the team is told how many, with the way there, and goes back to being told nothing', async () => {
    const waiting = /href="\/console\/applications"(?:(?!<\/a>)[\s\S])*class="count"[^>]*>2</;
    assert.doesNotMatch(await page('team', '/', 'en'), /Also waiting for the team/);
    for (const id of ['ap-1', 'ap-2']) db.prepare(ASKING).run(id, new Date().toISOString());
    for (const who of ['team', 'admin'] as const) {
      const text = await page(who, '/', 'en');
      assert.match(text, /Also waiting for the team/, who);
      assert.match(text.slice(text.indexOf('Also waiting for the team')), waiting, who);
    }
    db.prepare("DELETE FROM operator_applications WHERE id IN ('ap-1','ap-2')").run();
    assert.doesNotMatch(await page('team', '/', 'en'), /Also waiting for the team/);
  });

  test('a reviewer outside the team is not shown a desk that would turn them away', async () => {
    db.prepare(ASKING).run('ap-3', new Date().toISOString());
    for (const who of ['town', 'group'] as const) assert.doesNotMatch(await page(who, '/', 'en'), /Also waiting for the team|\/console\/applications/, who);
    db.prepare("DELETE FROM operator_applications WHERE id = 'ap-3'").run();
  });
});

describe('the administrator’s page', () => {
  test('says so when a search finds nothing, and ignores a notice it does not know', async () => {
    assert.match(await page('admin', '/admin?q=zzzz-nobody', 'en'), /Nothing found for “zzzz-nobody”/);
    for (const notice of ['constructor', '__proto__', 'nonsense']) {
      assert.equal((await open('admin', `/admin?notice=${notice}`)).status, 200, notice);
    }
  });

  test('opens the part that was just saved', async () => {
    const text = await page('admin', '/admin?notice=activity-writer-saved');
    assert.match(text, /<details class="fold" id="activities" open>/);
    assert.match(text, /<details class="fold" id="users">/);
  });
});

describe('the words', () => {
  test('every line has a name and a hint in three languages', () => {
    for (const group of MENU) {
      for (const text of [group.label, ...group.items.flatMap((item) => [item.label, item.hint])]) {
        for (const locale of ['th', 'en', 'zh'] as const) assert.ok(text[locale]?.trim(), JSON.stringify(text));
      }
    }
  });

  test('the names printed on the reviewers’ sheets have not changed', async () => {
    const text = await page('team', '/menu');
    for (const name of ['คิวรอตรวจ', 'ประวัติ', 'สร้างกิจกรรม', 'ฝึกตรวจงาน', 'คูปองภารกิจ']) {
      assert.ok(text.includes(`<b>${name}</b>`), name);
    }
  });

  test('no line is in the menu twice, and every tab is a line of the menu', () => {
    const everything = { canModerate: true, canAdmin: true, debrisDesk: true, area: 'koh-sichang' as const };
    const keys = menuFor(everything).flatMap((group) => group.items.map((item) => item.key));
    assert.equal(new Set(keys).size, keys.length);
    for (const { item } of tabsFor(everything)) assert.ok(keys.includes(item.key), item.key);
  });
});
