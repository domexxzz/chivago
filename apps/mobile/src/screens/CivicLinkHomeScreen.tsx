/** CivicLink home: campus actions first, with no tourism or game surfaces. */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ArrowRight, Building2, CalendarDays, CirclePlus, ClipboardList, Map, ShieldCheck } from 'lucide-react-native';
import { Body, Heading, Label } from '../components/Type.tsx';
import { t } from '../i18n/locale.ts';
import { color, gutter, radius, shadow } from '../theme/index.ts';

type Action = {
  key: string;
  title: string;
  detail: string;
  Icon: typeof Map;
  onPress: () => void;
  urgent?: boolean;
};

export function CivicLinkHomeScreen({ onOpenMap, onOpenReport, onOpenCases, onOpenServices, onOpenBuildings, onOpenSafety }: {
  onOpenMap: () => void;
  onOpenReport: () => void;
  onOpenCases: () => void;
  onOpenServices: () => void;
  onOpenBuildings: () => void;
  onOpenSafety: () => void;
}) {
  const actions: Action[] = [
    { key: 'map', title: t({ en: 'Campus map', th: 'แผนที่มหาวิทยาลัย', zh: '校园地图' }), detail: t({ en: 'Find buildings and report from a location', th: 'ค้นหาอาคารและแจ้งปัญหาจากจุดนั้น', zh: '查找建筑并从该位置报告' }), Icon: Map, onPress: onOpenMap },
    { key: 'report', title: t({ en: 'Report an issue', th: 'แจ้งปัญหา', zh: '报告问题' }), detail: t({ en: 'Send a case without finding the responsible office', th: 'ส่งเรื่องได้โดยไม่ต้องรู้ว่าหน่วยงานใดรับผิดชอบ', zh: '无需查找负责部门即可提交' }), Icon: CirclePlus, onPress: onOpenReport },
    { key: 'cases', title: t({ en: 'My cases', th: 'ติดตามเรื่องของฉัน', zh: '我的案件' }), detail: t({ en: 'See accepted, in-progress and completed work', th: 'ดูสถานะรับเรื่อง กำลังแก้ และปิดงาน', zh: '查看受理、处理和完成状态' }), Icon: ClipboardList, onPress: onOpenCases },
    { key: 'services', title: t({ en: 'Campus services', th: 'บริการมหาวิทยาลัย', zh: '校园服务' }), detail: t({ en: 'Rooms, buses, clinic and library', th: 'ห้อง บริการรถ คลินิก และห้องสมุด', zh: '教室、校车、诊所和图书馆' }), Icon: CalendarDays, onPress: onOpenServices },
    { key: 'buildings', title: t({ en: 'Buildings', th: 'อาคารและสถานที่', zh: '建筑与地点' }), detail: t({ en: 'Browse the campus directory', th: 'ดูรายชื่ออาคารในมหาวิทยาลัย', zh: '浏览校园目录' }), Icon: Building2, onPress: onOpenBuildings },
    { key: 'sos', title: 'Campus SOS', detail: t({ en: 'Immediate danger or urgent help', th: 'อันตรายเร่งด่วนหรือต้องการความช่วยเหลือทันที', zh: '紧急危险或需要立即帮助' }), Icon: ShieldCheck, onPress: onOpenSafety, urgent: true },
  ];

  return <ScrollView style={{ flex: 1, backgroundColor: color.bg }} contentContainerStyle={{ paddingBottom: 48 }}>
    <View style={{ paddingHorizontal: gutter, paddingTop: 28, paddingBottom: 26, backgroundColor: color.brandDeep }}>
      <Label size={10} tracking={0.14} colour="#AEEAF2">CHIVAR CIVICLINK · RMUTT</Label>
      <Heading size={32} colour="#FFFFFF" style={{ marginTop: 10 }}>{t({ en: 'See it. Report it. Follow it.', th: 'เห็นปัญหา แจ้งได้ ติดตามเป็น', zh: '发现、报告、跟进。' })}</Heading>
      <Body colour="#D9F4F7" style={{ marginTop: 8 }}>{t({ en: 'One place for campus services and accountable issue tracking.', th: 'ศูนย์รวมบริการมหาวิทยาลัยและการติดตามเรื่องอย่างรับผิดชอบ', zh: '校园服务与责任追踪的一站式入口。' })}</Body>
      <Pressable onPress={onOpenReport} accessibilityRole="button" style={{ marginTop: 20, minHeight: 54, paddingHorizontal: 18, borderRadius: 18, backgroundColor: color.accent2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View><Label size={10} colour="#FFFFFF">{t({ en: 'START HERE', th: 'เริ่มที่นี่', zh: '从这里开始' })}</Label><Heading size={18} colour="#FFFFFF">{t({ en: 'Report a campus issue', th: 'แจ้งปัญหาในมหาวิทยาลัย', zh: '报告校园问题' })}</Heading></View>
        <ArrowRight size={22} color="#FFFFFF" />
      </Pressable>
    </View>

    <View style={{ width: '100%', maxWidth: 880, alignSelf: 'center', padding: gutter }}>
      <Heading size={21}>{t({ en: 'What do you need?', th: 'วันนี้ต้องการทำอะไร', zh: '您需要什么？' })}</Heading>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
        {actions.map(({ key, title, detail, Icon, onPress, urgent }) => <Pressable key={key} onPress={onPress} accessibilityRole="button" style={({ pressed }) => ([shadow.card, { width: '48%', minWidth: 250, flexGrow: 1, padding: 16, minHeight: 138, borderRadius: radius.lg, backgroundColor: urgent ? '#FFF3F1' : pressed ? color.brandSoft : color.surface, borderWidth: 1, borderColor: urgent ? '#F2C1BB' : color.neutral200 }])}>
          <View style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: urgent ? color.accent2 : color.brandSoft }}><Icon size={22} color={urgent ? '#FFFFFF' : color.brand} /></View>
          <Heading size={17} style={{ marginTop: 10 }}>{title}</Heading>
          <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>{detail}</Body>
        </Pressable>)}
      </View>
      <View style={{ marginTop: 18, padding: 15, borderRadius: radius.lg, backgroundColor: '#EAF7F8', borderWidth: 1, borderColor: '#C5E7EA' }}>
        <Label size={10} colour={color.brand}>{t({ en: 'HOW CIVICLINK WORKS', th: 'CIVICLINK ทำงานอย่างไร', zh: 'CIVICLINK 如何运作' })}</Label>
        <Body style={{ marginTop: 6 }}>{t({ en: 'Report → Accepted → In progress → Completed. The same case number follows every step.', th: 'แจ้งเรื่อง → รับเรื่อง → กำลังแก้ → ปิดงาน ทุกขั้นติดตามด้วยเลขเคสเดียวกัน', zh: '报告 → 受理 → 处理中 → 完成，全程使用同一案件编号。' })}</Body>
      </View>
    </View>
  </ScrollView>;
}
