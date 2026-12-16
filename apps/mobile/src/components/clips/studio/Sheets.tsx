/** The smaller panels: the script, the collage, and the question before anything is thrown away. */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';

import { LAYOUTS, LAYOUT_KEYS, type LayoutKey } from '../../../clips/studio/frame.ts';
import { PACES, SCRIPT_MAX, type Pace } from '../../../clips/studio/prompter.ts';
import { t } from '../../../i18n/locale.ts';
import { color, gutter } from '../../../theme/index.ts';
import { Button } from '../../Button.tsx';
import { Body } from '../../Type.tsx';
import { Sheet } from '../Sheet.tsx';

const PACE_WORDS: Record<Pace, () => string> = {
  slow: () => t({ en: 'Slow', th: 'ช้า', zh: '慢' }),
  plain: () => t({ en: 'Normal', th: 'ปกติ', zh: '正常' }),
  fast: () => t({ en: 'Fast', th: 'เร็ว', zh: '快' }),
};

export function ScriptSheet({
  script, pace, onUse, onClose,
}: { script: string; pace: Pace; onUse: (script: string, pace: Pace) => void; onClose: () => void }) {
  const [words, setWords] = React.useState(script);
  const [speed, setSpeed] = React.useState(pace);
  const title = t({ en: 'Words to read out', th: 'บทพูดหน้ากล้อง', zh: '提词内容' });
  return (
    <Sheet title={title} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 26, gap: 14 }}>
        <Body size={13} colour={color.neutral700}>{t({ en: 'They go up the screen while you film. Nobody sees them in the clip.', th: 'ตัวหนังสือจะเลื่อนขึ้นตอนถ่าย ไม่ติดไปในคลิป', zh: '拍摄时文字会向上滚动，不会出现在短片里。' })}</Body>
        <TextInput
          value={words} onChangeText={setWords} multiline maxLength={SCRIPT_MAX} accessibilityLabel={title}
          placeholder={t({ en: 'Hello from Ko Sichang. Today…', th: 'สวัสดีจากเกาะสีชัง วันนี้…', zh: '大家好，这里是西昌岛。今天……' })} placeholderTextColor={color.neutral600}
          style={{ height: 150, borderRadius: 16, padding: 14, textAlignVertical: 'top', backgroundColor: '#F2F8FA', borderWidth: 1, borderColor: '#D7ECF2', color: color.text, fontSize: 16, lineHeight: 25 }}
        />
        <View accessibilityRole="radiogroup" accessibilityLabel={t({ en: 'How fast', th: 'ความเร็ว', zh: '速度' })} style={{ flexDirection: 'row', gap: 8 }}>
          {PACES.map((key) => (
            <Pressable key={key} onPress={() => setSpeed(key)} accessibilityRole="radio" aria-checked={key === speed} accessibilityLabel={PACE_WORDS[key]()} style={{ flex: 1, minHeight: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: key === speed ? '#005BBB' : '#E4F0FA' }}>
              <Body size={14} colour={key === speed ? '#FFFFFF' : '#005BBB'}>{PACE_WORDS[key]()}</Body>
            </Pressable>
          ))}
        </View>
        <Button label="Show it on the camera" thai="ขึ้นหน้ากล้อง" chinese="显示在相机上" disabled={words.trim() === ''} onPress={() => onUse(words.trim(), speed)} />
        {script ? <Button label="Take it off" thai="เอาบทออก" chinese="移除" variant="secondary" onPress={() => onUse('', speed)} /> : null}
      </View>
    </Sheet>
  );
}

const LAYOUT_WORDS: Record<LayoutKey, () => string> = {
  one: () => t({ en: 'One picture', th: 'ช่องเดียว', zh: '单张' }),
  rows: () => t({ en: 'Two, one above the other', th: 'สองช่อง บน–ล่าง', zh: '上下两格' }),
  columns: () => t({ en: 'Two, side by side', th: 'สองช่อง ซ้าย–ขวา', zh: '左右两格' }),
  three: () => t({ en: 'Three rows', th: 'สามช่อง', zh: '三格' }),
  four: () => t({ en: 'Four', th: 'สี่ช่อง', zh: '四格' }),
};

export function LayoutSheet({ layout, onUse, onClose }: { layout: LayoutKey; onUse: (layout: LayoutKey) => void; onClose: () => void }) {
  const title = t({ en: 'Several shots in one photo', th: 'รวมหลายภาพในรูปเดียว', zh: '多张拼成一张' });
  return (
    <Sheet title={title} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 30, gap: 14 }}>
        <Body size={13} colour={color.neutral700}>{t({ en: 'Press the big button once for each space.', th: 'กดปุ่มถ่ายทีละช่องจนครบ', zh: '每格按一次拍摄按钮。' })}</Body>
        <View accessibilityRole="radiogroup" accessibilityLabel={title} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {LAYOUT_KEYS.map((key) => {
            const on = key === layout;
            return (
              <Pressable key={key} onPress={() => onUse(key)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={LAYOUT_WORDS[key]()} style={({ pressed }) => ({ width: 54, height: 92, borderRadius: 12, borderWidth: 3, padding: 2, borderColor: on ? '#005BBB' : '#D7ECF2', opacity: pressed ? 0.6 : 1 })}>
                <View style={{ flex: 1 }}>
                  {LAYOUTS[key].map((cell, i) => (
                    <View key={i} style={{ position: 'absolute', left: `${cell.x * 100}%`, top: `${cell.y * 100}%`, width: `${cell.w * 100}%`, height: `${cell.h * 100}%`, padding: 1.5 }}>
                      <View style={{ flex: 1, borderRadius: 4, backgroundColor: on ? '#005BBB' : '#9BC3D1' }} />
                    </View>
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Sheet>
  );
}

export function DropSheet({ leaving, onDrop, onClose }: { leaving: boolean; onDrop: () => void; onClose: () => void }) {
  return (
    <Sheet title={t({ en: 'Throw away what you filmed?', th: 'ทิ้งส่วนที่ถ่ายไว้ไหม', zh: '放弃已拍摄的内容？' })} onClose={onClose}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 26, gap: 12 }}>
        <Body size={14}>{t({ en: 'It is only on this page, and cannot be brought back.', th: 'ส่วนนี้อยู่แค่ในหน้านี้ ทิ้งแล้วเอากลับมาไม่ได้', zh: '内容仅保存在本页，放弃后无法恢复。' })}</Body>
        <Button
          label={leaving ? 'Throw it away and leave' : 'Throw it away'} thai={leaving ? 'ทิ้งแล้วออก' : 'ทิ้งแล้วถ่ายใหม่'} chinese={leaving ? '放弃并离开' : '放弃并重拍'}
          onPress={onDrop} icon={<Trash2 size={18} color="#FFFFFF" />}
        />
        <Button label="Keep it" thai="เก็บไว้" chinese="保留" variant="secondary" onPress={onClose} />
      </View>
    </Sheet>
  );
}
