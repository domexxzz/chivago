/** Asked once, before a first clip goes up: the name everybody will see on it. */

import React from 'react';
import { TextInput, View } from 'react-native';
import { DISPLAY_NAME_MAX, UNNAMED, cleanDisplayName } from '@chivago/core';

import { api } from '../../api/client.ts';
import { t } from '../../i18n/locale.ts';
import { color, gutter } from '../../theme/index.ts';
import { Button } from '../Button.tsx';
import { Body, Label } from '../Type.tsx';
import { Sheet } from './Sheet.tsx';

export function NameSheet({ onNamed, onSkip, onClose }: { onNamed: () => void; onSkip: () => void; onClose: () => void }) {
  const [words, setWords] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const name = cleanDisplayName(words);
  const label = t({ en: 'Display name', th: 'ชื่อที่แสดง', zh: '显示名称' });

  const save = async () => {
    if (!name || saving) return;
    setSaving(true);
    setProblem(null);
    const result = await api.setDisplayName(name);
    setSaving(false);
    if (result.ok) onNamed();
    else setProblem(result.error);
  };

  return (
    <Sheet title={t({ en: 'What should people call you?', th: 'อยากให้คนเห็นชื่ออะไร', zh: '想让大家怎么称呼你？' })} onClose={() => { if (!saving) onClose(); }}>
      <View style={{ paddingHorizontal: gutter, paddingBottom: 26, gap: 12 }}>
        <Body size={14}>
          {t({ en: 'It shows on your Sparks, posts and reviews, and on links to your Sparks. A nickname is fine.', th: 'ชื่อนี้จะขึ้นใน Spark โพสต์ รีวิว และลิงก์ Spark ของคุณ ใช้ชื่อเล่นได้', zh: '它会显示在你的 Spark、帖子、评价以及 Spark 链接上，可以用昵称。' })}
        </Body>
        <View>
          <Label size={11} tracking={0.04} colour={color.neutral700} style={{ marginBottom: 8 }}>{label}</Label>
          <TextInput
            value={words}
            onChangeText={setWords}
            onSubmitEditing={() => { void save(); }}
            editable={!saving}
            maxLength={DISPLAY_NAME_MAX}
            returnKeyType="done"
            accessibilityLabel={label}
            placeholder={t({ en: 'A nickname or your channel', th: 'ชื่อเล่นหรือชื่อช่อง', zh: '昵称或频道名' })}
            placeholderTextColor={color.neutral600}
            style={{ minHeight: 50, borderRadius: 14, paddingHorizontal: 14, backgroundColor: '#F2F8FA', borderWidth: 1, borderColor: '#C9E1EA', color: color.text, fontSize: 16 }}
          />
          {problem ? <View aria-live="polite"><Body size={13} colour="#B3261E" style={{ marginTop: 8 }}>{problem}</Body></View> : null}
        </View>
        <Button label="Use this name and post" thai="ใช้ชื่อนี้แล้วลงเลย" chinese="使用此名称并发布" disabled={!name} busy={saving} onPress={() => { void save(); }} />
        <Button label="Post without a name" thai="ลงโดยไม่ตั้งชื่อ" chinese="不设置名称，直接发布" variant="secondary" disabled={saving} onPress={onSkip} />
        <Body size={13} colour={color.neutral700}>
          {t({ en: `Without one it says ${UNNAMED}. You can add a name later in your profile.`, th: `ถ้าไม่ตั้ง จะขึ้นว่า ${UNNAMED} ไปตั้งทีหลังได้ที่หน้าโปรไฟล์`, zh: `不设置则显示为 ${UNNAMED}，之后可在个人资料中添加。` })}
        </Body>
      </View>
    </Sheet>
  );
}
