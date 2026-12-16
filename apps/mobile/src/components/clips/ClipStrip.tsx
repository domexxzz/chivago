/** The newest clips and photos in a row of covers: the way from the feed into the full-screen ones. */

import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import type { CommunityPost } from '../../api/client.ts';
import { t } from '../../i18n/locale.ts';
import { Heading, Label } from '../Type.tsx';
import { CoverPicture } from './CoverPicture.tsx';

const SHOWN = 10;

export function ClipStrip({ posts, onOpen }: { posts: readonly CommunityPost[]; onOpen: (clipId: string | null) => void }) {
  const clips = posts.filter((post) => post.media).slice(0, SHOWN);
  if (clips.length === 0) return null;
  return (
    <View style={{ marginBottom: 20 }}>
      <Pressable
        onPress={() => onOpen(null)} accessibilityRole="button" accessibilityLabel={t({ en: 'Watch Sparks full screen', th: 'ดู Sparks แบบเต็มจอ', zh: '全屏观看 Sparks' })}
        style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Heading size={18}>{t({ en: 'Latest Sparks', th: 'Sparks ล่าสุด', zh: '最新 Sparks' })}</Heading>
        <ChevronRight size={20} color="#007E87" />
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {clips.map((clip) => (
          <Pressable
            key={clip.id} onPress={() => onOpen(clip.id)} accessibilityRole="button"
            accessibilityLabel={t({ en: `Spark by ${clip.author.displayName}`, th: `Spark ของ ${clip.author.displayName}`, zh: `${clip.author.displayName} 的 Spark` })}
            style={({ pressed }) => ({ width: 104, height: 156, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0B4152', opacity: pressed ? 0.8 : 1 })}
          >
            <CoverPicture clip={clip} />
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: 'rgba(4,20,28,0.62)' }}>
              <Label size={10} tracking={0} colour="#FFFFFF" numberOfLines={1} style={{ textTransform: 'none' }}>{clip.author.displayName}</Label>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
