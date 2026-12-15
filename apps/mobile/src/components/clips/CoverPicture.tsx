import React from 'react';
import { Image, View } from 'react-native';
import { Play } from 'lucide-react-native';

import { mediaUri, type CommunityPost } from '../../api/client.ts';

/** A clip's cover in a small box, with a mark on the ones that move. */
export function CoverPicture({ clip }: { clip: CommunityPost }) {
  const cover = clip.media!.kind === 'image' ? clip.media!.url : clip.media!.cover;
  return (
    <>
      {cover ? <Image accessible={false} source={{ uri: mediaUri(cover) }} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : null}
      {clip.media!.kind === 'video' ? (
        <View style={{ position: 'absolute', top: 7, right: 7, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(4,20,28,0.6)', alignItems: 'center', justifyContent: 'center' }}>
          <Play size={12} color="#FFFFFF" fill="#FFFFFF" />
        </View>
      ) : null}
    </>
  );
}
