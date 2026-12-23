import React from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import {
  Bath, BedDouble, Building2, CalendarDays, Camera, Check, ChevronRight, Clock3, Coffee,
  ChevronDown, Image as ImageIcon, Languages, MapPin, Maximize2, Search, ShieldCheck, Users, Waves,
} from 'lucide-react-native';
import { islandDateKey, type AccommodationPublicDetail, type AccommodationPublicRate } from '@chivago/core';
import { api } from '../api/client.ts';
import { photoUri } from '../api/photos.ts';
import { CLIPS_DOOR_CLEAR } from '../components/ClipsDoor.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { Button } from '../components/Button.tsx';
import { Body, Heading, Label } from '../components/Type.tsx';
import { ErrorState, LoadingState } from '../components/States.tsx';
import { useAsync } from '../state/store.tsx';
import { color, gutter, radius, shadow } from '../theme/index.ts';
import { t } from '../i18n/locale.ts';
import { formatDate, formatInteger } from '../i18n/format.ts';

const DAY = 86_400_000;
const copy = {
  context: { en: 'Accommodation details', th: 'รายละเอียดที่พัก', zh: '住宿详情' },
  rooms: { en: 'Room types and offers', th: 'ประเภทห้องและตัวเลือก', zh: '房型与价格' },
  roomsLead: { en: 'Room information, rates and availability come directly from the operator.', th: 'ข้อมูลห้อง ราคา และห้องว่างมาจากผู้ประกอบการโดยตรง', zh: '房型、价格和库存均由经营者直接提供。' },
  facilities: { en: 'Facilities', th: 'สิ่งอำนวยความสะดวก', zh: '设施' },
  about: { en: 'About this accommodation', th: 'เกี่ยวกับที่พัก', zh: '住宿简介' },
  policies: { en: 'Policies', th: 'นโยบายที่พัก', zh: '住宿政策' },
  chooseDates: { en: 'Choose your stay date', th: 'เลือกวันที่เข้าพัก', zh: '选择入住日期' },
  oneNight: { en: '1 night', th: '1 คืน', zh: '1晚' },
  guests: { en: 'guests', th: 'ผู้เข้าพัก', zh: '位住客' },
  children: { en: 'children', th: 'เด็ก', zh: '名儿童' },
  roomsLeft: (n: number) => ({ en: `${n} rooms left`, th: `เหลือ ${n} ห้อง`, zh: `仅剩${n}间` }),
  ask: { en: 'Ask this accommodation', th: 'สอบถามที่พัก', zh: '咨询住宿' },
  book: { en: 'Book this room', th: 'จองห้องนี้', zh: '预订此房型' },
  bookNote: { en: 'Booking holds the room for 15 minutes while you pay.', th: 'การจองจะกันห้องไว้ 15 นาทีระหว่างชำระเงิน', zh: '预订将为您保留房间 15 分钟以完成付款。' },
  notBooking: { en: 'Booking a room holds it and writes a real reservation. Asking only sends a question to the operator.', th: 'การจองห้องจะกันห้องไว้และสร้างใบจองจริง ส่วนการถามเป็นเพียงคำถามถึงผู้ประกอบการ', zh: '预订房间会锁定房间并生成真实订单；咨询仅向经营者发送问题。' },
  bookingClosed: { en: 'This accommodation does not take bookings in the app yet. Please contact it to book.', th: 'ที่พักนี้ยังไม่เปิดให้จองในแอป กรุณาติดต่อที่พักโดยตรงเพื่อจอง', zh: '该住宿尚未开放 App 内预订，请直接联系住宿方预订。' },
  breakfast: { en: 'Breakfast included', th: 'รวมอาหารเช้า', zh: '含早餐' },
  noBreakfast: { en: 'Room only', th: 'ไม่รวมอาหารเช้า', zh: '仅住宿' },
  selectDates: { en: 'Select dates to check price and availability', th: 'เลือกวันที่เพื่อดูราคาและห้องว่าง', zh: '选择日期以查看价格和库存' },
  noInventory: { en: 'No verified inventory for these dates', th: 'ยังไม่มีห้องว่างที่ยืนยันสำหรับวันที่เลือก', zh: '所选日期暂无已确认库存' },
  soldOut: { en: 'Sold out for these dates', th: 'ห้องเต็มในวันที่เลือก', zh: '所选日期已售罄' },
  restriction: { en: 'This stay does not meet the rate conditions', th: 'ช่วงวันที่เลือกไม่ตรงเงื่อนไขแพ็กเกจ', zh: '所选住宿日期不符合价格条件' },
  perNight: { en: 'per night', th: 'ต่อคืน', zh: '每晚' },
  total: { en: 'stay total', th: 'รวมตลอดการเข้าพัก', zh: '住宿总价' },
  noRooms: { en: 'The operator has not published room types yet.', th: 'ผู้ประกอบการยังไม่ได้เผยแพร่ประเภทห้อง', zh: '经营者尚未发布房型。' },
  directions: { en: 'Open directions', th: 'เปิดเส้นทาง', zh: '打开导航' },
  checkIn: { en: 'Check-in', th: 'เช็กอิน', zh: '入住' },
  checkOut: { en: 'Check-out', th: 'เช็กเอาต์', zh: '退房' },
  operatorSource: { en: 'Information supplied by the accommodation', th: 'ข้อมูลจากผู้ประกอบการที่พัก', zh: '住宿经营者提供的信息' },
  operatorSourceLead: { en: 'Room types, policies, rates and inventory are shown from the operator’s published record.', th: 'ประเภทห้อง นโยบาย ราคา และห้องว่าง แสดงจากข้อมูลที่ผู้ประกอบการเผยแพร่', zh: '房型、政策、价格和库存均来自经营者发布的记录。' },
  gallery: { en: 'Property gallery', th: 'รูปทั้งหมดของที่พัก', zh: '住宿图片' },
  roomTypes: { en: 'room types', th: 'ประเภทห้อง', zh: '种房型' },
  facilityCount: { en: 'facilities', th: 'สิ่งอำนวยความสะดวก', zh: '项设施' },
  verifiedDetail: { en: 'Operator-published details', th: 'ข้อมูลที่ผู้ประกอบการเผยแพร่', zh: '经营者发布的信息' },
  roomDetails: { en: 'Room details', th: 'รายละเอียดห้อง', zh: '客房详情' },
  catalogOnly: { en: 'Room catalogue available · rates and availability are awaiting the accommodation', th: 'เปิดดูประเภทห้องได้แล้ว · ราคาและห้องว่างรอผู้ประกอบการยืนยัน', zh: '房型目录已开放 · 价格和库存等待住宿方确认' },
  /* A listing the operator can already see in the app but has not published. */
  notPublished: { en: 'This accommodation has not finished its listing yet, so rooms cannot be booked in the app.', th: 'ที่พักนี้ยังทำรายการไม่เสร็จ จึงยังจองในแอปไม่ได้', zh: '此住宿尚未完成上架，暂时无法在 App 内预订。' },
  notOnSale: { en: 'Not bookable in the app yet. The accommodation has not opened a rate and nights for this room.', th: 'ยังจองในแอปไม่ได้ ผู้ประกอบการยังไม่ได้เปิดราคาและวันว่างของห้องนี้', zh: '暂无法在 App 内预订。住宿方尚未为此房型开放价格与可售日期。' },
  referencePrice: { en: 'A reference figure the accommodation saved, not a rate you can book at.', th: 'เป็นราคาอ้างอิงที่ผู้ประกอบการบันทึกไว้ ยังไม่ใช่ราคาที่จองได้', zh: '这是住宿方保存的参考价，并非可预订价格。' },
  pricingPending: { en: 'The accommodation has not published a rate plan for this room yet.', th: 'ผู้ประกอบการยังไม่ได้เผยแพร่แพ็กเกจราคาและห้องว่างของห้องนี้', zh: '住宿方尚未发布此房型的价格套餐和库存。' },
  call: { en: 'Call accommodation', th: 'โทรหาที่พัก', zh: '致电住宿' },
  email: { en: 'Email accommodation', th: 'อีเมลหาที่พัก', zh: '发送邮件' },
  noReviews: { en: 'No guest reviews yet', th: 'ยังไม่มีรีวิวจากผู้เข้าพัก', zh: '暂无住客评价' },
  reviews: { en: 'guest reviews', th: 'รีวิวจากผู้เข้าพัก', zh: '条住客评价' },
  viewRates: { en: 'View rates', th: 'ดูราคา', zh: '查看价格' },
  adult: { en: 'adult', th: 'ผู้ใหญ่', zh: '位成人' },
  room: { en: 'room', th: 'ห้อง', zh: '间客房' },
} as const;

const AMENITIES: Record<string, { en:string;th:string;zh:string }> = {
  wifi:{en:'Wi-Fi',th:'Wi-Fi',zh:'Wi-Fi'}, parking:{en:'Parking',th:'ที่จอดรถ',zh:'停车场'},
  pool:{en:'Swimming pool',th:'สระว่ายน้ำ',zh:'游泳池'}, restaurant:{en:'Restaurant',th:'ห้องอาหาร',zh:'餐厅'},
  fitness:{en:'Fitness',th:'ห้องฟิตเนส',zh:'健身房'}, airport_transfer:{en:'Transfer',th:'รถรับส่ง',zh:'接送服务'},
  accessible:{en:'Accessible',th:'รองรับผู้พิการ',zh:'无障碍设施'}, air_conditioning:{en:'Air conditioning',th:'เครื่องปรับอากาศ',zh:'空调'},
  tv:{en:'TV',th:'โทรทัศน์',zh:'电视'}, refrigerator:{en:'Refrigerator',th:'ตู้เย็น',zh:'冰箱'},
  coffee_maker:{en:'Coffee maker',th:'เครื่องชงกาแฟ',zh:'咖啡机'}, private_bathroom:{en:'Private bathroom',th:'ห้องน้ำส่วนตัว',zh:'私人浴室'},
  safety_box:{en:'Safety box',th:'ตู้เซฟ',zh:'保险箱'}, work_desk:{en:'Work desk',th:'โต๊ะทำงาน',zh:'书桌'},
  washing_machine:{en:'Washing machine',th:'เครื่องซักผ้า',zh:'洗衣机'}, balcony:{en:'Balcony',th:'ระเบียง',zh:'阳台'},
};

const dayAt = (offset: number) => islandDateKey(new Date(Date.now() + offset * DAY));
const dateLabel = (value: string) => formatDate(new Date(`${value}T12:00:00+07:00`), {
  weekday:'short', day:'numeric', month:'short', timeZone:'Asia/Bangkok',
});

function Photo({ uri, alt, height = 210 }: { uri?:string;alt?:string;height?:number }) {
  if (!uri) return <View style={{ height, backgroundColor:'#E2F4F8', alignItems:'center', justifyContent:'center' }}><Camera size={36} color={color.brand} /><Body size={13} colour={color.neutral700} style={{ marginTop:8 }}>{t({en:'No photo published',th:'ยังไม่มีรูปที่เผยแพร่',zh:'暂无已发布照片'})}</Body></View>;
  return <Image source={{ uri:photoUri(uri) }} accessibilityLabel={alt || undefined} resizeMode="cover" style={{ width:'100%',height,backgroundColor:color.neutral200 }} />;
}

function QuickFact({ icon, value, label }: { icon:React.ReactNode;value:string;label:string }) {
  return <View style={{ flex:1,minWidth:132,padding:13,borderRadius:14,borderWidth:1,borderColor:'#D4EAF3',backgroundColor:'#F7FCFF' }}>
    <View style={{ flexDirection:'row',alignItems:'center',gap:7 }}>{icon}<Heading size={17}>{value}</Heading></View>
    <Body size={13} colour={color.neutral700} style={{ marginTop:4 }}>{label}</Body>
  </View>;
}

function SourceNotice({ catalog }: { catalog:boolean }) {
  return <View style={{ flexDirection:'row',gap:10,alignItems:'flex-start',padding:13,borderRadius:14,backgroundColor:'#EAF8F2',borderWidth:1,borderColor:'#BDE6D4' }}>
    <ShieldCheck size={20} color="#087F58" />
    <View style={{ flex:1 }}><Label size={10} colour="#087F58">{t(copy.operatorSource)}</Label><Body size={13} colour={color.neutral700} style={{ marginTop:3 }}>{t(catalog?copy.catalogOnly:copy.operatorSourceLead)}</Body></View>
  </View>;
}

function RoomFact({ icon, children }: { icon:React.ReactNode;children:React.ReactNode }) {
  return <View style={{ flexDirection:'row',alignItems:'center',gap:5 }}>{icon}<Body size={13} colour="#536D82">{children}</Body></View>;
}

export function StaySearchBar({
  propertyName, checkIn, checkOut, adults, wide, pickerOpen,
  onPropertyNameChange, onCheckInChange, onCheckOutChange, onToggleDates, onCycleNights, onCycleAdults, onSearch, searching = false,
}: {
  propertyName:string;checkIn:string;checkOut:string;adults:number;wide:boolean;pickerOpen:boolean;
  onPropertyNameChange?:(value:string)=>void;onCheckInChange?:(value:string)=>void;onCheckOutChange?:(value:string)=>void;onToggleDates:()=>void;onCycleNights:()=>void;onCycleAdults:()=>void;onSearch:()=>void;searching?:boolean;
}) {
  const cell = { minHeight:54,backgroundColor:'#fff',borderRadius:8,borderWidth:1,borderColor:'#D8E1EA',paddingHorizontal:14,justifyContent:'center' as const };
  const webDate=(value:string,onChange?:(value:string)=>void,label?:string)=>React.createElement('input',{
    type:'date',value,'aria-label':label,onChange:(event:React.ChangeEvent<HTMLInputElement>)=>onChange?.(event.target.value),
    style:{width:'100%',border:0,outline:'none',background:'transparent',color:'#17365F',font:'inherit',fontWeight:700,cursor:'pointer'},
  });
  return <View style={{ backgroundColor:'#17264E',padding:wide?12:10,borderRadius:wide?12:0,flexDirection:'row',flexWrap:wide?'nowrap':'wrap',gap:8 }}>
    <View style={[cell,{ flexBasis:wide?320:'100%',flexGrow:wide?1:0,flexDirection:'row',alignItems:'center',gap:10 }]}>
      <Search size={20} color="#17365F"/>{onPropertyNameChange?<TextInput value={propertyName} onChangeText={onPropertyNameChange} placeholder={t({en:'Search accommodation',th:'ค้นหาที่พัก',zh:'搜索住宿'})} placeholderTextColor={color.neutral600} style={{ flex:1,minHeight:48,color:color.text,fontSize:14,paddingVertical:0 }}/>:<Body size={14} numberOfLines={1} style={{ flex:1 }}>{propertyName}</Body>}
    </View>
    {Platform.OS==='web'&&onCheckInChange?<View style={[cell,{ flexBasis:wide?158:'48%',flexGrow:1,flexDirection:'row',alignItems:'center',gap:10 }]}><CalendarDays size={20} color="#17365F"/><View style={{ flex:1 }}><Body size={13} colour={color.neutral700}>{t(copy.checkIn)}</Body>{webDate(checkIn,onCheckInChange,t(copy.checkIn))}</View></View>:<Pressable accessibilityRole="button" accessibilityState={{ expanded:pickerOpen }} onPress={onToggleDates} style={[cell,{ flexBasis:wide?158:'48%',flexGrow:1,flexDirection:'row',alignItems:'center',gap:10 }]}><CalendarDays size={20} color="#17365F"/><View style={{ flex:1 }}><Label size={9}>{dateLabel(checkIn)}</Label><Body size={13} colour={color.neutral700}>{t(copy.checkIn)}</Body></View></Pressable>}
    {Platform.OS==='web'&&onCheckOutChange?<View style={[cell,{ flexBasis:wide?158:'48%',flexGrow:1,flexDirection:'row',alignItems:'center',gap:10 }]}><CalendarDays size={20} color="#17365F"/><View style={{ flex:1 }}><Body size={13} colour={color.neutral700}>{t(copy.checkOut)}</Body>{webDate(checkOut,onCheckOutChange,t(copy.checkOut))}</View></View>:<Pressable accessibilityRole="button" onPress={onCycleNights} style={[cell,{ flexBasis:wide?158:'48%',flexGrow:1,flexDirection:'row',alignItems:'center',gap:10 }]}><CalendarDays size={20} color="#17365F"/><View style={{ flex:1 }}><Label size={9}>{dateLabel(checkOut)}</Label><Body size={13} colour={color.neutral700}>{t(copy.checkOut)}</Body></View></Pressable>}
    <Pressable accessibilityRole="button" onPress={onCycleAdults} style={[cell,{ flexBasis:wide?210:'58%',flexGrow:1,flexDirection:'row',alignItems:'center',gap:10 }]}>
      <Users size={20} color="#17365F"/><View style={{ flex:1 }}><Label size={9}>{t(copy.adult)} {adults} {t({en:'people',th:'คน',zh:'人'})}</Label><Body size={13} colour={color.neutral700}>1 {t(copy.room)}</Body></View><ChevronDown size={17} color="#17365F"/>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{disabled:searching}} disabled={searching} onPress={onSearch} style={{ minHeight:54,flexBasis:wide?146:'38%',flexGrow:1,borderRadius:999,backgroundColor:searching?'#7896BA':'#1266D6',alignItems:'center',justifyContent:'center',paddingHorizontal:18 }}>
      <Label size={11} colour="#fff">{searching?t({en:'Searching…',th:'กำลังหา…',zh:'搜索中…'}):t(copy.viewRates)}</Label>
    </Pressable>
  </View>;
}

function RateCard({ rate, onAsk, onBook }: { rate:AccommodationPublicRate;onAsk?:()=>void;onBook?:()=>void }) {
  const unavailable = rate.unavailableReason === 'sold_out' ? copy.soldOut
    : rate.unavailableReason === 'stay_restriction' ? copy.restriction
      : rate.unavailableReason === 'not_published' ? copy.notPublished
        : rate.unavailableReason === 'no_inventory' ? copy.noInventory : copy.selectDates;
  return <View style={{ marginTop:14,padding:16,borderWidth:1,borderColor:'#B9E0E6',borderRadius:18,backgroundColor:'#F9FEFF' }}>
    <View style={{ flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',gap:12 }}>
      <View style={{ flex:1 }}>
        <Heading size={17}>{rate.name}</Heading>
        <View style={{ flexDirection:'row',alignItems:'center',gap:6,marginTop:7 }}><Coffee size={16} color="#087F73"/><Body size={13} colour="#087F73">{t(rate.breakfastIncluded?copy.breakfast:copy.noBreakfast)}</Body></View>
        <Body size={13} colour={color.neutral700} style={{ marginTop:5 }}>{rate.cancellationPolicy}</Body>
        <Body size={13} colour={color.neutral700}>{rate.paymentPolicy}</Body>
      </View>
      <View style={{ alignItems:'flex-end',minWidth:112 }}>
        {rate.nightlyPriceTHB!==null ? <><Heading size={24} colour="#D44D18">฿{formatInteger(rate.nightlyPriceTHB)}</Heading><Body size={13} colour={color.neutral700}>{t(copy.perNight)}</Body><Body size={13} colour={color.neutral700}>฿{formatInteger(rate.totalPriceTHB!)} {t(copy.total)}</Body></> : rate.fromTHB!==null ? <><Heading size={20} colour="#D44D18">฿{formatInteger(rate.fromTHB)}</Heading><Body size={13} colour={color.neutral700}>{t({en:'operator rate from',th:'ราคาเริ่มต้นจากผู้ประกอบการ',zh:'经营者起价'})}</Body></> : null}
      </View>
    </View>
    {rate.availableRooms!==null && rate.availableRooms>0 ? <View style={{ alignSelf:'flex-start',marginTop:12,paddingHorizontal:10,paddingVertical:6,borderRadius:999,backgroundColor:'#E5F7EA' }}><Label size={10} colour="#087F3D">{t(copy.roomsLeft(rate.availableRooms))}</Label></View> : <Body size={13} colour={rate.available===false?'#A33A2B':color.neutral700} style={{ marginTop:10 }}>{t(unavailable)}</Body>}
    {onBook&&rate.available===true?<><Button label={t(copy.book)} onPress={onBook} height={46} style={{ marginTop:12 }} /><Body size={13} colour={color.neutral700} style={{ marginTop:7 }}>{t(copy.bookNote)}</Body></>:null}
    {onAsk?<Button label={t(copy.ask)} variant={onBook&&rate.available===true?'secondary':'primary'} onPress={onAsk} height={44} disabled={rate.available===false} style={{ marginTop:onBook&&rate.available===true?10:12 }} />:null}
  </View>;
}

function StartingPriceCard({ amount, onAsk }: { amount:number;onAsk?:()=>void }) {
  return <View style={{ marginTop:14,padding:16,borderWidth:1,borderColor:'#F0C46D',borderRadius:18,backgroundColor:'#FFF9EC' }}>
    <View style={{ flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap' }}>
      <View style={{ flex:1,minWidth:210 }}>
        <Label size={9} colour="#9A6100">{t({en:'OPERATOR STARTING PRICE',th:'ราคาเริ่มต้นจากผู้ประกอบการ',zh:'经营者起价'})}</Label>
        <Body size={13} colour="#744A00" style={{ marginTop:7 }}>{t(copy.notOnSale)}</Body>
        <Body size={13} colour={color.neutral700} style={{ marginTop:5 }}>{t(copy.referencePrice)}</Body>
      </View>
      <View style={{ alignItems:'flex-end',minWidth:112 }}><Heading size={24} colour="#9A6100">฿{formatInteger(amount)}</Heading><Body size={13} colour={color.neutral700}>{t(copy.perNight)}</Body></View>
    </View>
    {onAsk?<Button label={t(copy.ask)} onPress={onAsk} height={44} style={{ marginTop:12 }}/>:null}
  </View>;
}


type ShopSummary = { rating:number|null;reviewCount:number;phone:string;email:string };

function Detail({ data, onAsk, onBook, wide, shopSummary }: { data:AccommodationPublicDetail;onAsk?:()=>void;onBook?:(room:{id:string;name:string},rateId:string)=>void;wide:boolean;shopSummary?:ShopSummary }) {
  const [mainPhoto,...otherPhotos]=data.photos;
  return <>
    <View style={[wide?shadow.card:{},{ position:'relative',flexDirection:wide?'row':'column',gap:wide?8:0,padding:wide?8:0,overflow:'hidden',borderRadius:wide?24:0,borderWidth:wide?1:0,borderColor:'#CFE5ED',backgroundColor:color.surface }]}>
      <View style={{ flex:wide?1.7:undefined,overflow:'hidden',borderRadius:wide?16:0 }}><Photo uri={mainPhoto?.url} alt={mainPhoto?.altText} height={wide?360:238}/></View>
      {wide&&otherPhotos.length ? <View style={{ flex:1,gap:8 }}>{otherPhotos.slice(0,2).map((photo)=><View key={photo.id} style={{ flex:1,overflow:'hidden',borderRadius:16 }}><Photo uri={photo.url} alt={photo.altText} height={176}/></View>)}</View>:null}
      {data.photos.length?<View style={{ position:'absolute',right:wide?18:12,bottom:wide?18:12,flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:12,paddingVertical:8,borderRadius:12,backgroundColor:'rgba(7,36,73,.9)',borderWidth:1,borderColor:'rgba(255,255,255,.35)' }}><ImageIcon size={15} color="#fff"/><Label size={10} colour="#fff">{data.photos.length} · {t(copy.gallery)}</Label></View>:null}
    </View>
    {!wide&&otherPhotos.length?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap:8,paddingHorizontal:gutter,paddingTop:8 }}>{otherPhotos.map((photo)=><View key={photo.id} style={{ width:120,overflow:'hidden',borderRadius:12 }}><Photo uri={photo.url} alt={photo.altText} height={76}/></View>)}</ScrollView>:null}

    <View style={{ flexDirection:wide?'row':'column',gap:16,paddingHorizontal:wide?0:gutter,marginTop:18 }}>
      <View style={{ flex:1 }}>
        <View style={[shadow.card,{ padding:18,borderRadius:radius.md,backgroundColor:color.surface,borderWidth:1,borderColor:'#DCEFF5' }]}>
          <View style={{ flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap' }}><Label size={10} colour={color.brand}>{data.propertyType.toUpperCase()}</Label><View style={{ flexDirection:'row',alignItems:'center',gap:5,paddingHorizontal:9,paddingVertical:5,borderRadius:999,backgroundColor:'#EAF8F2' }}><ShieldCheck size={14} color="#087F58"/><Label size={9} colour="#087F58">{t(copy.verifiedDetail)}</Label></View></View>
          <Heading size={wide?28:23} style={{ marginTop:5 }}>{t({en:data.nameEn,th:data.nameTh,zh:data.nameEn})}</Heading>
          <View style={{ flexDirection:'row',gap:7,alignItems:'flex-start',marginTop:8 }}><MapPin size={17} color={color.brand}/><Body size={13} colour={color.neutral700} style={{ flex:1 }}>{data.address}</Body></View>
          <Body size={13} colour={color.neutral700} style={{ marginTop:5 }}>{t({en:`Managed by ${data.operatorName}`,th:`ดูแลโดย ${data.operatorName}`,zh:`由 ${data.operatorName} 管理`})}</Body>
          {shopSummary?<Body size={13} colour={shopSummary.rating===null?color.neutral700:'#B65A00'} style={{ marginTop:7 }}>{shopSummary.rating===null?t(copy.noReviews):`★ ${shopSummary.rating.toFixed(1)} · ${shopSummary.reviewCount} ${t(copy.reviews)}`}</Body>:null}
          {data.catalogStatus==='catalog'?<View style={{ marginTop:13,padding:11,borderRadius:12,backgroundColor:'#FFF7E7',borderWidth:1,borderColor:'#F5D48A' }}><Body size={13} colour="#744A00">{t(copy.catalogOnly)}</Body></View>:null}
          <View style={{ flexDirection:'row',flexWrap:'wrap',gap:9,marginTop:16 }}><QuickFact icon={<BedDouble size={18} color={color.brand}/>} value={formatInteger(data.rooms.length)} label={t(copy.roomTypes)}/><QuickFact icon={<Check size={18} color="#087F58"/>} value={formatInteger(data.amenities.length)} label={t(copy.facilityCount)}/><QuickFact icon={<ImageIcon size={18} color="#8A5BC4"/>} value={formatInteger(data.photos.length)} label={t(copy.gallery)}/></View>
        </View>

        <View style={[shadow.card,{ marginTop:14,padding:18,borderRadius:radius.md,backgroundColor:color.surface,borderWidth:1,borderColor:'#DCEFF5' }]}>
          <View style={{ flexDirection:'row',alignItems:'center',gap:8 }}><Building2 size={20} color={color.brand}/><Heading size={18}>{t(copy.facilities)}</Heading></View>
          <View style={{ flexDirection:'row',flexWrap:'wrap',gap:8,marginTop:12 }}>{data.amenities.map((key)=><View key={key} style={{ flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:10,paddingVertical:8,borderRadius:999,backgroundColor:'#EAF8FA' }}><Check size={14} color="#087F73"/><Body size={13}>{t(AMENITIES[key]??{en:key,th:key,zh:key})}</Body></View>)}</View>
          <View style={{ flexDirection:'row',flexWrap:'wrap',gap:18,marginTop:16 }}><View style={{ flexDirection:'row',gap:7 }}><Clock3 size={17} color={color.brand}/><Body size={13}>{t(copy.checkIn)} {data.checkInFrom}</Body></View><View style={{ flexDirection:'row',gap:7 }}><Clock3 size={17} color={color.brand}/><Body size={13}>{t(copy.checkOut)} {data.checkOutUntil}</Body></View>{data.staffLanguages.length?<View style={{ flexDirection:'row',gap:7 }}><Languages size={17} color={color.brand}/><Body size={13}>{data.staffLanguages.join(', ')}</Body></View>:null}</View>
        </View>
      </View>
      <View style={{ width:wide?310:undefined }}>
        <View style={[shadow.card,{ padding:18,borderRadius:radius.md,backgroundColor:'#F0FBFC',borderWidth:1,borderColor:'#BFE4EA' }]}>
          <Heading size={17}>{t(copy.chooseDates)}</Heading>
          <View style={{ flexDirection:'row',gap:10,marginTop:12 }}><View style={{ flex:1 }}><Label size={9}>{t(copy.checkIn)}</Label><Body size={14} style={{ marginTop:4 }}>{data.stay?dateLabel(data.stay.checkIn):'—'}</Body></View><ChevronRight size={18} color={color.brand}/><View style={{ flex:1 }}><Label size={9}>{t(copy.checkOut)}</Label><Body size={14} style={{ marginTop:4 }}>{data.stay?dateLabel(data.stay.checkOut):'—'}</Body></View></View>
          <Body size={13} colour={color.neutral700} style={{ marginTop:10 }}>{t(onBook?copy.notBooking:copy.bookingClosed)}</Body>
          {data.lat!==null&&data.lng!==null?<Button label={t(copy.directions)} variant="secondary" height={42} onPress={()=>void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${data.lat},${data.lng}`)} style={{ marginTop:12 }}/>:null}
          {shopSummary?.phone?<Button label={t(copy.call)} variant="secondary" height={42} onPress={()=>void Linking.openURL(`tel:${shopSummary.phone}`)} style={{ marginTop:10 }}/>:null}
          {shopSummary?.email?<Button label={t(copy.email)} variant="secondary" height={42} onPress={()=>void Linking.openURL(`mailto:${shopSummary.email}`)} style={{ marginTop:10 }}/>:null}
        </View>
        <View style={{ marginTop:12 }}><SourceNotice catalog={data.catalogStatus==='catalog'}/></View>
      </View>
    </View>

    <View style={{ paddingHorizontal:wide?0:gutter,marginTop:24 }}><Heading size={24}>{t(copy.rooms)}</Heading><Body size={13} colour={color.neutral700} style={{ marginTop:4 }}>{t(copy.roomsLead)}</Body>
      {data.rooms.length===0?<Body size={14} colour={color.neutral700} style={{ marginTop:16 }}>{t(copy.noRooms)}</Body>:data.rooms.map((room)=><View key={room.id} style={[shadow.card,{ marginTop:16,backgroundColor:color.surface,borderRadius:22,borderWidth:1,borderColor:'#CBE5EE',overflow:'hidden',flexDirection:wide?'row':'column' }]}>
        <View style={{ width:wide?300:undefined,backgroundColor:'#E4F4F7' }}><Photo uri={room.photos[0]?.url} alt={room.photos[0]?.altText} height={wide?310:220}/></View>
        <View style={{ flex:1,padding:wide?18:16 }}>
          <View style={{ flexDirection:'row',justifyContent:'space-between',alignItems:'flex-start',gap:12 }}><View style={{ flex:1 }}><Label size={9} colour={color.brand}>{t(copy.roomDetails)}</Label><Heading size={21} style={{ marginTop:4 }}>{room.name}</Heading></View><View style={{ paddingHorizontal:10,paddingVertical:6,borderRadius:999,backgroundColor:'#E6F4FF' }}><Label size={9} colour="#075EAE">{room.totalRooms} {t({en:'rooms',th:'ห้อง',zh:'间'})}</Label></View></View>
          <View style={{ flexDirection:'row',flexWrap:'wrap',gap:12,marginTop:12 }}>
            <RoomFact icon={<Users size={16} color={color.brand}/>}>{room.maxAdults+room.maxChildren} {t(copy.guests)}</RoomFact>
            <RoomFact icon={<BedDouble size={16} color={color.brand}/>}>{room.bedCount} × {room.bedType}</RoomFact>
            {room.sizeSqm?<RoomFact icon={<Maximize2 size={16} color={color.brand}/>}>{room.sizeSqm} m²</RoomFact>:null}
            <RoomFact icon={<Bath size={16} color={color.brand}/>}>{room.bathrooms} {t({en:room.bathrooms===1?'bathroom':'bathrooms',th:'ห้องน้ำ',zh:'间浴室'})}</RoomFact>
            {room.viewName?<RoomFact icon={<Waves size={16} color={color.brand}/>}>{room.viewName}</RoomFact>:null}
          </View>
          <View style={{ flexDirection:'row',flexWrap:'wrap',gap:7,marginTop:12 }}>{room.amenities.map((key)=><View key={key} style={{ flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:9,paddingVertical:6,borderRadius:999,backgroundColor:'#F0F8FA' }}><Check size={13} color="#087F73"/><Body size={13} colour="#526D80">{t(AMENITIES[key]??{en:key,th:key,zh:key})}</Body></View>)}</View>
          {room.rates.length===0?(room.minRateTHB!==null?<StartingPriceCard amount={room.minRateTHB} onAsk={onAsk}/>:<View style={{ marginTop:13,padding:11,borderRadius:12,backgroundColor:'#F4F8FA' }}><Body size={13} colour={color.neutral700}>{t(copy.pricingPending)}</Body></View>):room.rates.map((rate)=><RateCard key={rate.id} rate={rate} onAsk={onAsk} onBook={onBook?():void=>onBook({ id:room.id,name:room.name },rate.id):undefined}/>)}</View>
      </View>)}
    </View>

    <View style={{ paddingHorizontal:wide?0:gutter,marginTop:24 }}><View style={[shadow.card,{ padding:18,borderRadius:radius.md,backgroundColor:color.surface,borderWidth:1,borderColor:'#DCEFF5' }]}><Heading size={19}>{t(copy.about)}</Heading><Body size={14} colour={color.neutral700} style={{ marginTop:9 }}>{t({en:data.descriptionEn,th:data.descriptionTh,zh:data.descriptionEn})}</Body></View>
      {data.policies?<View style={[shadow.card,{ padding:18,borderRadius:radius.md,backgroundColor:color.surface,borderWidth:1,borderColor:'#DCEFF5',marginTop:14 }]}><Heading size={19}>{t(copy.policies)}</Heading>{[['Cancellation',data.policies.cancellation],['Payment',data.policies.payment],['Children',data.policies.children],['Pets',data.policies.pets],['Smoking',data.policies.smoking]].map(([label,value])=><View key={label} style={{ marginTop:10 }}><Label size={9}>{label}</Label><Body size={13} colour={color.neutral700} style={{ marginTop:2 }}>{value}</Body></View>)}</View>:null}
    </View>
  </>;
}

export function AccommodationDetailScreen({ listingId,shopId,onBack,onAsk,onBook,shopSummary,initialStay }: { listingId?:string;shopId?:string;onBack:()=>void;onAsk?:()=>void;onBook?:(stay:{roomTypeId:string;ratePlanId:string;checkIn:string;checkOut:string;rooms:number;adults:number;children:number},names:{property:string;room:string})=>void;shopSummary?:ShopSummary;initialStay?:{checkIn:string;checkOut:string;adults:number} }) {
  const { width }=useWindowDimensions(); const wide=width>=900;
  const checkIn=initialStay?.checkIn??dayAt(1);
  const nights=initialStay?Math.max(1,Math.round((Date.parse(`${initialStay.checkOut}T00:00:00Z`)-Date.parse(`${initialStay.checkIn}T00:00:00Z`))/DAY)):1;
  const checkOut=React.useMemo(()=>new Date(Date.parse(`${checkIn}T00:00:00Z`)+nights*DAY).toISOString().slice(0,10),[checkIn,nights]);
  const detail=useAsync(()=>shopId
    ? api.shopAccommodation(shopId,{checkIn,checkOut})
    : api.accommodation(listingId??'',{checkIn,checkOut}),[listingId,shopId,checkIn,checkOut]);
  return <View style={{ flex:1,backgroundColor:color.bg }}><PushHeader context={t(copy.context)} onBack={onBack}/><ScrollView showsVerticalScrollIndicator={false}>
    <View style={{ width:'100%',maxWidth:1180,alignSelf:'center',paddingHorizontal:wide?24:0,paddingBottom:CLIPS_DOOR_CLEAR }}>
      {detail.loading?<LoadingState/>:detail.error?<ErrorState message={detail.error} onRetry={detail.reload}/>:detail.data?<Detail data={detail.data} onAsk={onAsk} wide={wide} shopSummary={shopSummary} onBook={onBook&&detail.data.bookingOpen?(room,ratePlanId):void=>onBook(
        { roomTypeId:room.id,ratePlanId,checkIn,checkOut,rooms:1,adults:initialStay?.adults??2,children:0 },
        { property:t({ en:detail.data!.nameEn,th:detail.data!.nameTh,zh:detail.data!.nameEn }),room:room.name },
      ):undefined}/>:null}
    </View></ScrollView></View>;
}
