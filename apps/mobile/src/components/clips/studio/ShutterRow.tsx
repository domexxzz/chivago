/** The row with the big button in the middle of it, and what stands beside it at each moment. */

import React from 'react';
import { View } from 'react-native';
import { Check, RotateCcw } from 'lucide-react-native';

import { EFFECTS, effectAt } from '../../../clips/studio/effects.ts';
import { LAYOUTS, ROWS } from '../../../clips/studio/frame.ts';
import type { Settings } from '../../../clips/studio/settings.ts';
import { isSeeing, type Studio } from '../../../clips/studio/use-studio.ts';
import { t } from '../../../i18n/locale.ts';
import { THROUGH } from '../layers.ts';
import { EffectWheel, Shutter, type ShutterFace } from './EffectWheel.tsx';
import { RoundButton } from './parts.tsx';
import { PaperRow } from './TextCard.tsx';

function shutterWords(studio: Studio, settings: Settings): string {
  const { take, camera, started, shots } = studio;
  const spaces = LAYOUTS[settings.layout].length;
  if (settings.mode === 'text') return t({ en: 'Use this card', th: 'ใช้การ์ดนี้', zh: '使用此卡片' });
  if (take.is === 'counting') return t({ en: 'Stop the countdown', th: 'หยุดนับถอยหลัง', zh: '停止倒计时' });
  if (take.is === 'filming') return t({ en: 'Pause filming', th: 'หยุดพัก', zh: '暂停拍摄' });
  if (settings.mode === 'photo') {
    return spaces > 1
      ? t({ en: `Take photo ${shots.length + 1} of ${spaces}`, th: `ถ่ายช่องที่ ${shots.length + 1} จาก ${spaces}`, zh: `拍摄第 ${shots.length + 1} 格，共 ${spaces} 格` })
      : t({ en: 'Take a photo', th: 'ถ่ายรูป', zh: '拍照' });
  }
  if (camera.is === 'refused' && !started) return t({ en: 'Film now', th: 'ถ่ายตอนนี้', zh: '现在拍摄' });
  return started ? t({ en: 'Go on filming', th: 'ถ่ายต่อ', zh: '继续拍摄' }) : t({ en: 'Start filming', th: 'เริ่มถ่าย', zh: '开始拍摄' });
}

export function ShutterRow({
  studio, settings, wide, drawing, onShoot, onTurn, onPaper, onAgain,
}: {
  studio: Studio; settings: Settings; wide: number; drawing: boolean;
  onShoot: () => void; onTurn: (by: number) => void; onPaper: (paper: number) => void; onAgain: () => void;
}) {
  const { take, camera, started, ms, limit, thumbs } = studio;
  const card = settings.mode === 'text';
  const face: ShutterFace = card ? 'card' : take.is === 'filming' ? 'filming' : take.is === 'counting' ? 'counting' : settings.mode === 'photo' ? 'photo' : 'film';
  const effect = effectAt(settings.effect);
  const button = (
    <Shutter
      face={face} label={shutterWords(studio, settings)} onPress={onShoot}
      part={limit === null ? 0 : ms / 1000 / limit}
      effect={effect === EFFECTS[0] ? undefined : thumbs[EFFECTS.indexOf(effect)]}
      busy={card ? drawing || settings.words.trim() === '' : take.is === 'saving' || (!isSeeing(camera) && !(camera.is === 'refused' && !started))}
    />
  );
  if (card) return <PaperRow paper={settings.paper} onPaper={onPaper}>{button}</PaperRow>;
  if (isSeeing(camera) && take.is === 'idle' && !started) return <View style={{ width: wide }}><EffectWheel wide={wide} at={settings.effect} thumbs={thumbs} onTurn={onTurn}>{button}</EffectWheel></View>;
  const resting = started && (take.is === 'paused' || take.is === 'idle');
  return (
    <View style={[{ height: ROWS.wheel, width: wide, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 34 }, THROUGH]}>
      {resting ? (
        <RoundButton size={54} label={t({ en: 'Start again', th: 'ถ่ายใหม่ตั้งแต่ต้น', zh: '重新拍摄' })} onPress={onAgain} style={{ backgroundColor: 'rgba(60,60,60,0.86)' }}>
          <RotateCcw size={24} color="#FFFFFF" />
        </RoundButton>
      ) : <View style={{ width: 54 }} />}
      {button}
      {limit !== null && started && take.is !== 'saving' && take.is !== 'counting' ? (
        <RoundButton size={54} label={t({ en: 'Use this clip', th: 'ใช้คลิปนี้', zh: '使用此短片' })} onPress={() => { void studio.finish(); }} style={{ backgroundColor: '#FFFFFF' }}>
          <Check size={28} color="#04141C" strokeWidth={2.8} />
        </RoundButton>
      ) : <View style={{ width: 54 }} />}
    </View>
  );
}
