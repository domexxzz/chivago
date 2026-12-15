/** The words, the tags and the place. All of them optional. */

import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { MapPin, Plus, X } from 'lucide-react-native';
import type { Bilingual } from '@chivago/core';

import { CAPTION_MAX, hasTag, toggleTag } from '../../clips/caption.ts';
import { t } from '../../i18n/locale.ts';
import { useArea } from '../../state/area.ts';
import { color } from '../../theme/index.ts';
import { Body, Label } from '../Type.tsx';
import { PlaceSheet, type TaggedPlace } from './PlaceSheet.tsx';

const TAGS: Bilingual[] = [
  { en: 'travel', th: 'ที่เที่ยว', zh: '旅行' },
  { en: 'food', th: 'ของกิน', zh: '美食' },
  { en: 'locallife', th: 'วิถีชุมชน', zh: '当地生活' },
  { en: 'cleanup', th: 'เก็บขยะ', zh: '清理垃圾' },
];
/** Near enough the limit that somebody typing wants to know. */
const COUNT_FROM = CAPTION_MAX - 200;

export function ClipDetails({
  caption, onCaption, place, onPlace,
}: {
  caption: string; onCaption: (caption: string) => void;
  place: TaggedPlace | null; onPlace: (place: TaggedPlace | null) => void;
}) {
  const area = useArea();
  const [choosing, setChoosing] = React.useState(false);
  const tags = [t(area.name).replace(/[^\p{L}\p{M}\p{N}]/gu, ''), ...TAGS.map((tag) => t(tag))];
  return (
    <View style={{ gap: 18 }}>
      <View>
        <Label size={11} tracking={0.04} colour={color.neutral700} style={{ marginBottom: 8 }}>{t({ en: 'Caption', th: 'คำบรรยาย', zh: '文字说明' })}</Label>
        <TextInput
          value={caption}
          onChangeText={onCaption}
          multiline
          maxLength={CAPTION_MAX}
          accessibilityLabel={t({ en: 'Caption', th: 'คำบรรยาย', zh: '文字说明' })}
          placeholder={t({ en: 'Say where this is and what is happening', th: 'เล่าว่าที่นี่ที่ไหน เกิดอะไรขึ้น', zh: '说说这是哪里，发生了什么' })}
          placeholderTextColor={color.neutral600}
          style={{ minHeight: 96, padding: 13, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#C9E1EA', color: color.text, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' }}
        />
        {caption.length > COUNT_FROM ? (
          <Label size={11} tracking={0} colour={color.neutral700} style={{ alignSelf: 'flex-end', marginTop: 4 }}>{`${caption.length}/${CAPTION_MAX}`}</Label>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {tags.map((tag) => {
            const on = hasTag(caption, tag);
            return (
              <Pressable
                key={tag} onPress={() => onCaption(toggleTag(caption, tag))}
                accessibilityRole="button" aria-pressed={on} accessibilityLabel={`#${tag}`}
                style={({ pressed }) => ({ minHeight: 38, paddingHorizontal: 13, borderRadius: 19, justifyContent: 'center', borderWidth: 1, borderColor: on ? '#005BBB' : '#C9E1EA', backgroundColor: on ? '#005BBB' : pressed ? '#E4F0FA' : '#FFFFFF' })}
              >
                <Body size={13} colour={on ? '#FFFFFF' : '#00566A'}>{`#${tag}`}</Body>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 54, borderRadius: 16, borderWidth: 1, borderColor: '#C9E1EA', backgroundColor: '#FFFFFF', overflow: 'hidden' }}>
        <Pressable
          onPress={() => setChoosing(true)} accessibilityRole="button"
          accessibilityLabel={place ? t({ en: `Place: ${t(place.name)}. Change`, th: `สถานที่: ${t(place.name)} เปลี่ยน`, zh: `地点：${t(place.name)}，更改` }) : t({ en: 'Add a place', th: 'เพิ่มสถานที่', zh: '添加地点' })}
          style={({ pressed }) => ({ flex: 1, minHeight: 54, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: pressed ? '#EDF6F9' : 'transparent' })}
        >
          <MapPin size={20} color="#007E87" />
          <Body size={14} colour={color.text} style={{ flex: 1 }}>{place ? t(place.name) : t({ en: 'Add a place', th: 'เพิ่มสถานที่', zh: '添加地点' })}</Body>
          {place ? null : <Plus size={18} color={color.neutral600} />}
        </Pressable>
        {place ? (
          <Pressable onPress={() => onPlace(null)} accessibilityRole="button" accessibilityLabel={t({ en: 'Remove the place', th: 'เอาสถานที่ออก', zh: '移除地点' })} style={{ width: 48, height: 54, alignItems: 'center', justifyContent: 'center' }}>
            <X size={18} color={color.neutral700} />
          </Pressable>
        ) : null}
      </View>
      {choosing ? <PlaceSheet onChoose={(chosen) => { onPlace(chosen); setChoosing(false); }} onClose={() => setChoosing(false)} /> : null}
    </View>
  );
}
