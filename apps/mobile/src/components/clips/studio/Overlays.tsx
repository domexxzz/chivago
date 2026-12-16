/** Words over the picture: the script, the clock, a passing hint, and the note to a guest. None of it is filmed. */

import React from 'react';
import { View } from 'react-native';
import { MicOff } from 'lucide-react-native';

import { ROWS } from '../../../clips/studio/frame.ts';
import type { Settings } from '../../../clips/studio/settings.ts';
import { isSeeing, type Studio } from '../../../clips/studio/use-studio.ts';
import { clock } from '../../../clips/trim.ts';
import { t } from '../../../i18n/locale.ts';
import { Body, Heading } from '../../Type.tsx';
import { Hint, Wash } from './parts.tsx';
import { Prompter } from './Prompter.tsx';

/** Clear of the tools on the right, and of their names when those are shown. */
const RAIL = 62;
const NAMED_RAIL = 124;
const NOTE = { alignSelf: 'flex-start', marginRight: NAMED_RAIL - RAIL, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: 'rgba(4,20,28,0.6)' } as const;

export function Overlays({
  studio, settings, over, hint, guest, top,
}: { studio: Studio; settings: Settings; over: boolean; hint: string | null; guest: boolean; top: number }) {
  const { camera, take, ms, limit, silent } = studio;
  const rolling = limit !== null && (take.is === 'filming' || take.is === 'paused');
  const seeing = isSeeing(camera);
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, pointerEvents: 'none' }}>
      {seeing ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: over ? ROWS.wheel + 70 : 90 }}><Wash from="#000000" to="#000000" thick={[0, over ? 0.7 : 0.4]} /></View> : null}
      {rolling && limit !== null ? <Clock ms={ms} limit={limit} going={take.is === 'filming'} over={over} /> : null}
      <View style={{ position: 'absolute', left: 14, right: RAIL, top: rolling && !over ? top + 32 : top, gap: 10 }}>
        {seeing && settings.script ? <Prompter words={settings.script} pace={settings.pace} ms={ms} /> : null}
        {seeing && silent ? (
          <View role="status" style={{ ...NOTE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <MicOff size={17} color="#FFD54A" />
            <Body size={13} colour="#FFFFFF" style={{ flexShrink: 1 }}>{t({ en: 'No microphone: your voice will not be in the clip', th: 'ไมค์ไม่ได้เปิด คลิปจะไม่มีเสียงพูดของคุณ', zh: '麦克风未开启，短片中不会有你的声音' })}</Body>
          </View>
        ) : null}
        {guest ? (
          <View style={NOTE}>
            <Body size={13} colour="#FFFFFF">
              {t({ en: 'You are a guest: what you post stays on this device until you sign in.', th: 'คุณเป็นผู้เยี่ยมชม โพสต์จะอยู่แค่ในเครื่องนี้จนกว่าจะเข้าสู่ระบบ', zh: '你是访客：登录前，发布的内容只保存在本机。' })}
            </Body>
          </View>
        ) : null}
      </View>
      <View style={{ position: 'absolute', left: 14, right: 14, top: '46%' }}><Hint words={take.is === 'counting' ? null : hint} /></View>
    </View>
  );
}

function Clock({ ms, limit, going, over }: { ms: number; limit: number; going: boolean; over: boolean }) {
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: over ? 14 : 12, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, height: 28, borderRadius: 14, paddingHorizontal: 12, backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: going ? '#F0374B' : '#A3ABAF' }} />
        <Heading size={14} colour="#FFFFFF" style={{ fontVariant: ['tabular-nums'] }}>{`${clock(ms / 1000)} / ${clock(limit)}`}</Heading>
      </View>
    </View>
  );
}
