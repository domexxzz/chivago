/** Submit a campus issue and follow the same accountable case to its outcome. */
import React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import {
  CAMPUS_CARE_CATEGORIES, CAMPUS_CARE_LIMITS,
  type CampusCareCase, type CampusCareCategory, type CampusCareStatus, type Localised,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { Button } from '../components/Button.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { t } from '../i18n/locale.ts';
import { color, gutter, radius, shadow } from '../theme/index.ts';

const CATEGORY: Record<CampusCareCategory, Localised> = {
  facility: { en: 'Facility', th: 'อาคารและอุปกรณ์', zh: '设施' },
  cleanliness: { en: 'Cleanliness', th: 'ความสะอาด', zh: '清洁' },
  accessibility: { en: 'Accessibility', th: 'การเข้าถึง', zh: '无障碍' },
  it: { en: 'IT', th: 'ไอที', zh: 'IT' },
  other: { en: 'Other', th: 'อื่น ๆ', zh: '其他' },
};
const STATUS: Record<CampusCareStatus, Localised> = {
  open: { en: 'Waiting for staff', th: 'รอเจ้าหน้าที่รับเรื่อง', zh: '等待工作人员' },
  assigned: { en: 'Assigned', th: 'มอบหมายแล้ว', zh: '已指派' },
  closed: { en: 'Completed', th: 'ดำเนินการแล้ว', zh: '已完成' },
  dismissed: { en: 'Closed with reason', th: 'ปิดเรื่องพร้อมเหตุผล', zh: '已说明原因并结案' },
};

export function CampusCareScreen({ onBack, onToast }: { onBack: () => void; onToast: (message: string) => void }) {
  const [cases, setCases] = React.useState<CampusCareCase[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [category, setCategory] = React.useState<CampusCareCategory>('facility');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [location, setLocation] = React.useState('');

  const load = React.useCallback(async () => {
    setError(null);
    const result = await api.campusCare();
    if (result.ok) setCases(result.data.cases);
    else setError(result.error);
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const submit = async () => {
    setBusy(true); setError(null);
    const result = await api.submitCampusCare({ area: 'rmutt', category, title, description, location });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setCases((current) => [result.data.case, ...(current ?? [])]);
    setTitle(''); setDescription(''); setLocation('');
    onToast(t({ en: `Sent as ${result.data.case.number}`, th: `ส่งแล้ว เลขเคส ${result.data.case.number}`, zh: `已提交，案件编号 ${result.data.case.number}` }));
  };
  const ready = title.trim().length >= 3 && description.trim().length >= 10 && location.trim().length >= 2;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
      <PushHeader context="Campus Care" onBack={onBack} />
      <View style={{ padding: gutter, paddingBottom: 48, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Heading size={26}>{t({ en: 'Report a campus issue', th: 'แจ้งเรื่องในมหาวิทยาลัย', zh: '报告校园问题' })}</Heading>
        <Body colour={color.neutral700} style={{ marginTop: 6 }}>{t({
          en: 'For maintenance and campus services. If anyone is in immediate danger, use Campus SOS instead.',
          th: 'สำหรับงานอาคารและบริการในมหาวิทยาลัย หากมีอันตรายเร่งด่วน ให้ใช้ Campus SOS',
          zh: '用于校园维修与服务。如有人面临紧急危险，请使用 Campus SOS。',
        })}</Body>

        <View style={[shadow.card, { marginTop: 18, padding: 16, borderRadius: radius.lg, backgroundColor: color.surface }] }>
          <Label size={10}>{t({ en: 'CATEGORY', th: 'ประเภท', zh: '类别' })}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {CAMPUS_CARE_CATEGORIES.map((item) => <Pressable key={item} onPress={() => setCategory(item)} style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', borderRadius: 20, backgroundColor: category === item ? color.brand : color.brandSoft }}>
              <Body size={13} colour={category === item ? '#FFFFFF' : color.brand}>{t(CATEGORY[item])}</Body>
            </Pressable>)}
          </View>
          <Field label={t({ en: 'Short title', th: 'หัวข้อสั้น ๆ', zh: '简短标题' })} value={title} onChangeText={setTitle} maxLength={CAMPUS_CARE_LIMITS.title} />
          <Field label={t({ en: 'Where is it?', th: 'อยู่ตรงไหน', zh: '位置' })} value={location} onChangeText={setLocation} maxLength={CAMPUS_CARE_LIMITS.location} />
          <Field label={t({ en: 'What happened?', th: 'เกิดอะไรขึ้น', zh: '发生了什么？' })} value={description} onChangeText={setDescription} maxLength={CAMPUS_CARE_LIMITS.description} multiline />
          <Button label={t({ en: 'Send report', th: 'ส่งเรื่อง', zh: '提交报告' })} onPress={() => void submit()} busy={busy} disabled={!ready || busy} style={{ marginTop: 14 }} />
        </View>

        {error ? <ErrorState message={error} onRetry={cases === null ? () => void load() : undefined} /> : null}
        <Heading size={20} style={{ marginTop: 28 }}>{t({ en: 'Your cases', th: 'เรื่องของคุณ', zh: '你的案件' })}</Heading>
        {cases === null && !error ? <LoadingState /> : null}
        {cases?.length === 0 ? <Body colour={color.neutral700} style={{ marginTop: 12 }}>{t({ en: 'No reports yet.', th: 'ยังไม่มีเรื่องที่แจ้ง', zh: '暂无报告。' })}</Body> : null}
        {cases?.map((item) => <CaseCard key={item.id} item={item} />)}
      </View>
    </ScrollView>
  );
}

function Field({ label, multiline = false, ...props }: React.ComponentProps<typeof TextInput> & { label: string; multiline?: boolean }) {
  return <View style={{ marginTop: 14 }}><Body size={13}>{label}</Body><TextInput {...props} multiline={multiline} accessibilityLabel={label} placeholderTextColor={color.neutral500} style={{ marginTop: 6, minHeight: multiline ? 104 : 48, textAlignVertical: multiline ? 'top' : 'center', borderWidth: 1, borderColor: color.neutral300, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 11, color: color.text, backgroundColor: '#FFFFFF' }} /></View>;
}

function CaseCard({ item }: { item: CampusCareCase }) {
  const outcome = [...item.events].reverse().find((event) => event.action === 'closed' || event.action === 'dismissed');
  return <View style={[shadow.card, { marginTop: 12, padding: 16, borderRadius: radius.lg, backgroundColor: color.surface }] }>
    <Label size={10} colour={color.brand}>{item.number}</Label>
    <Heading size={17} style={{ marginTop: 3 }}>{item.title}</Heading>
    <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>{item.location}</Body>
    <Body size={13} colour={color.brand} style={{ marginTop: 8 }}>{t(STATUS[item.status])}{item.assignee ? ` · ${item.assignee}` : ''}</Body>
    {outcome?.note ? <Body size={13} style={{ marginTop: 8 }}>{outcome.note}</Body> : null}
  </View>;
}
