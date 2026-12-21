import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LINE_INPUT_MAX,
  PROMOTE_MIN_DESCRIPTION,
  PROMOTE_STEPS,
  lineIdProblem,
  lineUrl,
  promoteDoneCount,
  promoteReady,
  promoteStepDone,
  promoteSteps,
  promoteVisibility,
  readLineId,
  type PromoteProfile,
} from './promote-profile.ts';

const complete = (): PromoteProfile => ({
  name: 'บ้านสวนสีชัง',
  category: 'ที่พัก',
  description: 'บ้านพักริมทะเลเงียบสงบ มีจักรยานให้ยืมฟรีทุกห้อง',
  whereLabel: '44/2 ถนนอัษฎางค์ เกาะสีชัง',
  needsAddress: true,
  hasPin: true,
  hasPhoto: true,
  phone: '038 216 123',
  lineId: 'baansuan',
});

/* ------------------------------------------------------------------ LINE -- */

test('A PASTED LINE LINK IS READ AS THE ID INSIDE IT', () => {
  // What LINE's own share sheet puts on the clipboard.
  assert.equal(readLineId('https://line.me/ti/p/~somchai'), 'somchai');
  assert.equal(readLineId('https://line.me/R/ti/p/~somchai'), 'somchai');
  assert.equal(readLineId('line.me/ti/p/~somchai'), 'somchai');
  // A link with the tracking tail those links often carry.
  assert.equal(readLineId('https://line.me/ti/p/~somchai?oat_content=url'), 'somchai');
});

test("AN OFFICIAL ACCOUNT KEEPS ITS @, because the two open different URLs", () => {
  assert.equal(readLineId('@baansuan'), '@baansuan');
  assert.equal(readLineId('https://line.me/R/ti/p/@baansuan'), '@baansuan');
  assert.equal(lineUrl('@baansuan'), 'https://line.me/R/ti/p/@baansuan');
  assert.equal(lineUrl('baansuan'), 'https://line.me/R/ti/p/~baansuan');
});

test('AN ENCODED @ OR ~ IN A LINK IS STILL READ', () => {
  assert.equal(readLineId('https://line.me/R/ti/p/%40baansuan'), '@baansuan');
  assert.equal(readLineId('https://line.me/ti/p/%7Esomchai'), 'somchai');
});

test('A LINK WITH NO ID IN IT IS REFUSED, not stored as an ID that opens nobody', () => {
  /*
    The "share my QR" link carries a case-sensitive code. Read as an ID it was
    lower-cased and saved, and the Chat button opened a stranger or nothing.
  */
  for (const link of [
    'https://line.me/ti/p/AbCdEf123_', 'line.me/ti/p/AbCdEf123_', 'https://lin.ee/abc123',
    'https://line.me/ti/g/AbCdEf', 'https://line.me/ti/p/~50%off',
  ]) {
    const problem = lineIdProblem(link);
    assert.ok(problem, link);
    assert.ok((problem.zh ?? '').length > 0);
    assert.match(problem.en, /does not contain your LINE ID/, link);
    assert.equal(lineUrl(link), null, link);
  }
});

test('A LINE ID IS LOWER-CASED AND TRIMMED', () => {
  assert.equal(readLineId('  BaanSuan  '), 'baansuan');
});

test('WHAT IS NOT AN ID NEVER BECOMES A LINK', () => {
  /*
    `lineIdProblem` refuses these, so a row like them can only be free text a
    guide typed before it existed. A button made from one opens nobody.
  */
  for (const old of ['a b/c', 'Line: Somchai', 'ไกด์สมชาย', '@@x', '~abc']) {
    assert.equal(lineUrl(old), null, old);
  }
});

test('BLANK IS NOT A PROBLEM: a shop that only takes phone calls is a shop', () => {
  assert.equal(lineIdProblem(''), null);
  assert.equal(lineIdProblem('   '), null);
  assert.equal(lineUrl(''), null);
});

test('A LINE ID THAT CANNOT EXIST IS REFUSED, in all three languages', () => {
  for (const bad of ['a', 'has space', 'ไทย', 'way-too-long-for-a-line-id-really']) {
    const problem = lineIdProblem(bad);
    assert.ok(problem, bad);
    assert.ok(problem.en.length > 0 && problem.th.length > 0 && (problem.zh ?? '').length > 0);
  }
  assert.equal(lineIdProblem('somchai'), null);
  assert.equal(lineIdProblem('som.chai_01-x'), null);
});

test('A VALUE LONGER THAN THE FIELD ACCEPTS IS REFUSED BEFORE IT IS PARSED', () => {
  assert.ok(lineIdProblem('x'.repeat(LINE_INPUT_MAX + 1)));
});

test('A SHARE LINK WITH A LONG TRACKING TAIL IS STILL ACCEPTED', () => {
  /*
    The reason the cap is not the length of a LINE ID. This link is 60-odd
    characters and is the commonest correct answer there is.
  */
  const pasted = 'https://line.me/R/ti/p/~baansuan?oat_content=url&oat__id=1234567890';
  assert.equal(lineIdProblem(pasted), null);
  assert.equal(readLineId(pasted), 'baansuan');
});

/* ------------------------------------------------------------ the steps -- */

test('A COMPLETE PROFILE HAS ALL FOUR STEPS DONE', () => {
  const profile = complete();
  assert.equal(promoteDoneCount(profile), PROMOTE_STEPS.length);
  assert.equal(promoteReady(profile), true);
  assert.deepEqual(promoteSteps(profile).map((step) => step.key), [...PROMOTE_STEPS]);
});

test('NO PHOTO IS THE FIRST THING MISSING', () => {
  const profile = { ...complete(), hasPhoto: false };
  assert.equal(promoteStepDone(profile, 'photo'), false);
  assert.equal(promoteReady(profile), false);
  assert.equal(promoteDoneCount(profile), 3);
});

test('A ONE-WORD DESCRIPTION IS NOT A DESCRIPTION', () => {
  assert.equal(promoteStepDone({ ...complete(), description: 'ดี' }, 'about'), false);
  assert.equal(promoteStepDone({ ...complete(), description: 'x'.repeat(PROMOTE_MIN_DESCRIPTION) }, 'about'), true);
});

test('EITHER CONTACT IS ENOUGH, and neither is not', () => {
  assert.equal(promoteStepDone({ ...complete(), lineId: '' }, 'contact'), true);
  assert.equal(promoteStepDone({ ...complete(), phone: '' }, 'contact'), true);
  assert.equal(promoteStepDone({ ...complete(), phone: '', lineId: '' }, 'contact'), false);
  assert.equal(promoteStepDone({ ...complete(), phone: '   ', lineId: '  ' }, 'contact'), false);
});

test('A BUSINESS WITH NO PREMISES IS NOT ASKED FOR AN ADDRESS', () => {
  // A guide meets people; there is no door to send anybody to.
  const guide: PromoteProfile = { ...complete(), category: 'ไกด์นำเที่ยว', needsAddress: false, whereLabel: '' };
  assert.equal(promoteStepDone(guide, 'where'), true);
  assert.equal(promoteReady(guide), true);
  // A shop with a door is.
  assert.equal(promoteStepDone({ ...complete(), whereLabel: '' }, 'where'), false);
});

test('EVERY CATEGORY IS ASKED THE SAME FOUR THINGS', () => {
  const categories = ['ที่พัก', 'ร้านอาหาร', 'ร้านขายของ', 'เช่ารถ', 'เสริมสวย', 'ตัดผม', 'อื่นๆ'];
  for (const category of categories) {
    const profile = { ...complete(), category };
    assert.deepEqual(
      promoteSteps(profile).map((step) => step.key),
      [...PROMOTE_STEPS],
      category,
    );
    assert.equal(promoteReady(profile), true, category);
  }
});

/* ------------------------------------------------------------ the copy -- */

test('A HIDDEN PROFILE IS TOLD IT IS HIDDEN, however complete it is', () => {
  const said = promoteVisibility(complete(), 'hidden');
  assert.match(said.th, /ซ่อน/);
});

test('A LIVE BUT UNFINISHED PROFILE IS TOLD IT IS ALREADY VISIBLE', () => {
  /*
    The point of the whole file. Being visible is not the reward for finishing
    the list - it already happened - so the sentence must not imply travellers
    are waiting on the operator's homework.
  */
  const said = promoteVisibility({ ...complete(), hasPhoto: false }, 'live');
  assert.match(said.en, /already find you/);
});

test('A FINISHED PROFILE IS NOT TOLD TO KEEP GOING', () => {
  const said = promoteVisibility(complete(), 'live');
  assert.match(said.en, /complete/);
});

test('A FORM NOBODY HAS SAVED IS NOT CALLED HIDDEN, AND NOT CALLED VISIBLE', () => {
  /*
    Both of the other two sentences are false on a blank new form: there is no
    switch to flip, and nobody can find a row that does not exist. Saying
    either sends an operator looking for a problem they do not have.
  */
  const said = promoteVisibility(complete(), 'unsaved');
  assert.doesNotMatch(said.en, /already find you/);
  assert.doesNotMatch(said.th, /ซ่อน/);
  assert.match(said.en, /saved/);
});

/* --------------------------------------------------------------- the pin -- */

test('AN ADDRESS WITHOUT A PIN IS NOT A FINISHED "WHERE"', () => {
  /*
    The bug this exists to stop. `saveShop` refuses a listing whose point is
    missing or outside its area (INVALID_LOCATION), and the checklist used to
    tick this step off the typed address alone - so an owner was told three of
    four were done, pressed save, and was refused over a field the checklist
    had never mentioned.
  */
  const typedButNotPlaced: PromoteProfile = { ...complete(), hasPin: false };
  assert.equal(promoteStepDone(typedButNotPlaced, 'where'), false);
  assert.equal(promoteReady(typedButNotPlaced), false);
  assert.equal(promoteDoneCount(typedButNotPlaced), 3);
});

test('a pin without an address is not finished either', () => {
  const placedButNotTyped: PromoteProfile = { ...complete(), whereLabel: '  ' };
  assert.equal(promoteStepDone(placedButNotTyped, 'where'), false);
});

test('a guide is asked for neither, having no premises', () => {
  const guide: PromoteProfile = {
    ...complete(), category: 'ไกด์นำเที่ยว', needsAddress: false, whereLabel: '', hasPin: false,
  };
  assert.equal(promoteStepDone(guide, 'where'), true);
  assert.equal(promoteReady(guide), true);
});
