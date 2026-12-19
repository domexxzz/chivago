import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { claimPage, type ClaimPageListing } from './claim-page.ts';

const base: ClaimPageListing = {
  id: 'abc',
  name: 'Lee Lawadee Guesthouse',
  name_th: null,
  category: 'tourism:guest_house',
  lat: 13.15519,
  lng: 100.8126,
  address_line: null,
  phone: '+66 89 7900968',
  opening_hours: null,
  website: null,
  source_attribution: '© ผู้ร่วมสร้าง OpenStreetMap',
  source_licence: 'ODbL 1.0',
  claim_state: 'unclaimed',
};

describe('the page an owner opens', () => {
  /*
    THE FIRST LINE IS THE LEGAL POSITION. A page that opens with the shop's
    name and nothing else reads like a listing we stand behind, which is the
    one thing it must not read like.
  */
  it('says the owner has not confirmed it, before anything else', () => {
    // Act
    const page = claimPage({ listing: base });

    // Assert
    assert.ok(page.includes('เจ้าของยังไม่ได้ยืนยัน'));
    // the shop's name is also the browser-tab title, so compare against the
    // heading in the body rather than the first occurrence anywhere
    assert.ok(page.indexOf('เจ้าของยังไม่ได้ยืนยัน') < page.indexOf('<h1>'));
    assert.ok(page.includes('เราไม่ได้รับรองความถูกต้อง'));
  });

  it('carries the attribution the licence asks for', () => {
    // Act / Assert
    const page = claimPage({ listing: base });
    assert.ok(page.includes('© ผู้ร่วมสร้าง OpenStreetMap'));
    assert.ok(page.includes('ODbL 1.0'));
  });

  /*
    The owner proves nothing by typing. The proof is that we ring the number
    that was already public before we met them - so where we hold one, the
    journey is a button and no field at all.
  */
  it('asks for nothing when it already holds a phone number', () => {
    // Act
    const page = claimPage({ listing: base });

    // Assert
    assert.ok(page.includes('ไม่ต้องกรอกอะไรเลย'));
    assert.ok(page.includes('name="contact"') && page.includes('type="hidden"'));
    assert.equal(page.includes('id="contact"'), false, 'no visible phone field');
    assert.ok(page.includes('นี่ร้านของฉัน'));
  });

  it('asks for exactly one field when it has no phone number', () => {
    // Act
    const page = claimPage({ listing: { ...base, phone: null } });

    // Assert
    assert.ok(page.includes('ขอเบอร์เดียว'));
    assert.ok(page.includes('id="contact"'));
    // the note is the only other input, and it is optional
    assert.equal((page.match(/required/g) ?? []).length, 1);
  });

  it('offers removal with no reason asked', () => {
    // Act / Assert
    const page = claimPage({ listing: base });
    assert.ok(page.includes('ไม่ต้องให้เหตุผล'));
    assert.ok(page.includes('/claim/abc/remove'));
  });

  it('shows no claim form once an owner holds it', () => {
    // Act
    const page = claimPage({ listing: { ...base, claim_state: 'claimed' } });

    // Assert
    assert.ok(page.includes('เจ้าของยืนยันหน้านี้แล้ว'));
    assert.equal(page.includes('นี่ร้านของฉัน'), false);
  });

  it('still refuses to vouch for a page somebody has claimed but nobody has checked', () => {
    // Act
    const page = claimPage({ listing: { ...base, claim_state: 'claim_pending' } });

    // Assert
    assert.ok(page.includes('ยังไม่ได้รับรอง'));
    assert.equal(page.includes('นี่ร้านของฉัน'), false);
  });

  it('tells the claimant a person will check, not a system', () => {
    // Act
    const page = claimPage({ listing: base, sent: true });

    // Assert
    assert.ok(page.includes('คนที่ยืนยันต้องเป็นคน ไม่ใช่ระบบ'));
  });

  it('shows the Thai name first and the English name beside it', () => {
    // Act
    const page = claimPage({
      listing: { ...base, name_th: 'ลีลาวดี เกสต์เฮาส์', name: 'Lee Lawadee Guesthouse' },
    });

    // Assert
    assert.ok(page.indexOf('ลีลาวดี เกสต์เฮาส์') < page.indexOf('Lee Lawadee Guesthouse'));
  });

  /*
    The page argues "no account, nothing to fill in". The console's own chrome
    puts a Sign in link across the top of it, and a language switcher whose
    cookie lives under /console and cannot reach here. Caught by looking at the
    rendered page, not by any assertion that existed before it.
  */
  it('carries none of the console chrome a stranger should never see', () => {
    // Act
    const page = claimPage({ listing: base });

    // Assert
    assert.equal(page.includes('เข้าสู่ระบบ'), false, 'no Sign in');
    assert.equal(page.includes('class="lang"'), false, 'no language switcher');
    assert.equal(page.includes('class="nav"'), false, 'no console nav');
  });

  it('puts the shop in the brand slot, not our product name', () => {
    // Act
    const page = claimPage({ listing: { ...base, name: 'Lee Lawadee Guesthouse' } });

    // Assert
    assert.ok(page.includes('<div class="brand">Lee Lawadee Guesthouse</div>'));
  });

  it('escapes a name that carries markup', () => {
    // Act
    const page = claimPage({ listing: { ...base, name: '<script>alert(1)</script>' } });

    // Assert
    assert.equal(page.includes('<script>alert(1)</script>'), false);
    assert.ok(page.includes('&lt;script&gt;'));
  });
});
