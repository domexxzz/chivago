import React from 'react';
import { Image, ImageBackground, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { BedDouble, Building2, CalendarDays, ChevronRight, Coins, MessageCircle, Settings, Star, Users } from 'lucide-react-native';
import { shopImageUri, type Shop } from '../../api/shops.ts';
import { t } from '../../i18n/locale.ts';
import chivarGoLogo from '../../../assets/chivago-color-logo.webp';

/*
  The accommodation operator's workspace. It left ShopManageScreen.tsx because that file had
  reached 800 lines holding two whole dashboards, a review manager and the shop form, which is
  the ceiling this project sets for a file.
*/
export function AccommodationPartnerDashboard({ shops, businessName, onEdit, onAdd, onReviews, onOpenShop, onBack }: {
  shops: Shop[];
  businessName: string;
  onEdit: (shopId: string) => void;
  onAdd: () => void;
  onReviews: () => void;
  onOpenShop: (shopId: string) => void;
  onBack: () => void;
}) {
  const { width } = useWindowDimensions();
  const compact = width < 980;
  const phone = width < 620;
  /* A share of the width, side by side. Stacked it would be a share of the height, and cut a card short. */
  const share = (flex: number) => (compact ? {} : { flex });
  const lead = shops[0] ?? null;
  const published = shops.filter((shop) => shop.active).length;
  const reviewCount = shops.reduce((sum, shop) => sum + shop.reviewCount, 0);
  const displayName = lead?.name || businessName || t({ en: 'Your accommodation', th: 'ที่พักของคุณ', zh: '您的住宿' });
  /*
    THE ONLY PICTURE ON THIS SCREEN IS THE OPERATOR'S OWN.

    This used to fall back to drawn art of a hotel that is not theirs - a hero
    photograph, and three "room types" (deluxe sea view, pool villa, family
    villa) that no one had entered, each captioned as an illustration and
    badged "ready to set up". The captions were honest and the screen was not:
    an owner on their first day saw three rooms they do not have and a view
    they do not own, and could not tell which parts of their own page were
    real. Where there is nothing yet, this screen now says so.
  */
  const heroPhoto = lead?.coverUrl ? { uri: shopImageUri(lead.coverUrl) } : null;
  const heroStyle = { minHeight: phone ? 250 : 275, borderRadius: 24, overflow: 'hidden' as const, marginTop: 15, justifyContent: 'flex-end' as const };
  const photoPlaceholder = (w: number | '100%', h: number, radius: number) => <View style={{ width: w, height: h, borderRadius: radius, backgroundColor: '#DCEAFB', alignItems: 'center', justifyContent: 'center' }}><Building2 size={Math.min(h / 2, 22)} color="#8FB2CE" /></View>;
  // The heading reads the same over the operator's photograph and over plain brand
  // blue, so the page does not need a picture to look finished.
  const heroCopy = <View style={{ padding: phone ? 22 : 30, maxWidth: 650 }}><Text style={{ color: '#9EEEF1', fontSize: 12, fontWeight: '900', letterSpacing: 0.7 }}>{t({ en: 'CHIVARGO HOTEL EXTRANET', th: 'ระบบหลังบ้านที่พัก CHIVARGO', zh: 'CHIVARGO 酒店管理后台' })}</Text><Text style={{ color: '#fff', fontSize: phone ? 31 : 43, lineHeight: phone ? 38 : 50, fontWeight: '900', marginTop: 10 }}>{t({ en: 'Your property, ready for every journey', th: 'ภาพรวมที่พัก พร้อมต้อนรับทุกการเดินทาง', zh: '让住宿准备好迎接每段旅程' })}</Text><Text style={{ color: '#D6F2F7', fontSize: 14, lineHeight: 22, marginTop: 10 }}>{t({ en: 'Manage property information, availability, reviews and traveller visibility from the same account.', th: 'จัดการข้อมูลที่พัก ห้องว่าง รีวิว และการมองเห็นของนักท่องเที่ยวได้ด้วยบัญชีเดียว', zh: '使用同一账户管理住宿信息、房态、评价与曝光。' })}</Text></View>;

  const goToDetails = () => lead ? onEdit(lead.id) : onAdd();

  const navItem = (label: string, icon: React.ReactNode, active = false, onPress?: () => void) => <Pressable
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole={onPress ? 'button' : undefined}
    style={{ flexDirection: 'row', alignItems: 'center', gap: 11, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12, backgroundColor: active ? '#0AAFC4' : 'transparent', opacity: onPress ? 1 : 0.62 }}
  >{icon}<Text style={{ color: '#fff', fontWeight: active ? '900' : '700', fontSize: 13 }}>{label}</Text></Pressable>;

  const metric = (value: string | number, label: string, helper: string, icon: React.ReactNode, tint: string, pale: string, onPress?: () => void) => <Pressable
    onPress={onPress}
    disabled={!onPress}
    style={({ pressed }) => ({ flexGrow: 1, flexBasis: phone ? '100%' : 205, minHeight: 112, padding: 17, borderRadius: 20, borderWidth: 1, borderColor: '#D1E7F0', backgroundColor: pressed ? '#F4FBFE' : '#fff', shadowColor: '#0B456B', shadowOpacity: 0.07, shadowRadius: 16, shadowOffset: { width: 0, height: 7 }, transform: [{ scale: pressed ? 0.99 : 1 }] })}
  ><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><View style={{ width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: pale }}>{icon}</View><View style={{ flex: 1 }}><Text style={{ color: '#073B77', fontSize: 28, fontWeight: '900', lineHeight: 31 }}>{value}</Text><Text style={{ color: '#496A80', fontSize: 12, fontWeight: '800', marginTop: 2 }}>{label}</Text></View></View><Text style={{ color: tint, fontSize: 10, fontWeight: '700', marginTop: 10 }}>{helper}</Text></Pressable>;

  return <ScrollView style={{ flex: 1, backgroundColor: '#EAF7FB' }} contentContainerStyle={{ padding: phone ? 8 : 16, paddingBottom: 44 }}>
    <View style={{ width: '100%', maxWidth: 1500, alignSelf: 'center', borderRadius: phone ? 22 : 30, overflow: 'hidden', borderWidth: 1, borderColor: '#A9D6E8', backgroundColor: '#F2FAFE', flexDirection: compact ? 'column' : 'row', shadowColor: '#073B77', shadowOpacity: 0.14, shadowRadius: 28, shadowOffset: { width: 0, height: 12 } }}>
      <View style={{ width: compact ? '100%' : 244, minHeight: compact ? undefined : 970, backgroundColor: '#07548D', padding: 16, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', width: 330, height: 180, borderRadius: 170, backgroundColor: '#08B9C5', opacity: 0.34, left: -80, bottom: -80 }} />
        <View pointerEvents="none" style={{ position: 'absolute', width: 260, height: 130, borderRadius: 140, backgroundColor: '#19D1C3', opacity: 0.22, right: -110, bottom: 20 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: compact ? 12 : 24 }}><View style={{ backgroundColor: '#fff', borderRadius: 13, padding: 5 }}><Image source={chivarGoLogo} resizeMode="contain" style={{ width: 60, height: 42 }} /></View><View><Text style={{ color: '#A9F3F5', fontSize: 10, fontWeight: '900', letterSpacing: 0.8 }}>CHIVARGO</Text><Text style={{ color: '#fff', fontSize: 18, fontWeight: '900' }}>Hotel Partner</Text></View></View>
        <View style={{ flexDirection: compact ? 'row' : 'column', flexWrap: compact ? 'wrap' : 'nowrap', gap: 5 }}>
          {navItem(t({ en: 'Overview', th: 'ภาพรวม', zh: '概览' }), <Building2 size={19} color="#fff" />, true)}
          {navItem(t({ en: 'Reservations', th: 'การจอง', zh: '预订' }), <CalendarDays size={19} color="#fff" />)}
          {navItem(t({ en: 'Rooms', th: 'ห้องพัก', zh: '客房' }), <BedDouble size={19} color="#fff" />, false, goToDetails)}
          {navItem(t({ en: 'Rates & availability', th: 'ราคาและห้องว่าง', zh: '价格与房态' }), <Coins size={19} color="#fff" />, false, goToDetails)}
          {navItem(t({ en: 'Guest reviews', th: 'รีวิวจากลูกค้า', zh: '旅客评价' }), <MessageCircle size={19} color="#fff" />, false, onReviews)}
          {navItem(t({ en: 'Property settings', th: 'ตั้งค่าที่พัก', zh: '住宿设置' }), <Settings size={19} color="#fff" />, false, goToDetails)}
        </View>
        {!compact ? <View style={{ marginTop: 'auto', padding: 12, borderRadius: 18, backgroundColor: 'rgba(2,42,78,0.42)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' }}>{heroPhoto ? <Image source={heroPhoto} resizeMode="cover" style={{ width: '100%', height: 108, borderRadius: 13 }} /> : photoPlaceholder('100%', 108, 13)}<Text style={{ color: '#fff', fontWeight: '900', marginTop: 10 }} numberOfLines={1}>{displayName}</Text><Text style={{ color: '#C7ECF5', fontSize: 11, marginTop: 3 }}>{lead?.active ? t({ en: '● Online', th: '● ออนไลน์', zh: '● 已上线' }) : t({ en: '● Setting up', th: '● กำลังตั้งค่า', zh: '● 设置中' })}</Text></View> : null}
      </View>

      <View style={{ flex: 1, minWidth: 0, padding: phone ? 12 : 22 }}>
        <View style={{ borderRadius: 18, padding: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#CDE3EC', flexDirection: phone ? 'column' : 'row', alignItems: phone ? 'stretch' : 'center', justifyContent: 'space-between', gap: 10 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1 }}>{heroPhoto ? <Image source={heroPhoto} resizeMode="cover" style={{ width: 56, height: 46, borderRadius: 11 }} /> : photoPlaceholder(56, 46, 11)}<View style={{ flex: 1 }}><Text style={{ color: '#073B77', fontWeight: '900' }} numberOfLines={1}>{displayName}</Text><Text style={{ color: '#6A8192', fontSize: 11, marginTop: 2 }}>{t({ en: 'One account · ChivarGo app and partner workspace', th: 'บัญชีเดียว · ใช้ทั้งแอปและหลังบ้านพาร์ตเนอร์', zh: '同一账户 · 应用与合作伙伴后台' })}</Text></View></View><View style={{ flexDirection: 'row', gap: 8 }}><Pressable onPress={goToDetails} style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: '#E3F6F8' }}><Text style={{ color: '#087A92', fontWeight: '900', fontSize: 12 }}>{t({ en: 'Manage property', th: 'จัดการที่พัก', zh: '管理住宿' })}</Text></Pressable><Pressable onPress={onBack} style={{ paddingHorizontal: 10, paddingVertical: 9 }}><Text style={{ color: '#60798A', fontWeight: '700', fontSize: 12 }}>{t({ en: 'Back to app', th: 'กลับหน้าแอป', zh: '返回应用' })}</Text></Pressable></View></View>

        {heroPhoto
          ? <ImageBackground source={heroPhoto} resizeMode="cover" imageStyle={{ borderRadius: 24 }} style={heroStyle}><View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(2,39,75,0.54)' }} />{heroCopy}</ImageBackground>
          : <View style={[heroStyle, { backgroundColor: '#07548D' }]}>{heroCopy}</View>}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 }}>
          {metric(shops.length, t({ en: 'Properties', th: 'ที่พักทั้งหมด', zh: '住宿总数' }), t({ en: 'Profiles in this account', th: 'โปรไฟล์ในบัญชีนี้', zh: '此账户中的资料' }), <Building2 size={23} color="#0876CF" />, '#0876CF', '#DFF2FF')}
          {metric(published, t({ en: 'Published', th: 'เผยแพร่แล้ว', zh: '已发布' }), t({ en: 'Visible to travellers', th: 'นักท่องเที่ยวค้นพบได้', zh: '旅客可见' }), <Users size={23} color="#159B60" />, '#159B60', '#DDF8EA')}
          {metric('—', t({ en: 'Occupancy today', th: 'อัตราเข้าพักวันนี้', zh: '今日入住率' }), t({ en: 'Set rooms and inventory to calculate', th: 'ตั้งค่าห้องและจำนวนว่างเพื่อคำนวณ', zh: '设置客房与库存后计算' }), <BedDouble size={23} color="#7559E8" />, '#7559E8', '#ECE8FF')}
          {metric(reviewCount, t({ en: 'Traveller reviews', th: 'รีวิวจากนักเดินทาง', zh: '旅客评价' }), t({ en: 'Open review management', th: 'กดเพื่อดูและตอบรีวิว', zh: '点击管理评价' }), <Star size={23} color="#E6A100" />, '#C28500', '#FFF1C9', onReviews)}
        </View>

        <View style={{ flexDirection: compact ? 'column' : 'row', gap: 14, marginTop: 14 }}>
          {/* This card used to draw 14 tiles from `new Date()`, each one reading "Set rooms",
              with the first three tinted differently for no reason. Nothing fed it, so it looked
              like a live availability calendar and was not one. The real nightly inventory already exists
              server-side in `accommodationCalendar`; until this screen reads it, say so. */}
          <View style={{ ...share(0.88), borderRadius: 21, padding: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1E6EF' }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><CalendarDays size={20} color="#0876CF" /><Text style={{ color: '#073B77', fontSize: 18, fontWeight: '900' }}>{t({ en: '14-day availability', th: 'ปฏิทินห้องว่าง 14 วัน', zh: '14天房态' })}</Text></View><Pressable onPress={goToDetails}><Text style={{ color: '#0876CF', fontWeight: '800', fontSize: 12 }}>{t({ en: 'Set up', th: 'ตั้งค่า', zh: '设置' })} →</Text></Pressable></View><View style={{ minHeight: 150, marginTop: 14, borderRadius: 16, backgroundColor: '#F5FAFD', borderWidth: 1, borderStyle: 'dashed', borderColor: '#BBD9E7', alignItems: 'center', justifyContent: 'center', padding: 20 }}><Text style={{ color: '#073B77', fontWeight: '900', fontSize: 16, textAlign: 'center' }}>{t({ en: 'The calendar is not set up yet', th: 'ยังไม่ได้ตั้งค่าปฏิทินห้องว่าง', zh: '房态日历尚未设置' })}</Text><Text style={{ color: '#60798A', textAlign: 'center', lineHeight: 20, marginTop: 6 }}>{t({ en: 'Add room types and how many rooms are free each night, and the real 14 days appear here.', th: 'เพิ่มประเภทห้องและจำนวนห้องว่างในแต่ละคืน แล้วปฏิทิน 14 วันจริงจะขึ้นที่นี่', zh: '添加房型与每晚可售房量后，这里会显示真实的 14 天房态。' })}</Text></View></View>
          <View style={{ ...share(1.12), borderRadius: 21, padding: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1E6EF' }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><BedDouble size={20} color="#0876CF" /><Text style={{ color: '#073B77', fontSize: 18, fontWeight: '900' }}>{t({ en: 'Recent reservations', th: 'การจองล่าสุด', zh: '最新预订' })}</Text></View><View style={{ minHeight: 180, marginTop: 14, borderRadius: 16, backgroundColor: '#F5FAFD', borderWidth: 1, borderStyle: 'dashed', borderColor: '#BBD9E7', alignItems: 'center', justifyContent: 'center', padding: 22 }}><View style={{ width: 54, height: 54, borderRadius: 17, backgroundColor: '#DFF2FF', alignItems: 'center', justifyContent: 'center' }}><CalendarDays size={26} color="#0876CF" /></View><Text style={{ color: '#073B77', fontWeight: '900', fontSize: 17, marginTop: 13 }}>{t({ en: 'Reservations are not shown here yet', th: 'หน้านี้ยังไม่แสดงรายการจอง', zh: '此页面暂不显示预订' })}</Text><Text style={{ color: '#60798A', textAlign: 'center', lineHeight: 20, marginTop: 5 }}>{t({ en: 'Add room types, prices and availability before accepting reservations.', th: 'เพิ่มประเภทห้อง ราคา และจำนวนห้องว่าง ก่อนเริ่มรับการจอง', zh: '添加房型、价格与房态后开始接收预订。' })}</Text></View></View>
        </View>

        <View style={{ flexDirection: compact ? 'column' : 'row', gap: 14, marginTop: 14 }}>
          <View style={{ ...share(1.35), borderRadius: 21, padding: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1E6EF' }}><View style={{ flexDirection: phone ? 'column' : 'row', justifyContent: 'space-between', gap: 8 }}><View><Text style={{ color: '#073B77', fontSize: 19, fontWeight: '900' }}>{t({ en: 'Room types', th: 'ประเภทห้องพัก', zh: '房型' })}</Text><Text style={{ color: '#60798A', fontSize: 11, marginTop: 3 }}>{t({ en: 'The rooms you have entered, with your own photographs.', th: 'ห้องที่คุณกรอกไว้ พร้อมรูปถ่ายจริงของคุณ', zh: '您已录入的房型与实拍照片。' })}</Text></View><Pressable onPress={goToDetails}><Text style={{ color: '#0876CF', fontWeight: '900' }}>{t({ en: 'Manage rooms', th: 'จัดการห้อง', zh: '管理房型' })} →</Text></Pressable></View><View style={{ minHeight: 168, marginTop: 14, borderRadius: 16, backgroundColor: '#F5FAFD', borderWidth: 1, borderStyle: 'dashed', borderColor: '#BBD9E7', alignItems: 'center', justifyContent: 'center', padding: 22 }}><View style={{ width: 54, height: 54, borderRadius: 17, backgroundColor: '#E3F2FB', alignItems: 'center', justifyContent: 'center' }}><BedDouble size={26} color="#3E8FD0" /></View><Text style={{ color: '#073B77', fontWeight: '900', marginTop: 12 }}>{t({ en: 'No room types yet', th: 'ยังไม่ได้เพิ่มประเภทห้องพัก', zh: '尚未添加房型' })}</Text><Text style={{ color: '#60798A', fontSize: 12, marginTop: 6, textAlign: 'center' }}>{t({ en: 'Add your rooms with your own photographs and they appear here.', th: 'เพิ่มห้องของคุณพร้อมรูปถ่ายจริง แล้วจะขึ้นที่นี่', zh: '添加客房与实拍照片后会显示在这里。' })}</Text><Pressable onPress={goToDetails} style={{ marginTop: 14, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#1766D6' }}><Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{t({ en: 'Add a room type', th: 'เพิ่มประเภทห้องพัก', zh: '添加房型' })}</Text></Pressable></View></View>
          <View style={{ ...share(0.65), borderRadius: 21, padding: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#D1E6EF' }}><Text style={{ color: '#073B77', fontSize: 19, fontWeight: '900' }}>{t({ en: 'Quick actions', th: 'เครื่องมือด่วน', zh: '快捷工具' })}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 14 }}>{[
            { label: t({ en: 'Property details', th: 'ข้อมูลที่พัก', zh: '住宿资料' }), color: '#E7F5FF', action: goToDetails },
            { label: t({ en: 'Photos & facilities', th: 'รูปภาพและสิ่งอำนวยความสะดวก', zh: '图片与设施' }), color: '#E5FAF5', action: goToDetails },
            { label: t({ en: 'Guest reviews', th: 'รีวิวจากลูกค้า', zh: '旅客评价' }), color: '#FFF5D9', action: onReviews },
            { label: t({ en: 'Public profile', th: 'หน้าโปรไฟล์สาธารณะ', zh: '公开资料' }), color: '#F0ECFF', action: lead ? () => onOpenShop(lead.id) : goToDetails },
          ].map((item) => <Pressable key={item.label} onPress={item.action} style={{ flexGrow: 1, flexBasis: 120, minHeight: 78, borderRadius: 15, padding: 13, backgroundColor: item.color, justifyContent: 'space-between' }}><Text style={{ color: '#173F68', fontSize: 12, fontWeight: '900' }}>{item.label}</Text><ChevronRight size={17} color="#0876CF" style={{ alignSelf: 'flex-end' }} /></Pressable>)}</View></View>
        </View>
      </View>
    </View>
  </ScrollView>;
}
