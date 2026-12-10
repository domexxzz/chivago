/** CivicLink report and follow-up screens: separate jobs, one accountable case. */
import React from 'react';
import { Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Check, Clock3, MapPin, Wrench, X } from 'lucide-react-native';
import {
  CAMPUS_CARE_CATEGORIES, CAMPUS_CARE_LIMITS, CAMPUS_CARE_PILOT_TARGET_HOURS,
  type CampusCareAction, type CampusCareCase, type CampusCareCategory, type Localised,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { useAuthedImage } from '../api/authed-image.ts';
import { Button } from '../components/Button.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { deviceLocale, t } from '../i18n/locale.ts';
import { color, gutter, radius, shadow } from '../theme/index.ts';

const CATEGORY: Record<CampusCareCategory, Localised> = {
  facility: { en: 'Facility', th: 'อาคารและอุปกรณ์', zh: '设施' },
  cleanliness: { en: 'Cleanliness', th: 'ความสะอาด', zh: '清洁' },
  accessibility: { en: 'Accessibility', th: 'การเข้าถึง', zh: '无障碍' },
  it: { en: 'IT', th: 'ไอที', zh: 'IT' },
  other: { en: 'Other', th: 'อื่น ๆ', zh: '其他' },
};

const ACTION: Record<CampusCareAction, Localised> = {
  submitted: { en: 'Sent', th: 'ส่งแล้ว', zh: '已提交' },
  assigned: { en: 'Accepted', th: 'รับเรื่องแล้ว', zh: '已受理' },
  started: { en: 'In progress', th: 'กำลังแก้ไข', zh: '处理中' },
  closed: { en: 'Completed', th: 'ปิดงานแล้ว', zh: '已完成' },
  dismissed: { en: 'Closed with reason', th: 'ปิดเรื่องพร้อมเหตุผล', zh: '已说明原因并结案' },
};

const formatTime = (iso: string): string => {
  const lang = deviceLocale();
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : lang === 'zh' ? 'zh-CN' : 'en-GB', {
    timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(iso));
};

function CampusHeading({ title, subtitle }: { title: Localised; subtitle: Localised }) {
  return <View style={{ paddingHorizontal: gutter, paddingTop: 18, paddingBottom: 12, backgroundColor: color.bg }}>
    <Label size={10} tracking={0.12} colour={color.brand}>CHIVAR CIVICLINK · RMUTT</Label>
    <Heading size={27} style={{ marginTop: 4 }}>{t(title)}</Heading>
    <Body colour={color.neutral700} style={{ marginTop: 5 }}>{t(subtitle)}</Body>
  </View>;
}

export function CampusCareReportScreen({ initialLocation = '', onSubmitted, onOpenCases }: {
  initialLocation?: string;
  onSubmitted: (caseId: string) => void;
  onOpenCases: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [category, setCategory] = React.useState<CampusCareCategory>('facility');
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [location, setLocation] = React.useState(initialLocation);
  const [photo, setPhoto] = React.useState<ImagePicker.ImagePickerAsset | null>(null);
  React.useEffect(() => { if (initialLocation) setLocation(initialLocation); }, [initialLocation]);

  const submit = async () => {
    setBusy(true); setError(null);
    const result = await api.submitCampusCare(
      { area: 'rmutt', category, title, description, location },
      photo ? { uri: photo.uri, mimeType: photo.mimeType, file: photo.file } : undefined,
    );
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    onSubmitted(result.data.case.id);
  };
  const ready = title.trim().length >= 3 && description.trim().length >= 10 && location.trim().length >= 2;
  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError(t({ en: 'Allow photo access to attach evidence.', th: 'อนุญาตการเข้าถึงรูปภาพเพื่อแนบหลักฐาน', zh: '请允许访问照片以附加证据。' })); return; }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!picked.canceled) setPhoto(picked.assets[0] ?? null);
  };

  return <ScrollView style={{ flex: 1, backgroundColor: color.bg }} keyboardShouldPersistTaps="handled">
    <CampusHeading title={{ en: 'Report a campus issue', th: 'แจ้งปัญหาในมหาวิทยาลัย', zh: '报告校园问题' }} subtitle={{ en: 'You do not need to know which office is responsible.', th: 'ไม่ต้องรู้ว่าหน่วยงานไหนรับผิดชอบ', zh: '无需知道由哪个部门负责。' }} />
    <View style={{ padding: gutter, paddingTop: 4, paddingBottom: 48, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: '#FFF3F1', borderWidth: 1, borderColor: '#F2C1BB' }}><Body size={13} colour="#8B2F28">{t({ en: 'Immediate danger? Use Campus SOS instead.', th: 'หากมีอันตรายเร่งด่วน ให้ใช้ Campus SOS', zh: '如有紧急危险，请使用 Campus SOS。' })}</Body></View>
      <View style={[shadow.card, { marginTop: 14, padding: 16, borderRadius: radius.lg, backgroundColor: color.surface }]}>
        <Label size={10}>{t({ en: '1 · WHAT KIND OF ISSUE?', th: '1 · เป็นปัญหาเรื่องอะไร', zh: '1 · 问题类别' })}</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {CAMPUS_CARE_CATEGORIES.map((item) => {
            const target = CAMPUS_CARE_PILOT_TARGET_HOURS[item];
            const available = target !== null;
            return <Pressable key={item} disabled={!available} onPress={() => setCategory(item)} accessibilityRole="radio" accessibilityState={{ checked: category === item, disabled: !available }} style={{ minWidth: 118, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16, opacity: available ? 1 : 0.5, backgroundColor: category === item ? color.brand : color.brandSoft }}>
              <Body size={13} colour={category === item ? '#FFFFFF' : color.brand}>{t(CATEGORY[item])}</Body>
              <Label size={9} tracking={0} colour={category === item ? '#E6FAFF' : color.neutral700} style={{ marginTop: 2 }}>{available ? t({ en: `Pilot target ${target}h`, th: `เป้าหมายนำร่อง ${target} ชม.`, zh: `试点目标 ${target} 小时` }) : t({ en: 'Not receiving yet', th: 'ยังไม่เปิดรับ', zh: '暂未受理' })}</Label>
            </Pressable>;
          })}
        </View>
        <Field label={t({ en: '2 · Where is it?', th: '2 · อยู่ตรงไหน', zh: '2 · 位置' })} value={location} onChangeText={setLocation} maxLength={CAMPUS_CARE_LIMITS.location} />
        <Field label={t({ en: '3 · Short title', th: '3 · หัวข้อสั้น ๆ', zh: '3 · 简短标题' })} value={title} onChangeText={setTitle} maxLength={CAMPUS_CARE_LIMITS.title} />
        <Field label={t({ en: 'What happened?', th: 'เกิดอะไรขึ้น', zh: '发生了什么？' })} value={description} onChangeText={setDescription} maxLength={CAMPUS_CARE_LIMITS.description} multiline />
        <Body size={13} style={{ marginTop: 14 }}>{t({ en: 'Photo evidence (optional)', th: 'รูปประกอบ (ไม่บังคับ)', zh: '照片证据（可选）' })}</Body>
        {photo ? <View style={{ marginTop: 7, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: color.neutral300 }}>
          <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 190 }} resizeMode="cover" />
          <Pressable onPress={() => setPhoto(null)} accessibilityRole="button" accessibilityLabel={t({ en: 'Remove photo', th: 'ลบรูป', zh: '移除照片' })} style={{ position: 'absolute', top: 9, right: 9, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.7)' }}><X size={20} color="#FFFFFF" /></Pressable>
        </View> : <Pressable onPress={() => void pickPhoto()} accessibilityRole="button" style={{ marginTop: 7, minHeight: 76, borderWidth: 1, borderStyle: 'dashed', borderColor: color.brand, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: color.brandSoft }}><Camera size={24} color={color.brand} /><Label size={10} colour={color.brand} style={{ marginTop: 5 }}>{t({ en: 'ADD A PHOTO', th: 'เพิ่มรูปประกอบ', zh: '添加照片' })}</Label></Pressable>}
        <Label size={9} tracking={0} colour={color.neutral600} style={{ marginTop: 10 }}>{t({ en: 'Pilot targets await university approval.', th: 'เวลาเป้าหมายเป็นค่าช่วงนำร่อง รอมหาวิทยาลัยยืนยัน', zh: '试点目标时间仍待校方确认。' })}</Label>
        <Button label={t({ en: 'Send to Campus Care desk', th: 'ส่งเรื่องถึงโต๊ะ Campus Care', zh: '提交至 Campus Care' })} onPress={() => void submit()} busy={busy} disabled={!ready || busy} style={{ marginTop: 14 }} />
      </View>
      {error ? <ErrorState message={error} /> : null}
      <Pressable onPress={onOpenCases} accessibilityRole="button" style={{ alignItems: 'center', padding: 16 }}><Body size={13} colour={color.brand}>{t({ en: 'See my reported cases', th: 'ดูเรื่องที่ฉันแจ้ง', zh: '查看我的报告' })}</Body></Pressable>
    </View>
  </ScrollView>;
}

export function CampusCareCasesScreen({ onOpenReport, highlightCaseId = null }: { onOpenReport: () => void; highlightCaseId?: string | null }) {
  const [cases, setCases] = React.useState<CampusCareCase[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    setError(null);
    const result = await api.campusCare();
    if (result.ok) setCases(result.data.cases); else setError(result.error);
  }, []);
  React.useEffect(() => { void load(); }, [load]);
  const active = cases?.filter((item) => item.status === 'open' || item.status === 'assigned').length ?? 0;
  const closed = (cases?.length ?? 0) - active;

  return <ScrollView style={{ flex: 1, backgroundColor: color.bg }}>
    <CampusHeading title={{ en: 'My cases', th: 'เรื่องของฉัน', zh: '我的案件' }} subtitle={{ en: `${active} in progress · ${closed} completed`, th: `${active} เรื่องกำลังดำเนินการ · ${closed} เรื่องปิดแล้ว`, zh: `${active} 件处理中 · ${closed} 件已完成` }} />
    <View style={{ padding: gutter, paddingTop: 4, paddingBottom: 48, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
      {cases ? <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: '#EAF7F8', borderWidth: 1, borderColor: '#C5E7EA' }}>
        <Label size={10} colour={color.brand}>{t({ en: 'CIVIC CONTRIBUTION', th: 'การมีส่วนร่วมเพื่อมหาวิทยาลัย', zh: '校园贡献' })}</Label>
        <Heading size={19} style={{ marginTop: 4 }}>{t({ en: `${closed} resolved reports`, th: `เรื่องที่แก้ไขสำเร็จ ${closed} เรื่อง`, zh: `已解决报告 ${closed} 件` })}</Heading>
        <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>{t({ en: 'Recognition counts only completed work. The pilot does not award points for submitting reports.', th: 'นับเฉพาะเรื่องที่ปิดงานแล้ว ช่วงนำร่องไม่แจกแต้มจากการส่งเรื่อง เพื่อป้องกันการปั่นรายงาน', zh: '仅统计已完成事项。试点期间提交报告不奖励积分，以防滥用。' })}</Body>
      </View> : null}
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}
      {cases === null && !error ? <LoadingState /> : null}
      {cases?.length === 0 ? <View style={{ alignItems: 'center', paddingVertical: 36 }}><Heading size={19}>{t({ en: 'No reports yet', th: 'ยังไม่มีเรื่องที่แจ้ง', zh: '暂无报告' })}</Heading><Button label={t({ en: 'Report an issue', th: 'แจ้งปัญหา', zh: '报告问题' })} onPress={onOpenReport} style={{ marginTop: 14 }} /></View> : null}
      {cases?.map((item) => <CaseCard key={item.id} item={item} highlighted={item.id === highlightCaseId} />)}
    </View>
  </ScrollView>;
}

function Field({ label, multiline = false, ...props }: React.ComponentProps<typeof TextInput> & { label: string; multiline?: boolean }) {
  return <View style={{ marginTop: 14 }}><Body size={13}>{label}</Body><TextInput {...props} multiline={multiline} accessibilityLabel={label} placeholderTextColor={color.neutral500} style={{ marginTop: 6, minHeight: multiline ? 104 : 48, textAlignVertical: multiline ? 'top' : 'center', borderWidth: 1, borderColor: color.neutral300, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 11, color: color.text, backgroundColor: '#FFFFFF' }} /></View>;
}

function CaseCard({ item, highlighted }: { item: CampusCareCase; highlighted: boolean }) {
  const photoSource = useAuthedImage(item.photoUrl);
  const event = (action: CampusCareAction) => item.events.find((entry) => entry.action === action);
  const resolved = event('closed') ?? event('dismissed');
  const steps: { action: CampusCareAction; label: Localised; at: string | null }[] = [
    { action: 'submitted', label: ACTION.submitted, at: event('submitted')?.at ?? item.submittedAt },
    { action: 'assigned', label: ACTION.assigned, at: event('assigned')?.at ?? null },
    { action: 'started', label: ACTION.started, at: event('started')?.at ?? null },
    { action: resolved?.action ?? 'closed', label: resolved ? ACTION[resolved.action] : ACTION.closed, at: resolved?.at ?? null },
  ];
  const latest = [...item.events].reverse()[0];
  return <View style={[shadow.card, { marginTop: 12, padding: 16, borderRadius: radius.lg, backgroundColor: color.surface, borderWidth: highlighted ? 2 : 1, borderColor: highlighted ? color.brand : color.neutral200 }]}>
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}><View style={{ flex: 1 }}><Label size={10} colour={color.brand}>{item.number}</Label><Heading size={18} style={{ marginTop: 3 }}>{item.title}</Heading></View><Wrench size={20} color={color.brand} /></View>
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 6 }}><MapPin size={15} color={color.neutral700} /><Body size={13} colour={color.neutral700}>{item.location}</Body></View>
    {item.assignee ? <Body size={13} colour={color.brand} style={{ marginTop: 7 }}>{t({ en: `Responsible: ${item.assignee}`, th: `ผู้รับผิดชอบ: ${item.assignee}`, zh: `负责人：${item.assignee}` })}</Body> : null}
    {item.targetAt ? <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 7 }}><Clock3 size={15} color={color.neutral700} /><Body size={13} colour={color.neutral700}>{t({ en: `Pilot target ${formatTime(item.targetAt)}`, th: `เป้าหมายนำร่อง ${formatTime(item.targetAt)}`, zh: `试点目标 ${formatTime(item.targetAt)}` })}</Body></View> : null}
    {photoSource ? <Image source={photoSource} style={{ width: '100%', height: 180, marginTop: 12, borderRadius: 14 }} resizeMode="cover" accessibilityLabel={t({ en: 'Photo attached to this report', th: 'รูปที่แนบมากับเรื่องนี้', zh: '此报告的附件照片' })} /> : null}
    <View style={{ marginTop: 14 }}>{steps.map((step, index) => <View key={`${step.action}-${index}`} style={{ flexDirection: 'row', minHeight: 46 }}>
      <View style={{ width: 28, alignItems: 'center' }}><View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: step.at ? color.brand : color.neutral200 }}>{step.at ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}</View>{index < steps.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: step.at && steps[index + 1]?.at ? color.brand : color.neutral200 }} /> : null}</View>
      <View style={{ flex: 1, paddingLeft: 8, paddingBottom: 10 }}><Body size={13} style={{ fontWeight: '700' }}>{t(step.label)}</Body>{step.at ? <Label size={9} tracking={0} colour={color.neutral600}>{formatTime(step.at)}</Label> : null}</View>
    </View>)}</View>
    {latest?.note ? <View style={{ padding: 11, borderRadius: radius.md, backgroundColor: color.brandSoft }}><Body size={13}>{latest.note}</Body></View> : null}
  </View>;
}
