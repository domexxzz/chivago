/**
 * PUTTING UP A PHOTOGRAPH, from the phone that took it.
 *
 * Until this there was no way in for an accommodation photograph anywhere
 * in the product: `addRoomTypePhoto` was wired to no route, and a property
 * photo could only be a URL for a picture already hosted somewhere else.
 * So "a photo of the property" and "a photo for each room" sat on the
 * publish checklist with nothing able to clear them.
 *
 * WHAT THIS DOES NOT DO. It does not decide what a file is - the server
 * reads the magic bytes - and it does not decide whether a photo is
 * allowed to go or to be deleted; ownership is checked there. What it owns
 * is the asking: opening the library, and saying plainly when a photo is
 * too big or is not an image, in words naming the limit.
 */

import * as React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Plus, X } from 'lucide-react-native';
import { api, mediaUri } from '../../api/client.ts';
import { Label } from '../../components/Type.tsx';
import { color, radius } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import type { StayPhoto, StayPhotosView } from '../../api/stay.ts';

const copy = {
  add: { en: 'Add a photo', th: 'เพิ่มรูป', zh: '添加照片' },
  sending: { en: 'Sending…', th: 'กำลังส่ง…', zh: '上传中…' },
  remove: { en: 'Remove this photo', th: 'ลบรูปนี้', zh: '删除这张照片' },
  needLibrary: {
    en: 'Allow photo access to choose a picture.',
    th: 'อนุญาตให้เข้าถึงรูปภาพก่อน จึงจะเลือกรูปได้',
    zh: '请允许访问相册以选择图片。',
  },
  tooBig: {
    en: 'That photo is over 8 MB. Choose a smaller one.',
    th: 'รูปนี้เกิน 8 MB เลือกรูปที่เล็กกว่านี้',
    zh: '该照片超过 8 MB，请选择较小的。',
  },
  noPhotos: { en: 'No photos yet.', th: 'ยังไม่มีรูป', zh: '还没有照片' },
} as const;

/** The server's own limit: MAX_BYTES in apps/api/src/uploads.ts. */
const MAX_BYTES = 8 * 1024 * 1024;

export function StayPhotoStrip({ photos, kind, onChanged, roomTypeId, category }: {
  photos: StayPhoto[];
  kind: 'property' | 'room';
  onChanged: (next: StayPhotosView) => void;
  roomTypeId?: string;
  category?: string;
}) {
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);

  const choose = async () => {
    setProblem(null);
    const allowed = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!allowed.granted) { setProblem(t(copy.needLibrary)); return; }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    /*
      Said here rather than after the upload, because sending eight
      megabytes over island signal only to be told it was too big is the
      worst possible place to learn it. The server checks again regardless.
    */
    if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_BYTES) {
      setProblem(t(copy.tooBig));
      return;
    }
    setBusy(true);
    const result = await api.uploadStayPhoto({
      uri: asset.uri, mimeType: asset.mimeType, roomTypeId, category,
    });
    setBusy(false);
    if (!result.ok) { setProblem(result.error); return; }
    onChanged(result.data);
  };

  const drop = async (photo: StayPhoto) => {
    setBusy(true); setProblem(null);
    const result = await api.removeStayPhoto({ photoId: photo.id, scope: kind });
    setBusy(false);
    if (!result.ok) { setProblem(result.error); return; }
    onChanged(result.data);
  };

  return (
    <View style={{ gap: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {photos.map((photo) => (
          <View key={photo.id} style={{ width: 96, height: 96 }}>
            <Image
              accessibilityLabel={photo.roomName ?? photo.category}
              source={{ uri: mediaUri(photo.url) }}
              style={{ width: 96, height: 96, borderRadius: radius.md, backgroundColor: '#EDF3F8' }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t(copy.remove)} · ${photo.id}`}
              onPress={() => { void drop(photo); }}
              disabled={busy}
              style={{
                position: 'absolute', top: -6, right: -6, width: 28, height: 28,
                borderRadius: 14, alignItems: 'center', justifyContent: 'center',
                backgroundColor: '#fff', borderWidth: 1, borderColor: '#CFE3F1',
              }}
            >
              <X size={14} color={color.coralDeep} />
            </Pressable>
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(copy.add)}
          accessibilityState={{ busy, disabled: busy }}
          onPress={() => { void choose(); }}
          disabled={busy}
          style={{
            width: 96, height: 96, alignItems: 'center', justifyContent: 'center', gap: 4,
            borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed',
            borderColor: '#CFE3F1', backgroundColor: '#F8FCFF',
          }}
        >
          <Plus size={20} color={color.brand} />
          <Label size={9} colour="#2B5876">{busy ? t(copy.sending) : t(copy.add)}</Label>
        </Pressable>
      </ScrollView>
      {problem ? <Label size={11} colour={color.coralDeep}>{problem}</Label> : null}
    </View>
  );
}
