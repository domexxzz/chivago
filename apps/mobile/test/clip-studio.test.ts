import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { act, createElement as h } from 'react';

import type { Picked } from '../src/clips/picked.ts';
import { refusalOf, type Refusal } from '../src/clips/studio/camera.ts';
import { kindFor, plainKind } from '../src/clips/studio/recorder.ts';
import type { MakeRig, Opened, Rig } from '../src/clips/studio/rig.ts';
import { FIRST_SETTINGS, needsMic, type Settings } from '../src/clips/studio/settings.ts';
import { beginAt, type Sound } from '../src/clips/studio/sounds.ts';
import { ClipStudio, type StudioTools } from '../src/components/clips/studio/ClipStudio.tsx';
import { mount, type Mounted } from './interact.ts';

const ON: Opened = { is: 'on', facing: 'environment', torch: false };

/** A camera made of nothing, which writes down what it is told. */
function fakeRig(opens: Opened = ON) {
  const did: string[] = [];
  const answers = { hears: true, opens: async () => {}, opened: opens, blob: new Blob(['film'], { type: 'video/mp4' }), breaks: false };
  let lost: (why: Refusal) => void = () => {};
  const rig: Rig = {
    open: async (facing, mic) => { did.push(`open ${facing}${mic ? ' with mic' : ''}`); await answers.opens(); return answers.opened; },
    shut: () => { did.push('shut'); },
    listen: async (on) => { did.push(`mic ${on}`); return on && answers.hears; },
    look: () => {}, resize: ({ w, h: tall }) => { did.push(`size ${w}x${tall}`); },
    torch: async (on) => { did.push(`lamp ${on}`); return true; },
    wake: () => {},
    stills: (size, views) => { if (size.w > 96) did.push(`still ${size.w}x${size.h}`); return views.map((_, i) => ({ toDataURL: () => `data:${i}` }) as unknown as HTMLCanvasElement); },
    compose: async (shots, layout) => { did.push(`compose ${shots.length} ${layout}`); return new Blob(['photo'], { type: 'image/jpeg' }); },
    film: (sound, mic) => { did.push(`film ${sound?.key ?? 'no sound'}${mic ? ' with mic' : ''}`); },
    hold: () => { did.push('hold'); },
    finish: async () => { did.push('finish'); if (answers.breaks) throw new Error('broke'); return answers.blob; },
    drop: () => { did.push('drop'); },
    close: () => { did.push('close'); },
  };
  const makeRig: MakeRig = (parts) => { lost = parts.onLost; return rig; };
  return { did, answers, makeRig, lose: (why: Refusal = 'busy') => lost(why) };
}

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }); let now = 0; mock.method(performance, 'now', () => now); clock.move = (ms) => { now += ms; }; });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });
const clock = { move: (_ms: number) => {} };
/** Time goes by, a tenth of a second at a time. */
const pass = async (ms: number) => {
  for (let gone = 0; gone < ms; gone += 100) {
    await act(async () => { clock.move(100); mock.timers.tick(100); await Promise.resolve(); });
  }
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
};

/** How many loading wheels are on the page. */
const wheels = ({ root }: Mounted) => root.findAll((n) => (n.type as unknown) === 'ActivityIndicator' || n.props.role === 'progressbar').length;

async function studio({ rig = fakeRig(), settings = {}, cameras = 2, guest = false, able = true }: {
  rig?: ReturnType<typeof fakeRig>; settings?: Partial<Settings>; cameras?: number; guest?: boolean; able?: boolean;
} = {}) {
  const went: string[] = [];
  const made: Picked[] = [];
  const set = { now: { ...FIRST_SETTINGS, ...settings } };
  const drawn: string[] = [];
  const tools: StudioTools = { able, makeRig: rig.makeRig, cameras: async () => cameras, drawCard: async (words, paper) => { drawn.push(`${words} on ${paper.key}`); return new Blob(['card'], { type: 'image/jpeg' }); } };
  const page = () => h(ClipStudio, {
    settings: set.now, songs: { coming: null, lost: false, giveUp: () => {}, fetchSong: async () => null }, guest, tools, onSet: (change) => { set.now = { ...set.now, ...change }; again(); },
    onClose: () => went.push('close'), onMade: (film) => made.push(film), onPick: (from, want) => went.push(`pick ${want} from ${from}`),
    onIdeas: () => went.push('ideas'), onWatch: () => went.push('watch'),
  });
  let ui: Mounted | null = null;
  const again = () => act(() => { ui?.renderer.update(page()); });
  ui = mount(page());
  await pass(0);
  return { ui, rig, went, made, set, drawn };
}

describe('every part of the camera page', () => {
  test('the sound, the other camera, the tools, the kinds, the effects, the phone\'s own pictures and the three pages are all there', async () => {
    const { ui } = await studio();
    for (const label of [
      'Close the camera', 'Add sound', 'Switch camera',
      'Light: off', 'Timer: off', 'Collage: off', 'Soften skin: off', 'Script: off', 'More tools and their names',
      '60 sec', '15 sec', 'Photo', 'Text', 'Start filming', 'Effect: Bright day', 'Effect: Fisheye',
      'Choose a clip or photo', 'Camera', 'Create', 'LIVE',
    ]) assert.ok(ui.find(label), `no "${label}"`);
    ui.unmount();
  });

  test('the arrow shows two more tools and the name of every one', async () => {
    const { ui } = await studio();
    assert.doesNotMatch(ui.text(), /Soften skin/);
    await ui.press('More tools and their names');
    assert.match(ui.text(), /Soften skin/);
    assert.ok(ui.find('Grid: off') && ui.find('Zoom: 1×'));
    ui.unmount();
  });

  describe('while the camera opens', () => {
    /** A page whose camera has not come, and the way to say it has. */
    const waiting = async () => {
      const rig = fakeRig();
      let come = () => {};
      rig.answers.opens = () => new Promise<void>((done) => { come = done; });
      const { ui } = await studio({ rig });
      return { ui, arrives: async (opened: Opened) => { rig.answers.opened = opened; come(); await pass(100); } };
    };

    test('one that comes in good time is not talked about', async () => {
      const { ui, arrives } = await waiting();
      await pass(3500);
      assert.doesNotMatch(ui.text(), /press Allow/);
      await arrives(ON);
      await pass(5000);
      assert.doesNotMatch(ui.text(), /press Allow/);
      ui.unmount();
    });

    test('one that does not come is said in words, and never with a wheel, whichever way they came', async () => {
      const { ui, arrives } = await waiting();
      const late = async (when: string) => {
        assert.doesNotMatch(ui.text(), /press Allow/, `too soon ${when}`);
        assert.equal(wheels(ui), 0, `a wheel ${when}`);
        await pass(4500);
        assert.match(ui.text(), /press Allow/, when);
        assert.equal(wheels(ui), 0, `a wheel ${when}`);
      };
      await late('on the way in');
      await arrives(ON);
      assert.doesNotMatch(ui.text(), /press Allow/);
      await ui.press('LIVE');
      await ui.press('Camera');
      await pass(0);
      await late('on the way back from another page');
      await arrives({ is: 'refused', why: 'busy' });
      await ui.pressText(/^Try again$/);
      await pass(0);
      await late('on another try');
      await arrives(ON);
      assert.doesNotMatch(ui.text(), /press Allow/);
      ui.unmount();
    });
  });

  test('leaving turns the camera off', async () => {
    const { ui, rig } = await studio();
    ui.unmount();
    assert.equal(rig.did.at(-1), 'close');
  });
});

describe('filming', () => {
  test('press to film, press to stop, go on, and use it: one clip as long as what was filmed', async () => {
    const { ui, rig, made } = await studio();
    await ui.press('Start filming');
    await pass(3000);
    assert.match(ui.text(), /0:03 \/ 1:00/);
    await ui.press('Pause filming');
    await pass(9000);
    assert.match(ui.text(), /0:03/, 'the clock ran while it was stopped');
    await ui.press('Go on filming');
    await pass(2000);
    await ui.press('Use this clip');
    await pass(0);
    assert.deepEqual(rig.did.filter((d) => /film|hold|finish/.test(d)), ['film no sound with mic', 'hold', 'film no sound with mic', 'finish']);
    assert.equal(made.length, 1);
    assert.equal(made[0]!.kind, 'video');
    assert.equal(made[0]!.name, 'clip.mp4');
    assert.equal(Math.round(made[0]!.duration!), 5);
    ui.unmount();
  });

  test('a fifteen second clip stops itself, once', async () => {
    const { ui, rig, made } = await studio({ settings: { mode: 'short' } });
    await ui.press('Start filming');
    await pass(16_000);
    assert.equal(rig.did.filter((d) => d === 'finish').length, 1);
    assert.equal(Math.round(made[0]!.duration!), 15);
    ui.unmount();
  });

  test('the limit and the tick pressed in the same moment make one clip', async () => {
    const { ui, rig, made } = await studio({ settings: { mode: 'short' } });
    await ui.press('Start filming');
    await pass(14_900);
    const done = ui.root.findAll((n) => n.props.accessibilityLabel === 'Use this clip' && n.props.onPress)[0]!.props.onPress as () => void;
    await act(async () => { clock.move(100); mock.timers.tick(100); done(); done(); });
    await pass(0);
    assert.equal(rig.did.filter((d) => d === 'finish').length, 1);
    assert.equal(made.length, 1);
    ui.unmount();
  });

  test('with no microphone it says the clip will have no voice, and not when a song was chosen instead', async () => {
    const rig = fakeRig();
    rig.answers.hears = false;
    const { ui } = await studio({ rig });
    assert.match(ui.text(), /your voice will not be in the clip/);
    await ui.press('Photo');
    await pass(0);
    assert.doesNotMatch(ui.text(), /your voice will not be in the clip/);
    ui.unmount();
  });

  test('a slip of the thumb is not a clip, and is said to be one', async () => {
    const { ui, made } = await studio();
    await ui.press('Start filming');
    await pass(300);
    await ui.press('Use this clip');
    assert.match(ui.text(), /at least a second/);
    assert.equal(made.length, 0);
    assert.ok(ui.find('Go on filming'), 'what there was of it was thrown away');
    ui.unmount();
  });

  test('while it films there is nothing to press but stop and done', async () => {
    const { ui } = await studio();
    await ui.press('Start filming');
    for (const gone of ['Add sound', 'Switch camera', 'Timer: off', 'Photo', 'Choose a clip or photo', 'LIVE']) assert.equal(ui.find(gone), undefined, gone);
    ui.unmount();
  });

  test('a clip that could not be saved says so and leaves the camera ready', async () => {
    const { ui, rig, made } = await studio();
    mock.method(console, 'warn', () => {});
    rig.answers.breaks = true;
    await ui.press('Start filming');
    await pass(2000);
    await ui.press('Use this clip');
    await pass(0);
    assert.match(ui.text(), /was not saved/);
    assert.ok(ui.find('Start filming'));
    assert.equal(made.length, 0);
    ui.unmount();
  });

  test('closing halfway asks first, and keeping it keeps it', async () => {
    const { ui, went, rig } = await studio();
    await ui.press('Start filming');
    await pass(2000);
    await ui.press('Pause filming');
    await ui.press('Close the camera');
    assert.deepEqual(went, []);
    await ui.pressText(/^Keep it$/);
    assert.ok(ui.find('Go on filming'));
    await ui.press('Close the camera');
    await ui.pressText(/^Throw it away and leave$/);
    assert.deepEqual(went, ['close']);
    assert.ok(rig.did.includes('drop'));
    ui.unmount();
  });
});

describe('the timer', () => {
  test('counts down before it films, and a second press stops the count', async () => {
    const { ui, rig } = await studio();
    await ui.press('Timer: off');
    await ui.press('Start filming');
    await pass(1000);
    assert.match(ui.text(), /\b2\b/);
    await ui.press('Stop the countdown');
    await pass(5000);
    assert.ok(!rig.did.some((d) => d.startsWith('film')));
    await ui.press('Start filming');
    await pass(3000);
    assert.ok(rig.did.some((d) => d.startsWith('film')));
    ui.unmount();
  });

  test('goes three, ten, and off again', async () => {
    const { ui } = await studio();
    await ui.press('Timer: off');
    await ui.press('Timer: 3 s');
    await ui.press('Timer: 10 s');
    assert.ok(ui.find('Timer: off'));
    ui.unmount();
  });
});

describe('a photo', () => {
  test('one press is one photo, and the microphone is not open for it', async () => {
    const { ui, rig, made } = await studio({ settings: { mode: 'photo' } });
    assert.equal(rig.did.find((d) => d.startsWith('open')), 'open environment');
    await ui.press('Take a photo');
    await pass(0);
    assert.deepEqual(rig.did.filter((d) => /still|compose/.test(d)), ['still 1080x1920', 'compose 1 one']);
    assert.equal(made[0]!.kind, 'image');
    ui.unmount();
  });

  test('a collage waits for every space, and each is taken in its own shape', async () => {
    const { ui, rig, made } = await studio({ settings: { mode: 'photo' } });
    await ui.press('Collage: off');
    await ui.press('Two, one above the other');
    await ui.press('Take photo 1 of 2');
    await pass(0);
    assert.equal(made.length, 0);
    await ui.press('Take photo 2 of 2');
    await pass(0);
    assert.deepEqual(rig.did.filter((d) => /still|compose/.test(d)), ['still 1080x960', 'still 1080x960', 'compose 2 rows']);
    assert.equal(made.length, 1);
    ui.unmount();
  });

  test('choosing a collage from a clip changes to photo and says so', async () => {
    const { ui, set } = await studio();
    await ui.press('Collage: off');
    await ui.press('Four');
    assert.equal(set.now.mode, 'photo');
    assert.match(ui.text(), /a collage is a photo/);
    ui.unmount();
  });

  test('with no lamp the screen lights up before the picture is taken', async () => {
    const { ui, rig } = await studio({ settings: { mode: 'photo' } });
    await ui.press('Light: off');
    assert.match(ui.text(), /no lamp/);
    await ui.press('Take a photo');
    assert.ok(!rig.did.some((d) => d.startsWith('still')), 'it was taken in the dark');
    await pass(500);
    assert.ok(rig.did.some((d) => d.startsWith('still')));
    ui.unmount();
  });

  test('a camera with a lamp has it turned on', async () => {
    const { ui, rig } = await studio({ rig: fakeRig({ ...ON, torch: true } as Opened) });
    await ui.press('Light: off');
    await pass(0);
    assert.ok(rig.did.includes('lamp true'));
    ui.unmount();
  });
});

describe('words on a card', () => {
  test('are drawn on the paper chosen, with the camera off', async () => {
    const { ui, rig, made, drawn } = await studio();
    await ui.press('Text');
    assert.equal(rig.did.at(-1) === 'shut' || rig.did.includes('shut'), true);
    await ui.type('  ทะเลวันนี้ใสมาก ', 'Words on the card');
    await ui.press('Paper: Sand');
    await ui.press('Use this card');
    await pass(0);
    assert.deepEqual(drawn, ['ทะเลวันนี้ใสมาก on sand']);
    assert.equal(made[0]!.kind, 'image');
    ui.unmount();
  });

  test('an empty card cannot be used', async () => {
    const { ui } = await studio({ settings: { mode: 'text' } });
    assert.equal(ui.root.findAll((n) => n.props.accessibilityLabel === 'Use this card')[0]!.props.disabled, true);
    ui.unmount();
  });
});

describe('the rest of the tools', () => {
  test('the wheel brings the effect that was pressed to the middle, and names it', async () => {
    mock.timers.reset();
    const { ui, set } = await studio();
    await ui.press('Effect: Bright day');
    await act(async () => { await new Promise((done) => { setTimeout(done, 400); }); });
    assert.equal(set.now.effect, 1);
    ui.unmount();
  });

  test('a script is shown over the picture, and taken off again', async () => {
    const { ui } = await studio();
    await ui.press('Script: off');
    await ui.type('สวัสดีจากเกาะสีชัง', 'Words to read out');
    await ui.pressText(/^Show it on the camera$/);
    assert.match(ui.text(), /สวัสดีจากเกาะสีชัง/);
    await ui.press('Script: on');
    await ui.pressText(/^Take it off$/);
    assert.doesNotMatch(ui.text(), /สวัสดีจากเกาะสีชัง/);
    ui.unmount();
  });

  test('the other camera is asked for, and a device with one says it has one', async () => {
    const { ui, rig } = await studio();
    await ui.press('Switch camera');
    await pass(0);
    assert.ok(rig.did.includes('open user with mic'));
    ui.unmount();
    const one = await studio({ cameras: 1 });
    await one.ui.press('Switch camera');
    await pass(0);
    assert.match(one.ui.text(), /only one camera/);
    one.ui.unmount();
  });

  describe('while one camera gives way to the other', () => {
    /** A camera being turned round, and the way to say the other one has come. */
    const turning = async (settings: Partial<Settings> = {}) => {
      const page = await studio({ settings });
      let come = () => {};
      page.rig.answers.opens = () => new Promise<void>((done) => { come = done; });
      await page.ui.press('Switch camera');
      await pass(0);
      return { ...page, come: async (opened: Opened = { ...ON, facing: 'user' } as Opened) => { page.rig.answers.opened = opened; come(); await pass(400); } };
    };
    const canvas = ({ root }: Mounted) => root.findAll((n) => (n.type as unknown) === 'canvas')[0]!.props.style as { transform: string; filter: string };

    test('the last picture stays, soft, and goes round to face the way the next one will', async () => {
      const { ui, come } = await turning();
      assert.match(canvas(ui).filter, /blur/);
      assert.match(canvas(ui).transform, /rotateY\(180deg\)/);
      await come();
      assert.equal(canvas(ui).filter, 'none');
      assert.match(canvas(ui).transform, /rotateY\(180deg\) scale\(1\)/);
      ui.unmount();
    });

    test('nothing goes away and nothing is said to be loading', async () => {
      const { ui, come } = await turning();
      for (const label of ['Switch camera', 'Timer: off', 'Effect: Bright day', 'Start filming', 'Choose a clip or photo']) assert.ok(ui.find(label), `"${label}" went away`);
      assert.doesNotMatch(ui.text(), /Opening the camera/);
      await come();
      ui.unmount();
    });

    test('however slow it is there is never a wheel over the picture', async () => {
      const { ui, come } = await turning();
      for (let second = 1; second <= 10; second += 1) {
        await pass(1000);
        assert.equal(wheels(ui), 0, `a wheel after ${second} s`);
        assert.match(canvas(ui).filter, /blur/);
      }
      await come();
      ui.unmount();
    });

    test('a slow phone is left in peace, and one that does not answer is explained: it may be asking', async () => {
      const { ui, come } = await turning();
      await pass(3500);
      assert.doesNotMatch(ui.text(), /press Allow/);
      await pass(1000);
      assert.match(ui.text(), /press Allow/);
      await come();
      assert.doesNotMatch(ui.text(), /press Allow/);
      ui.unmount();
    });

    test('a second press does not ask for a third camera', async () => {
      const { ui, rig, come } = await turning();
      await ui.press('Switch camera');
      await pass(0);
      assert.equal(rig.did.filter((d) => d.startsWith('open')).length, 2);
      await come();
      await ui.press('Switch camera');
      await pass(0);
      assert.equal(rig.did.filter((d) => d.startsWith('open')).length, 3);
      ui.unmount();
    });

    test('one that is refused, or lost on the way, says so', async () => {
      const refused = await turning();
      await refused.come({ is: 'refused', why: 'busy' });
      assert.match(refused.ui.text(), /The camera stopped/);
      refused.ui.unmount();
      const lost = await turning();
      await act(async () => { lost.rig.lose('blank'); });
      await lost.come();
      assert.match(lost.ui.text(), /The picture went away/);
      lost.ui.unmount();
    });

    test('leaving for another page turns it off, and its answer comes too late', async () => {
      const { ui, come } = await turning();
      await ui.press('LIVE');
      await come();
      await ui.press('Camera');
      await pass(4500);
      assert.match(ui.text(), /Opening the camera/);
      ui.unmount();
    });
  });

  test('the microphone is open only when it will be heard', () => {
    const sound = { key: 'waves' } as Sound;
    assert.equal(needsMic(FIRST_SETTINGS), true);
    assert.equal(needsMic({ ...FIRST_SETTINGS, sound }), false);
    assert.equal(needsMic({ ...FIRST_SETTINGS, sound, withMic: true }), true);
    assert.equal(needsMic({ ...FIRST_SETTINGS, mode: 'photo' }), false);
  });

  test('a song can begin later in, but not at its very end', () => {
    const song = { key: 'file:a', from: 0, heard: { duration: 32.4 } } as Sound;
    assert.equal(beginAt(song, 15).from, 15);
    assert.equal(beginAt(song, -5).from, 0);
    assert.equal(beginAt(song, 90).from, 27);
  });
});

describe('the other two pages', () => {
  test('Create leads to the briefs, a card, a collage, a script and what others posted', async () => {
    const { ui, went, set } = await studio();
    await ui.press('Create');
    await ui.press('Filming briefs');
    await ui.press('Watch what others posted');
    assert.deepEqual(went, ['ideas', 'watch']);
    await ui.press('A card of words');
    assert.equal(set.now.mode, 'text');
    ui.unmount();
  });

  test('LIVE says it is not open, and the camera is off while it says so', async () => {
    const { ui, rig } = await studio();
    await ui.press('LIVE');
    await pass(0);
    assert.match(ui.text(), /Live is not open yet/);
    assert.equal(rig.did.filter((d) => /open|shut/.test(d)).at(-1), 'shut');
    await ui.pressText(/^Film a clip$/);
    await pass(0);
    assert.equal(rig.did.filter((d) => /open|shut/.test(d)).at(-1), 'open environment with mic');
    ui.unmount();
  });
});

describe('when there is no camera to be had', () => {
  test('a refusal is explained, can be tried again, and the phone\'s pictures are still there', async () => {
    const { ui, rig, went } = await studio({ rig: fakeRig({ is: 'refused', why: 'denied' }) });
    assert.match(ui.text(), /not allowed/);
    await ui.pressText(/^Choose from this device$/);
    assert.deepEqual(went, ['pick either from library']);
    rig.answers.opened = ON;
    await ui.pressText(/^Try again$/);
    await pass(0);
    assert.ok(ui.find('Start filming'));
    ui.unmount();
  });

  test('a browser that cannot film says that, and the big button still leads somewhere', async () => {
    const { ui, went } = await studio({ rig: { ...fakeRig(), makeRig: () => null } });
    assert.match(ui.text(), /cannot film here/);
    await ui.press('Film now');
    assert.deepEqual(went, ['pick either from library']);
    ui.unmount();
  });

  test('a camera that goes away in the middle keeps what was filmed', async () => {
    const { ui, rig, made } = await studio();
    await ui.press('Start filming');
    await pass(4000);
    await act(async () => { rig.lose(); });
    assert.match(ui.text(), /still here/);
    await ui.press('Use this clip');
    await pass(0);
    assert.equal(Math.round(made[0]!.duration!), 4);
    ui.unmount();
  });

  test('a picture lost in the middle is not blamed on another app', async () => {
    const { ui, rig } = await studio();
    await ui.press('Start filming');
    await pass(2000);
    await act(async () => { rig.lose('blank'); });
    assert.match(ui.text(), /The picture went away/);
    assert.match(ui.text(), /still here/);
    await ui.pressText(/^Try again$/);
    await pass(0);
    assert.ok(ui.find('Go on filming'));
    ui.unmount();
  });

  test('the phone app, which cannot draw here yet, offers nothing that would not work', async () => {
    const { ui } = await studio({ able: false, rig: { ...fakeRig(), makeRig: () => null } });
    assert.equal(ui.find('Add sound'), undefined);
    assert.equal(ui.find('Text'), undefined);
    await ui.press('Create');
    assert.ok(ui.find('Filming briefs'));
    for (const gone of ['A card of words', 'Several shots in one photo', 'Read from a script']) assert.equal(ui.find(gone), undefined, gone);
    ui.unmount();
  });

  test('each way a browser says no is told apart', () => {
    const named = (name: string) => refusalOf(Object.assign(new Error('no'), { name }));
    assert.equal(named('NotAllowedError'), 'denied');
    assert.equal(named('NotFoundError'), 'absent');
    assert.equal(named('NotReadableError'), 'busy');
    assert.equal(named('TypeError'), 'unable');
    assert.equal(named('SecurityError'), 'unable');
  });
});

describe('the file', () => {
  test('is an MP4 where the browser can make one', () => {
    assert.match(kindFor(() => true)!, /^video\/mp4/);
    assert.equal(kindFor((kind) => kind.includes('vp8')), 'video/webm;codecs=vp8,opus');
    assert.equal(kindFor(() => false), undefined);
    assert.equal(plainKind('video/webm;codecs=vp9,opus'), 'video/webm');
    assert.equal(plainKind(''), 'video/mp4');
  });
});
