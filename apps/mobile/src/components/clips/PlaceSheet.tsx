/** Tagging a clip with a place from this area's map. */

import React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { MapPin } from 'lucide-react-native';
import { inArea, type Bilingual } from '@chivago/core';

import { api } from '../../api/client.ts';
import { t } from '../../i18n/locale.ts';
import { useArea } from '../../state/area.ts';
import { useAsync } from '../../state/store.tsx';
import { color, gutter } from '../../theme/index.ts';
import { ErrorState, LoadingState } from '../States.tsx';
import { Body } from '../Type.tsx';
import { Sheet } from './Sheet.tsx';

export interface TaggedPlace { id: string; name: Bilingual }

/** Places whose name, in any language, has these letters in it. */
export function placesNamed<P extends TaggedPlace>(places: readonly P[], words: string): P[] {
  const want = words.trim().toLowerCase();
  if (!want) return [...places];
  return places.filter(({ name }) => [name.en, name.th, name.zh].some((n) => n?.toLowerCase().includes(want)));
}

export function PlaceSheet({ onChoose, onClose }: { onChoose: (place: TaggedPlace) => void; onClose: () => void }) {
  const area = useArea();
  const places = useAsync(() => api.places(), []);
  const [words, setWords] = React.useState('');
  const found = placesNamed((places.data ?? []).filter((place) => inArea(area, place)), words);
  return (
    <Sheet title={t({ en: `Where in ${area.name.en}?`, th: `ที่ไหนใน${area.name.th}`, zh: `${t(area.name)}的哪里？` })} onClose={onClose}>
      <TextInput
        value={words}
        onChangeText={setWords}
        accessibilityLabel={t({ en: 'Search places', th: 'ค้นหาสถานที่', zh: '搜索地点' })}
        placeholder={t({ en: 'Search places', th: 'ค้นหาสถานที่', zh: '搜索地点' })}
        placeholderTextColor={color.neutral600}
        style={{ marginHorizontal: gutter, marginBottom: 8, minHeight: 46, borderRadius: 14, paddingHorizontal: 14, backgroundColor: '#F2F8FA', borderWidth: 1, borderColor: '#D7ECF2', color: color.text, fontSize: 16 }}
      />
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 26 }} keyboardShouldPersistTaps="handled">
        {places.loading && !places.data ? <LoadingState /> : null}
        {places.error ? <ErrorState message={places.error} onRetry={places.reload} /> : null}
        {places.data && found.length === 0 ? (
          <Body size={14} colour={color.neutral600} style={{ padding: gutter }}>{t({ en: 'No place by that name on this map.', th: 'ไม่มีสถานที่ชื่อนี้ในแผนที่', zh: '地图上没有这个地点。' })}</Body>
        ) : null}
        {found.map((place) => (
          <Pressable
            key={place.id}
            onPress={() => onChoose({ id: place.id, name: place.name })}
            accessibilityRole="button"
            accessibilityLabel={t(place.name)}
            style={({ pressed }) => ({ minHeight: 50, paddingHorizontal: gutter, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? '#EDF6F9' : 'transparent' })}
          >
            <MapPin size={18} color="#007E87" />
            <Body size={14} colour={color.text} style={{ flex: 1 }}>{t(place.name)}</Body>
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}
