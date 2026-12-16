import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { EditProfileScreen } from '../src/screens/EditProfileScreen.tsx';
import { mountScreen, server, settle } from './interact.ts';
import { control, resetControl } from './stubs/native.mjs';

const account = {
  userId: 'traveller-1', accountType: 'traveller' as const, businessName: null,
  fullName: 'Existing Name', username: 'existing', email: 'existing@example.com',
  phone: '0812345678', bio: 'Existing bio', profilePhotoUrl: null, devices: [],
};

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; resetControl(); });

describe('leaving the edit profile screen', () => {
  test('goes back immediately when nothing changed', async () => {
    let backed = 0;
    const net = server({ 'GET /account': account }); restore = net.restore;
    const ui = await mountScreen(h(EditProfileScreen, { onBack: () => { backed += 1; } }));
    await ui.press('Back');
    assert.equal(backed, 1);
    assert.doesNotMatch(ui.text(), /Unsaved changes/);
    ui.unmount();
  });

  test('offers save, discard, and continue editing after a change', async () => {
    let backed = 0;
    const net = server({ 'GET /account': account }); restore = net.restore;
    const ui = await mountScreen(h(EditProfileScreen, { onBack: () => { backed += 1; } }));
    await ui.type('Changed Name', 'Display name');
    await ui.press('Back');
    assert.match(ui.text(), /Unsaved changes/);
    assert.match(ui.text(), /Save changes/);
    assert.match(ui.text(), /Leave without saving/);
    assert.match(ui.text(), /Continue editing/);
    assert.equal(backed, 0);

    await ui.pressText('Continue editing');
    assert.doesNotMatch(ui.text(), /Would you like to save/);
    await ui.press('Back');
    await ui.pressText('Leave without saving');
    assert.equal(backed, 1);
    ui.unmount();
  });

  test('saves from the prompt before leaving', async () => {
    let saved = 0;
    const net = server({
      'GET /account': account,
      'PUT /account/profile': { ...account, fullName: 'Saved Name' },
    });
    restore = net.restore;
    const ui = await mountScreen(h(EditProfileScreen, { onBack: () => {}, onSaved: () => { saved += 1; } }));
    await ui.type('Saved Name', 'Display name');
    await ui.press('Back');
    await ui.pressText('Save changes');
    assert.equal(saved, 1);
    ui.unmount();
  });
});

describe('an account with no email or phone number', () => {
  const unnamed = { ...account, fullName: null, displayName: null, username: '', email: null, phone: null, bio: null };

  test('can be named, and is not shown boxes it has nowhere to save', async () => {
    let saved = 0;
    const net = server({ 'GET /account': unnamed, 'PUT /account/name': { displayName: 'Dome' } });
    restore = net.restore;
    const ui = await mountScreen(h(EditProfileScreen, { onBack: () => {}, onSaved: () => { saved += 1; } }));
    for (const gone of ['Email', 'Phone number', 'About you']) assert.equal(ui.find(gone), undefined, gone);
    assert.doesNotMatch(ui.text(), /No username set/);
    await ui.type('Dome', 'Display name');
    await ui.pressText('Save changes');
    assert.equal(saved, 1);
    assert.deepEqual(net.calls.filter((c) => c.method === 'PUT').map((c) => [c.path, c.body]), [['/account/name', { name: 'Dome' }]]);
    ui.unmount();
  });

  test('can change only the photo, without being made to choose a name first', async () => {
    let backed = 0;
    control.camera = { canceled: false, assets: [{ uri: 'data:image/jpeg;base64,AA==', mimeType: 'image/jpeg', width: 10, height: 10 }] } as never;
    const net = server({ 'GET /account': unnamed, 'POST /account/profile/photo': { profilePhotoUrl: 'data:image/jpeg;base64,AA==' } });
    restore = net.restore;
    // The browser reads the chosen file with a fetch of its own.
    const answered = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => (url.startsWith('data:') ? new Response('photo') : answered(url, init))) as typeof fetch;
    const ui = await mountScreen(h(EditProfileScreen, { onBack: () => { backed += 1; } }));
    await ui.pressText('CHANGE PROFILE PHOTO');
    await settle();
    assert.match(ui.text(), /Photo changed/);
    await ui.press('Back');
    assert.equal(backed, 1);
    ui.unmount();
  });

  test('a name it already chose is there to change', async () => {
    const net = server({ 'GET /account': { ...unnamed, displayName: 'Dome' } }); restore = net.restore;
    const ui = await mountScreen(h(EditProfileScreen, { onBack: () => {} }));
    assert.equal(ui.find('Display name')?.props.value, 'Dome');
    ui.unmount();
  });
});
