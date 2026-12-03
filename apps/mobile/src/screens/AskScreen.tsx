/**
 * Asking an operator a question. docs/61, stage three.
 *
 * NOT the points market. A voucher is a transaction - points out, a code in -
 * and an inquiry is deliberately not one: it reserves nothing and no money
 * moves through ChivarGo. Putting listings inside the market would blur exactly
 * the line docs/61 exists to draw, so they have their own screen, reached from
 * the trip planner, which is where a traveller wonders about stays and boats.
 *
 * WHAT IT REFUSES, ON SCREEN.
 *
 *   The not-a-booking sentence opens the screen and sits again above the send
 *   button, because the moment somebody taps "send" is the moment they decide
 *   what they think they just did.
 *
 *   Nothing is invented. A listing with no stated price says so; an operator
 *   with too few answers shows no response time rather than a flattering one;
 *   and with no operators listed the screen says that, instead of padding
 *   itself with examples that would be claims made in real businesses' names.
 *   A made-up operator is the exception, and says what it is wherever its
 *   name appears (`ExampleMark`) - the demo build's own, and any the server
 *   marks. It is also shown no response time: a median over answers nobody
 *   wrote is not a reply time.
 *
 *   The form checks the SAME `inquiryProblems` the server runs, so every
 *   problem shows beside its field at once and the two can never disagree
 *   about what a valid question is.
 *
 * AND ONE THING IT ASKS FOR. Once an operator has written down what the two
 * of them agreed, the traveller is asked whether it happened - the single
 * answer a commission is computed from, because ChivarGo holds none of the
 * money and an operator who simply said nobody came would otherwise decide
 * their own bill. It is asked in the past tense, it says what the answer is
 * for, and it says that it cannot be taken back BEFORE the tap, where that is
 * still a choice rather than news.
 */

import React from 'react';
import { Image, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import {
  BedDouble, Building2, Car, Check, ChevronDown, ChevronRight, Compass, MapPin,
  Search, Sparkles, Star, Waves, Wifi, X,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { tint, type TintKey } from '@chivago/tokens';
import {
  INQUIRY_IS_NOT_A_BOOKING, LICENCE_STATED, LISTING_KIND_LABEL, MAX_MESSAGE, MAX_PARTY,
  PROBLEM_LABEL, STATE_LABEL,
  answerNote, inquiryProblems, islandDateKey, strings,
  type InquiryProblem, type ListingCard, type TravellerInquiry,
} from '@chivago/core';
import { api } from '../api/client.ts';
import { shopImageUri, type Shop } from '../api/shops.ts';
import { useAsync } from '../state/store.tsx';
import { color, gutter, layout, onFill, radius, shadow } from '../theme/index.ts';
import { Body, Heading, Label } from '../components/Type.tsx';
import { Button } from '../components/Button.tsx';
import { PushHeader } from '../components/Shell.tsx';
import { ErrorState, SkeletonList } from '../components/States.tsx';
import { t } from '../i18n/locale.ts';
import { formatDate, formatInteger } from '../i18n/format.ts';
import { useRequireAccount } from '../components/GuestActionGate.tsx';
import { AccommodationDetailScreen, StaySearchBar } from './AccommodationDetailScreen.tsx';
import { ShopProfileScreen } from './ShopProfileScreen.tsx';

const DAY_MS = 86_400_000;

/** The next fortnight, as island dates. Past two weeks, a phone call. */
export function dayChoices(now: Date = new Date(), count = 14): string[] {
  return Array.from({ length: count }, (_, i) => islandDateKey(new Date(now.getTime() + i * DAY_MS)));
}

/**
 * "Sat 4 Oct" / "ส. 4 ต.ค." - read on a chip, so short. Spelt out in full for
 * a screen reader, which would otherwise read the abbreviations letter by
 * letter.
 */
function dayLabel(key: string, spelt = false): string {
  const d = new Date(`${key}T12:00:00+07:00`);
  return formatDate(d, {
    weekday: spelt ? 'long' : 'short', day: 'numeric', month: spelt ? 'long' : 'short',
    timeZone: 'Asia/Bangkok',
  });
}

const baht = (n: number): string => formatInteger(n);

/** A sentence the traveller reads as a boundary, shown whole and plain. */
function NotABooking() {
  return (
    <View
      style={[shadow.card, {
        marginTop: 12,
        padding: 14,
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: '#DCEFF5',
        borderLeftWidth: 4,
        borderLeftColor: color.brand,
      }]}
    >
      <Body size={13} colour={color.text}>{t(INQUIRY_IS_NOT_A_BOOKING)}</Body>
    </View>
  );
}

export function AskScreen({
  onBack, onToast,
}: {
  onBack: () => void;
  onToast: (msg: string) => void;
}) {
  const requireAccount = useRequireAccount();
  const listings = useAsync(() => api.listings(), []);
  const mine = useAsync(() => api.myInquiries(), []);
  const accommodationShops = useAsync(() => api.shops({ category: 'ที่พัก' }), []);
  const [asking, setAsking] = React.useState<ListingCard | null>(null);
  const [selectedStay, setSelectedStay] = React.useState<ListingCard | null>(null);
  const [selectedShop, setSelectedShop] = React.useState<{shop:Shop;stay:{checkIn:string;checkOut:string;adults:number}} | null>(null);
  const [showOperatorListings, setShowOperatorListings] = React.useState(false);

  const withdraw = async (i: TravellerInquiry) => {
    if (requireAccount({ en: 'Please sign in or create an account to manage your inquiries.', th: 'กรุณาสมัครสมาชิกหรือเข้าสู่ระบบเพื่อจัดการคำถามของคุณ', zh: '请登录或注册账号，以管理你的咨询。' })) return;
    const res = await api.withdrawInquiry(i.id);
    if (res.ok) mine.reload();
    else onToast(res.error);
  };

  /*
    The traveller's answer about a stay. Both go through the same path as
    withdrawing: an account is required first, the list is read again on
    success, and a refusal is said rather than swallowed.

    A GUEST IS STOPPED BEFORE THE CALL, not after. This is the one answer a
    fee is computed from, and it must be attributable to the person who
    stayed.
  */
  const answerBooking = async (i: TravellerInquiry, happened: boolean) => {
    if (requireAccount({ en: 'Please sign in or create an account to answer about this stay.', th: 'กรุณาสมัครสมาชิกหรือเข้าสู่ระบบเพื่อตอบเรื่องการเข้าพักนี้', zh: '请登录或注册账号，以回答本次入住。' })) return;
    const res = happened ? await api.confirmStay(i.id) : await api.cancelBooking(i.id);
    /*
      THE LIST IS READ AGAIN EITHER WAY. Both calls are idempotent, so the
      only refusal a traveller can actually reach is a race - the operator
      cancelled while this card was on screen, or the stay was already
      confirmed on another device. The toast for `INVALID_INQUIRY` is the
      registry's generic sentence and cannot say which, by design
      (`api-errors.ts`); reloading makes the card itself say it, which is
      better than a sentence telling somebody to check their enquiry when
      their enquiry is not the problem.
    */
    mine.reload();
    if (!res.ok) onToast(res.error);
  };

  if (selectedStay) return (
    <>
      <AccommodationDetailScreen
        listingId={selectedStay.id}
        onBack={() => setSelectedStay(null)}
        onAsk={() => setAsking(selectedStay)}
      />
      <AskSheet
        listing={asking}
        onClose={() => setAsking(null)}
        onSent={() => {
          setAsking(null);
          mine.reload();
          onToast(t(strings.ask.sent));
        }}
      />
    </>
  );

  if (selectedShop) return (
    <ShopProfileScreen
      shopId={selectedShop.shop.id}
      onBack={() => setSelectedShop(null)}
      onEdit={() => undefined}
      initialStay={selectedShop.stay}
    />
  );

  if (!showOperatorListings && accommodationShops.data && accommodationShops.data.length > 0) return (
    <AccommodationDirectory
      shops={accommodationShops.data}
      onBack={onBack}
      onSelect={(shop,stay)=>setSelectedShop({shop,stay})}
      onOpenTours={() => setShowOperatorListings(true)}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      <PushHeader context={t(strings.ask.context)} onBack={onBack} />

      <ScrollView showsVerticalScrollIndicator={false}>
        {showOperatorListings && accommodationShops.data?.length ? (
          <View style={{ paddingHorizontal:gutter,paddingTop:12 }}>
            <Button
              label={t({ en:'Back to accommodation search',th:'กลับไปค้นหาที่พัก',zh:'返回住宿搜索' })}
              variant="secondary"
              height={42}
              onPress={() => setShowOperatorListings(false)}
            />
          </View>
        ) : null}
        <View style={{ paddingHorizontal: gutter, paddingBottom: 18 }}>
          <NotABooking />
        </View>

        {mine.data && mine.data.length > 0 ? (
          <View style={{ paddingHorizontal: gutter, paddingBottom: 8 }}>
            <Heading size={17}>{t(strings.ask.yourQuestions)}</Heading>
            {mine.data.map((i) => (
              <QuestionRow
                key={i.id}
                inquiry={i}
                onWithdraw={() => withdraw(i)}
                onAnswerBooking={(happened) => answerBooking(i, happened)}
              />
            ))}
          </View>
        ) : null}

        <View style={{ paddingHorizontal: gutter, paddingTop: 10, paddingBottom: 6 }}>
          <Heading size={17}>{t(strings.ask.operators)}</Heading>
        </View>

        {listings.loading ? <SkeletonList rows={4} /> : null}
        {listings.error ? <ErrorState message={listings.error} onRetry={listings.reload} /> : null}
        {listings.data && listings.data.length === 0 ? (
          <View style={{ paddingHorizontal: gutter, paddingVertical: 12 }}>
            <Body size={14} colour={color.neutral700}>{t(strings.ask.none)}</Body>
          </View>
        ) : null}
        {listings.data?.map((l) => <ListingRow key={l.id} listing={l} onAsk={() => {
          if (l.kind === 'stay') setSelectedStay(l);
          else setAsking(l);
        }} />)}

        <View style={{ height: 32 }} />
      </ScrollView>

      <AskSheet
        listing={asking}
        onClose={() => setAsking(null)}
        onSent={() => {
          setAsking(null);
          mine.reload();
          onToast(t(strings.ask.sent));
        }}
      />
    </View>
  );
}

const directoryCopy = {
  title: { en:'Accommodation on Koh Sichang',th:'ที่พักบนเกาะสีชัง',zh:'阁西昌岛住宿' },
  subtitle: { en:'Compare real local accommodation profiles, then open the property for rooms and details.',th:'ค้นหาที่พักจากข้อมูลผู้ประกอบการจริง แล้วเปิดดูประเภทห้องและรายละเอียด',zh:'浏览真实经营者资料，并查看房型与详情。' },
  search: { en:'Search accommodation',th:'ค้นหาที่พัก',zh:'搜索住宿' },
  stays: { en:'Accommodation',th:'ที่พัก',zh:'住宿' },
  tours: { en:'Tours and activities',th:'ทัวร์และกิจกรรม',zh:'旅游与活动' },
  found: (n:number) => ({ en:`${n} accommodations found`,th:`พบที่พัก ${n} แห่ง`,zh:`找到 ${n} 家住宿` }),
  sort: { en:'Sort',th:'เรียงลำดับ',zh:'排序' },
  recommended: { en:'Recommended',th:'แนะนำ',zh:'推荐' },
  rating: { en:'Guest rating',th:'คะแนนรีวิว',zh:'住客评分' },
  name: { en:'Name',th:'ชื่อที่พัก',zh:'名称' },
  filters: { en:'Filters',th:'ตัวกรอง',zh:'筛选' },
  ratingFilter: { en:'Guest rating',th:'คะแนนรีวิว',zh:'住客评分' },
  facilities: { en:'Facilities',th:'สิ่งอำนวยความสะดวก',zh:'设施' },
  anyRating: { en:'All ratings',th:'ทุกคะแนน',zh:'全部评分' },
  fourPlus: { en:'4.0 and above',th:'4.0 ขึ้นไป',zh:'4.0以上' },
  noReview: { en:'No reviews yet',th:'ยังไม่มีรีวิว',zh:'暂无评价' },
  rooms: { en:'View rooms and rates',th:'ดูประเภทห้องและราคา',zh:'查看房型与价格' },
  askPrice: { en:'View details and ask for rates',th:'ดูรายละเอียดและสอบถามราคา',zh:'查看详情并询价' },
  empty: { en:'No accommodation matches these filters.',th:'ไม่พบที่พักที่ตรงกับตัวกรอง',zh:'没有符合筛选条件的住宿。' },
  clear: { en:'Clear filters',th:'ล้างตัวกรอง',zh:'清除筛选' },
  available: { en:'Available for selected dates',th:'มีห้องว่างในวันที่เลือก',zh:'所选日期有房' },
  soldOut: { en:'Sold out for selected dates',th:'ห้องเต็มในวันที่เลือก',zh:'所选日期已满房' },
  unconfirmed: { en:'Availability not confirmed online',th:'ยังไม่ยืนยันห้องว่างออนไลน์',zh:'尚未在线确认房态' },
  boundary: { en:'Profiles and prices are supplied by operators. ChivaGo does not reserve a room or collect payment here.',th:'ข้อมูลและราคามาจากผู้ประกอบการ หน้านี้ยังไม่จองห้องและไม่มีการชำระเงินผ่าน ChivaGo',zh:'资料与价格由经营者提供；此页面不预订房间，也不通过 ChivaGo 收款。' },
} as const;

const FACILITY_FILTERS = [
  { key:'wifi',label:{en:'Wi-Fi',th:'Wi-Fi',zh:'Wi-Fi'},Icon:Wifi },
  { key:'pool',label:{en:'Pool',th:'สระว่ายน้ำ',zh:'泳池'},Icon:Waves },
  { key:'parking',label:{en:'Parking',th:'ที่จอดรถ',zh:'停车场'},Icon:Car },
] as const;

const amenityMatches = (shop:Shop,key:string) => shop.amenities.some((value) => {
  const normalized=value.toLowerCase().replace(/[\s_-]/g,'');
  if(key==='wifi') return normalized.includes('wifi') || normalized.includes('ไวไฟ');
  if(key==='pool') return normalized.includes('pool') || normalized.includes('สระ');
  return normalized.includes('parking') || normalized.includes('จอดรถ');
});

type StayAvailability = 'available'|'sold_out'|'unconfirmed';

function AccommodationDirectory({ shops,onBack,onSelect,onOpenTours }: {
  shops:Shop[];onBack:()=>void;onSelect:(shop:Shop,stay:{checkIn:string;checkOut:string;adults:number})=>void;onOpenTours:()=>void;
}) {
  const {width}=useWindowDimensions();
  const wide=width>=900;
  const [query,setQuery]=React.useState('');
  const [minRating,setMinRating]=React.useState<0|4>(0);
  const [facility,setFacility]=React.useState<string|null>(null);
  const [sort,setSort]=React.useState<'recommended'|'rating'|'name'>('recommended');
  const [checkIn,setCheckIn]=React.useState(dayChoices(new Date(),2)[1]??islandDateKey(new Date()));
  const [nights,setNights]=React.useState(1);
  const [adults,setAdults]=React.useState(1);
  const [pickerOpen,setPickerOpen]=React.useState(false);
  const [searching,setSearching]=React.useState(false);
  const [availability,setAvailability]=React.useState<Record<string,StayAvailability>|null>(null);
  const checkOut=React.useMemo(()=>islandDateKey(new Date(Date.parse(`${checkIn}T00:00:00Z`)+nights*DAY_MS)),[checkIn,nights]);
  const choices=React.useMemo(()=>dayChoices(new Date(),14),[]);
  const sorted=React.useMemo(()=>{
    const needle=query.trim().toLowerCase();
    const result=shops.filter((shop)=>{
      const matchesText=!needle || `${shop.name} ${shop.address} ${shop.description}`.toLowerCase().includes(needle);
      return matchesText && (minRating===0 || (shop.rating??0)>=minRating) && (!facility || amenityMatches(shop,facility));
    });
    return result.sort((a,b)=>{
      if(availability){
        const rank=(status:StayAvailability|undefined)=>status==='available'?0:status==='unconfirmed'?1:2;
        const byAvailability=rank(availability[a.id])-rank(availability[b.id]);
        if(byAvailability!==0) return byAvailability;
      }
      return sort==='rating'
        ? (b.rating??-1)-(a.rating??-1) || b.reviewCount-a.reviewCount
        : sort==='name' ? a.name.localeCompare(b.name,'th')
          : Number(b.accommodationCatalog??false)-Number(a.accommodationCatalog??false) || (b.rating??-1)-(a.rating??-1);
    });
  },[availability,facility,minRating,query,shops,sort]);
  const cycleSort=()=>setSort((value)=>value==='recommended'?'rating':value==='rating'?'name':'recommended');
  const sortLabel=sort==='rating'?directoryCopy.rating:sort==='name'?directoryCopy.name:directoryCopy.recommended;
  const clear=()=>{setQuery('');setMinRating(0);setFacility(null);};
  const searchAvailability=async()=>{
    if(searching) return;
    setSearching(true); setPickerOpen(false);
    const checks=await Promise.all(shops.map(async(shop):Promise<[string,StayAvailability]>=>{
      if(!shop.accommodationCatalog) return [shop.id,'unconfirmed'];
      const result=await api.shopAccommodation(shop.id,{checkIn,checkOut});
      if(!result.ok) return [shop.id,'unconfirmed'];
      const rates=result.data.rooms.flatMap((room)=>room.rates);
      return [shop.id,rates.some((rate)=>rate.available===true)?'available':rates.some((rate)=>rate.available===false)?'sold_out':'unconfirmed'];
    }));
    setAvailability(Object.fromEntries(checks)); setSearching(false);
  };

  const filters=<View style={[shadow.card,{ backgroundColor:color.surface,borderWidth:1,borderColor:'#D7E9F0',borderRadius:20,padding:16 }]}>
    <View style={{ flexDirection:'row',alignItems:'center',gap:8 }}><Search size={18} color={color.brand}/><Heading size={17}>{t(directoryCopy.filters)}</Heading></View>
    <View style={{ marginTop:14,borderWidth:1,borderColor:'#CFE2EA',borderRadius:14,backgroundColor:'#F7FBFD',flexDirection:'row',alignItems:'center',paddingHorizontal:12 }}><Search size={17} color={color.neutral700}/><TextInput value={query} onChangeText={setQuery} placeholder={t(directoryCopy.search)} placeholderTextColor={color.neutral600} style={{ flex:1,minHeight:44,paddingHorizontal:9,color:color.text,fontSize:14 }} /></View>
    <Label size={10} style={{ marginTop:18 }}>{t(directoryCopy.ratingFilter)}</Label>
    <View style={{ gap:8,marginTop:9 }}>{([0,4] as const).map((value)=><Pressable key={value} onPress={()=>setMinRating(value)} style={{ minHeight:42,borderRadius:12,borderWidth:1,borderColor:minRating===value?color.brand:'#D7E7ED',backgroundColor:minRating===value?'#E8F6FB':'#fff',paddingHorizontal:11,flexDirection:'row',alignItems:'center',gap:8 }}><View style={{ width:18,height:18,borderRadius:6,borderWidth:1.5,borderColor:minRating===value?color.brand:'#9CB2BC',backgroundColor:minRating===value?color.brand:'#fff',alignItems:'center',justifyContent:'center' }}>{minRating===value?<Check size={13} color="#fff"/>:null}</View><Body size={13}>{t(value===0?directoryCopy.anyRating:directoryCopy.fourPlus)}</Body></Pressable>)}</View>
    <Label size={10} style={{ marginTop:18 }}>{t(directoryCopy.facilities)}</Label>
    <View style={{ gap:8,marginTop:9 }}>{FACILITY_FILTERS.map(({key,label,Icon})=><Pressable key={key} onPress={()=>setFacility((value)=>value===key?null:key)} style={{ minHeight:42,borderRadius:12,borderWidth:1,borderColor:facility===key?color.brand:'#D7E7ED',backgroundColor:facility===key?'#E8F6FB':'#fff',paddingHorizontal:11,flexDirection:'row',alignItems:'center',gap:8 }}><Icon size={17} color={facility===key?color.brand:color.neutral700}/><Body size={13}>{t(label)}</Body></Pressable>)}</View>
    {(query||minRating||facility)?<Pressable onPress={clear} style={{ marginTop:16,alignSelf:'flex-start' }}><Label size={10} colour={color.brand}>{t(directoryCopy.clear)}</Label></Pressable>:null}
  </View>;

  return <View style={{ flex:1,backgroundColor:color.bg }}><PushHeader context={t(strings.ask.context)} onBack={onBack}/><ScrollView showsVerticalScrollIndicator={false}><View style={{ width:'100%',maxWidth:1180,alignSelf:'center',paddingHorizontal:gutter,paddingBottom:40 }}>
    <View style={{ paddingVertical:18,flexDirection:wide?'row':'column',justifyContent:'space-between',alignItems:wide?'flex-end':'flex-start',gap:14 }}><View style={{ flex:1 }}><Label size={10} colour={color.brand}>CHIVARGO STAYS</Label><Heading size={wide?30:25} style={{ marginTop:5 }}>{t(directoryCopy.title)}</Heading><Body size={14} colour={color.neutral700} style={{ marginTop:5,maxWidth:680 }}>{t(directoryCopy.subtitle)}</Body></View><Pressable onPress={onOpenTours} style={{ minHeight:44,paddingHorizontal:16,borderRadius:14,borderWidth:1,borderColor:color.brand,backgroundColor:'#fff',flexDirection:'row',alignItems:'center',gap:7 }}><Compass size={18} color={color.brand}/><Label size={10} colour={color.brand}>{t(directoryCopy.tours)}</Label><ChevronRight size={16} color={color.brand}/></Pressable></View>
    <StaySearchBar propertyName={query} onPropertyNameChange={(value)=>{setQuery(value);setAvailability(null);}} checkIn={checkIn} checkOut={checkOut} adults={adults} wide={wide} pickerOpen={pickerOpen} onCheckInChange={(value)=>{if(!value)return;setCheckIn(value);if(value>=checkOut)setNights(1);setAvailability(null);}} onCheckOutChange={(value)=>{const days=Math.round((Date.parse(`${value}T00:00:00Z`)-Date.parse(`${checkIn}T00:00:00Z`))/DAY_MS);if(days>0){setNights(days);setAvailability(null);}}} onToggleDates={()=>setPickerOpen((value)=>!value)} onCycleNights={()=>{setNights((value)=>value>=7?1:value+1);setAvailability(null);}} onCycleAdults={()=>setAdults((value)=>value>=4?1:value+1)} onSearch={()=>void searchAvailability()} searching={searching}/>
    {pickerOpen?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap:8,paddingTop:10,paddingBottom:2 }}>{choices.map((day)=><Pressable key={day} onPress={()=>{setCheckIn(day);setAvailability(null);setPickerOpen(false);}} accessibilityRole="button" accessibilityState={{selected:day===checkIn}} style={{ paddingHorizontal:13,paddingVertical:9,borderRadius:999,backgroundColor:day===checkIn?color.brand:color.surface,borderWidth:1,borderColor:day===checkIn?color.brand:'#CFE7EE' }}><Body size={13} colour={day===checkIn?'#fff':color.text}>{dayLabel(day)} · {nights} {t({en:nights===1?'night':'nights',th:'คืน',zh:'晚'})}</Body></Pressable>)}</ScrollView>:null}
    <View style={{ marginTop:10,padding:13,borderRadius:16,backgroundColor:'#FFF4E8',borderWidth:1,borderColor:'#F2D2AD',flexDirection:'row',gap:9,alignItems:'flex-start' }}><Building2 size={19} color="#A75619"/><Body size={13} colour="#6C401F" style={{ flex:1 }}>{t(directoryCopy.boundary)}</Body></View>
    {!wide?<View style={{ marginTop:14 }}>{filters}</View>:null}
    <View style={{ flexDirection:'row',gap:18,alignItems:'flex-start',marginTop:18 }}>
      {wide?<View style={{ width:258 }}>{filters}</View>:null}
      <View style={{ flex:1,minWidth:0 }}>
        <View style={{ flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,marginBottom:10 }}><Heading size={18}>{t(directoryCopy.found(sorted.length))}</Heading><Pressable onPress={cycleSort} style={{ minHeight:42,paddingHorizontal:13,borderRadius:12,borderWidth:1,borderColor:'#BFD5DE',backgroundColor:'#fff',flexDirection:'row',alignItems:'center',gap:8 }}><Label size={9}>{t(directoryCopy.sort)}: {t(sortLabel)}</Label><ChevronDown size={16} color={color.brand}/></Pressable></View>
        {sorted.length===0?<View style={{ padding:24,borderRadius:18,backgroundColor:'#fff',borderWidth:1,borderColor:'#D7E9F0' }}><Body size={14} colour={color.neutral700}>{t(directoryCopy.empty)}</Body><Button label={t(directoryCopy.clear)} variant="secondary" height={42} onPress={clear} style={{ marginTop:14 }}/></View>:sorted.map((shop)=><AccommodationResultCard key={shop.id} shop={shop} wide={wide} availability={availability?.[shop.id]} onPress={()=>onSelect(shop,{checkIn,checkOut,adults})}/>)}
      </View>
    </View>
  </View></ScrollView></View>;
}

function AccommodationResultCard({shop,wide,onPress,availability}:{shop:Shop;wide:boolean;onPress:()=>void;availability?:StayAvailability}) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t(directoryCopy.stays)}: ${shop.name}`} style={[shadow.card,{ marginBottom:12,backgroundColor:'#fff',borderRadius:20,borderWidth:1,borderColor:'#CFE2EA',overflow:'hidden',flexDirection:wide?'row':'column' }]}>
    <View style={{ width:wide?260:'100%',height:wide?190:178,backgroundColor:'#DDEFF4',alignItems:'center',justifyContent:'center' }}>{shop.coverUrl?<Image source={{uri:shopImageUri(shop.coverUrl)}} resizeMode="cover" style={{ width:'100%',height:'100%' }}/>:<><Building2 size={40} color={color.brand}/><Body size={13} colour={color.neutral700} style={{ marginTop:8 }}>{t({en:'No cover photo yet',th:'ยังไม่มีภาพปก',zh:'暂无封面图片'})}</Body></>}</View>
    <View style={{ flex:1,padding:wide?17:15 }}>
      <View style={{ flexDirection:'row',justifyContent:'space-between',gap:10,alignItems:'flex-start' }}><View style={{ flex:1 }}><Heading size={wide?20:18}>{shop.name}</Heading><View style={{ flexDirection:'row',alignItems:'flex-start',gap:5,marginTop:6 }}><MapPin size={16} color={color.brand}/><Body size={13} colour={color.neutral700} numberOfLines={2} style={{ flex:1 }}>{shop.address}</Body></View></View><View style={{ minWidth:70,alignItems:'flex-end' }}>{shop.rating!==null?<><View style={{ flexDirection:'row',alignItems:'center',gap:4,backgroundColor:'#1767C8',paddingHorizontal:8,paddingVertical:5,borderRadius:10 }}><Star size={13} color="#fff" fill="#fff"/><Label size={10} colour="#fff">{shop.rating.toFixed(1)}</Label></View><Body size={13} colour={color.neutral700} style={{ marginTop:4 }}>{shop.reviewCount} {t({en:'reviews',th:'รีวิว',zh:'条评价'})}</Body></>:<Body size={13} colour={color.neutral700}>{t(directoryCopy.noReview)}</Body>}</View></View>
      {shop.description?<Body size={13} colour={color.neutral700} numberOfLines={2} style={{ marginTop:10 }}>{shop.description}</Body>:null}
      {shop.amenities.length?<View style={{ flexDirection:'row',flexWrap:'wrap',gap:6,marginTop:11 }}>{shop.amenities.slice(0,4).map((item)=><View key={item} style={{ paddingHorizontal:9,paddingVertical:5,borderRadius:9,backgroundColor:'#EDF7FA' }}><Body size={13} colour="#19576C">{item}</Body></View>)}</View>:null}
      {availability?<View style={{ alignSelf:'flex-start',marginTop:11,paddingHorizontal:10,paddingVertical:6,borderRadius:999,backgroundColor:availability==='available'?'#E5F8EC':availability==='sold_out'?'#FFE7E8':'#EEF4F7' }}><Label size={9} colour={availability==='available'?'#176E42':availability==='sold_out'?'#A22635':'#526A78'}>{t(availability==='available'?directoryCopy.available:availability==='sold_out'?directoryCopy.soldOut:directoryCopy.unconfirmed)}</Label></View>:null}
      <View style={{ marginTop:13,paddingTop:11,borderTopWidth:1,borderTopColor:'#E2EDF1',flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10 }}><View style={{ flexDirection:'row',alignItems:'center',gap:6,flex:1 }}>{shop.accommodationCatalog?<Check size={16} color="#087F58"/>:<BedDouble size={16} color={color.brand}/>}<Label size={10} colour={shop.accommodationCatalog?'#087F58':color.brand}>{t(shop.accommodationCatalog?directoryCopy.rooms:directoryCopy.askPrice)}</Label></View><ChevronRight size={19} color={color.brand}/></View>
    </View>
  </Pressable>;
}

/**
 * "Example · not a real business".
 *
 * A made-up operator carries `example` - the demo build's own, and any the
 * server marks (`hosts.example`, the two on the pilot). Wherever its name
 * appears - the row, the form, a question about it - this sits directly under
 * it. Coral, because the palette keeps it for the things a reader must not
 * take at face value.
 */
function ExampleMark() {
  return (
    <Label size={10} tracking={0.12} colour={color.accent2} style={{ marginTop: 3 }}>
      {t(strings.ask.example)}
    </Label>
  );
}

/** What kind of operator a listing is, said with an icon on a flat tint. */
const KIND_LOOK: Record<ListingCard['kind'], { Icon: LucideIcon; tone: TintKey }> = {
  stay: { Icon: BedDouble, tone: 'peach' },
  tour: { Icon: Compass, tone: 'sky' },
  experience: { Icon: Sparkles, tone: 'lilac' },
  transfer: { Icon: Car, tone: 'teal' },
};

export function ListingRow({ listing, onAsk }: { listing: ListingCard; onAsk: () => void }) {
  const look = KIND_LOOK[listing.kind] ?? KIND_LOOK.tour;
  return (
    <Pressable
      onPress={onAsk}
      accessibilityRole="button"
      accessibilityLabel={
        `${t(strings.ask.operators)}: ${t(listing.title)}, ${listing.operatorName}`
        + (listing.example ? `. ${t(strings.ask.example)}` : '')
      }
      style={[shadow.card, {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 14,
        marginHorizontal: gutter,
        marginTop: 10,
        padding: 14,
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: '#DCEFF5',
      }]}
    >
      <View
        style={{
          width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
          backgroundColor: tint[look.tone].fill,
        }}
      >
        <look.Icon size={22} color={tint[look.tone].ink} strokeWidth={1.8} />
      </View>
      <View style={{ flex: 1 }}>
      <Label size={10} tracking={0.12}>{t(LISTING_KIND_LABEL[listing.kind])}</Label>
      <Heading size={15} style={{ marginTop: 3 }}>{t(listing.title)}</Heading>
      <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 2 }}>
        {`${listing.operatorName} · ${listing.whereLabel}`}
      </Label>
      {listing.example ? <ExampleMark /> : null}
      <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>
        {listing.fromTHB === null
          ? t(strings.ask.noPrice)
          : t(strings.ask.fromPrice(baht(listing.fromTHB)))}
      </Body>
      {listing.responseHours === null ? null : (
        <Body size={13} colour={color.neutral700}>
          {t(strings.ask.usuallyAnswers(String(listing.responseHours)))}
        </Body>
      )}
      {listing.licenceNo === null ? null : (
        <Label size={10} tracking={0} style={{ textTransform: 'none', marginTop: 4 }}>
          {`${listing.licenceNo} · ${t(LICENCE_STATED)}`}
        </Label>
      )}
      {listing.kind === 'stay' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 10 }}>
          <Label size={10} tracking={0.05} colour={color.brand}>
            {t({ en: 'View rooms and property details', th: 'ดูห้องและรายละเอียดที่พัก', zh: '查看房型和住宿详情' })}
          </Label>
          <ChevronRight size={16} color={color.brand} />
        </View>
      ) : null}
      </View>
    </Pressable>
  );
}

export function QuestionRow({
  inquiry, onWithdraw, onAnswerBooking,
}: {
  inquiry: TravellerInquiry;
  onWithdraw: () => void;
  /** The traveller's answer about the stay: it happened, or it did not. */
  onAnswerBooking?: (happened: boolean) => void | Promise<void>;
}) {
  const { listing } = inquiry;
  // Locked while either answer is in flight, so a slow connection cannot
  // produce two taps - and so "it happened" and "it did not" can never be
  // pressed one after the other on the same stay.
  const [answering, setAnswering] = React.useState<'yes' | 'no' | null>(null);
  const answer = async (happened: boolean) => {
    if (answering) return;
    setAnswering(happened ? 'yes' : 'no');
    try {
      await onAnswerBooking?.(happened);
    } finally {
      setAnswering(null);
    }
  };
  return (
    <View
      style={[shadow.card, {
        padding: 14,
        marginTop: 10,
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: '#DCEFF5',
        borderLeftWidth: 4,
        borderLeftColor: color.brand,
      }]}
    >
      <Heading size={14}>{t(listing.title)}</Heading>
      <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 2 }}>
        {`${listing.operatorName} · ${dayLabel(inquiry.forDate)} · ${t(strings.ask.people(inquiry.partySize))}`}
      </Label>
      {listing.example ? <ExampleMark /> : null}
      <Label size={10} tracking={0.1} style={{ marginTop: 6 }}>{t(STATE_LABEL[inquiry.now])}</Label>

      {/*
        The reply itself stays on the card after a stay is recorded too: a
        traveller deciding whether 2,200 baht is right is remembering a
        conversation, and the words they were answered with are part of it.

        `answerNote` IS NOT. It says nothing is booked until the two of them
        agree directly and that ChivarGo takes no payment for it - true of an
        answer, stale once a stay has been written down, and a flat
        contradiction of the sentence below that says what the traveller's
        confirmation is charged on.
      */}
      {inquiry.answer
        && (inquiry.now === 'answered' || inquiry.now === 'booked' || inquiry.now === 'cancelled') ? (
          <Body size={14} style={{ marginTop: 6 }}>{inquiry.answer}</Body>
        ) : null}
      {inquiry.now === 'answered' ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>
          {t(answerNote(listing.operatorName, inquiry.quoteTHB))}
        </Body>
      ) : null}

      {/*
        WHAT CAME OF IT. The operator has written down a figure and the
        traveller is asked the one question a fee is computed from.

        The answer the operator gave stays on the card throughout, because a
        traveller deciding whether 2,200 baht is right is remembering a
        conversation, and the quote they were offered is part of it.
      */}
      {inquiry.booking && !inquiry.booking.cancelledAt ? (
        <View style={{ marginTop: 8 }}>
          <Body size={14}>
            {t(strings.ask.recordedStay(listing.operatorName, baht(inquiry.booking.agreedTHB)))}
          </Body>
          {inquiry.booking.guestConfirmedAt ? (
            <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>
              {t(strings.ask.youConfirmed)}
            </Body>
          ) : (
            <View>
              <Heading size={14} style={{ marginTop: 10 }}>{t(strings.ask.didItHappen)}</Heading>
              {/*
                Said BEFORE the tap. What the answer is for, and that it
                cannot be changed - afterwards it would be news rather than a
                choice.
              */}
              <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
                {t(strings.ask.whyWeAsk)}
              </Body>
              <Button
                label={strings.ask.itHappened.en}
                thai={strings.ask.itHappened.th}
                chinese={strings.ask.itHappened.zh}
                onPress={() => { void answer(true); }}
                busy={answering === 'yes'}
                disabled={answering === 'no'}
                height={44}
                style={{ marginTop: 10 }}
              />
              <Pressable
                onPress={() => { void answer(false); }}
                disabled={answering !== null}
                accessibilityRole="button"
                // Heard in a list of questions, "No, it did not" alone does
                // not say which stay it answers about.
                accessibilityLabel={`${t(strings.ask.itDidNot)}: ${t(listing.title)}`}
                accessibilityState={{ disabled: answering !== null }}
                hitSlop={8}
                style={{ marginTop: 10, alignSelf: 'flex-start' }}
              >
                <Label size={11} tracking={0.08} colour={color.neutral700}>{t(strings.ask.itDidNot)}</Label>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}

      {/* Cancelled, by whichever side. Said as what happened, not as a state. */}
      {inquiry.booking?.cancelledAt ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 8 }}>
          {t(inquiry.booking.cancelledBy === 'traveller' ? strings.ask.youSaidNo : strings.ask.theyCancelled)}
        </Body>
      ) : null}

      {inquiry.now === 'declined' && inquiry.answer ? (
        <Body size={13} colour={color.neutral700} style={{ marginTop: 6 }}>
          {`${t(strings.ask.theirReason)}: ${inquiry.answer}`}
        </Body>
      ) : null}

      {inquiry.now === 'sent' ? (
        <Pressable
          onPress={onWithdraw}
          accessibilityRole="button"
          // Heard in a list of questions, "Withdraw" alone does not say which.
          accessibilityLabel={`${t(strings.ask.withdraw)}: ${t(listing.title)}`}
          hitSlop={8}
          style={{ marginTop: 8, alignSelf: 'flex-start' }}
        >
          <Label size={11} tracking={0.08} colour={color.neutral700}>{t(strings.ask.withdraw)}</Label>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The question itself.
 *
 * Problems are shown only after a first attempt, then kept live - so a
 * traveller is not greeted by red text before typing, and once they have
 * tried, each field clears its own complaint as they fix it.
 */
function AskSheet({
  listing, onClose, onSent,
}: {
  listing: ListingCard | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const requireAccount = useRequireAccount();
  const days = React.useMemo(() => dayChoices(), [listing?.id]);
  const [forDate, setForDate] = React.useState<string>(days[1] ?? days[0]!);
  const [partySize, setPartySize] = React.useState(2);
  const [message, setMessage] = React.useState('');
  const [tried, setTried] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);

  React.useEffect(() => {
    // A fresh sheet for each listing: last listing's question is not this one's.
    setForDate(days[1] ?? days[0]!);
    setPartySize(2);
    setMessage('');
    setTried(false);
    setFailed(null);
  }, [listing?.id, days]);

  if (!listing) return null;

  const problems: InquiryProblem[] = inquiryProblems({ forDate, partySize, message });
  const shown = tried ? problems : [];
  const problem = (p: InquiryProblem) =>
    shown.includes(p) ? (
      <Body size={13} colour={color.accent2} style={{ marginTop: 4 }}>{t(PROBLEM_LABEL[p])}</Body>
    ) : null;

  const send = async () => {
    if (requireAccount({ en: 'Please sign in or create an account to contact this operator.', th: 'กรุณาสมัครสมาชิกหรือเข้าสู่ระบบเพื่อติดต่อผู้ประกอบการ', zh: '请登录或注册账号，以联系这家商家。' })) return;
    setTried(true);
    if (problems.length > 0) return;
    setBusy(true);
    setFailed(null);
    const res = await api.inquire(listing.id, { forDate, partySize, message });
    setBusy(false);
    // A refusal is said HERE, under the button, and not in a toast. The toast
    // draws beneath this Modal, so a send that failed - offline on a pier -
    // read as a button that did nothing, and a traveller could close the
    // sheet believing the question had gone.
    if (res.ok) onSent();
    else setFailed(res.error);
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(32,30,29,0.45)', justifyContent: 'flex-end' }}>
        <ScrollView
          style={{ backgroundColor: color.bg, maxHeight: '92%' }}
          contentContainerStyle={{ padding: gutter, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Heading size={20}>{t(listing.title)}</Heading>
              <Label size={11} tracking={0} style={{ textTransform: 'none', marginTop: 4 }}>
                {`${listing.operatorName} · ${listing.whereLabel}`}
              </Label>
              {listing.example ? <ExampleMark /> : null}
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t(strings.common.close)} hitSlop={12}>
              <X size={20} color={color.text} strokeWidth={2} />
            </Pressable>
          </View>

          <Label size={10} tracking={0.14} style={{ marginTop: 20 }}>{t(strings.ask.day)}</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {days.map((d) => {
                const on = d === forDate;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setForDate(d)}
                    accessibilityRole="button"
                    accessibilityLabel={dayLabel(d, true)}
                    accessibilityState={{ selected: on }}
                    style={{
                      paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.sm,
                      borderWidth: layout.ruleStrong, borderColor: on ? color.text : color.neutral300,
                      backgroundColor: on ? color.text : 'transparent',
                    }}
                  >
                    <Label size={11} tracking={0} colour={on ? onFill.text : color.text} style={{ textTransform: 'none' }}>
                      {dayLabel(d)}
                    </Label>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
          {problem('date_past')}{problem('date_far')}{problem('date_format')}

          <Label size={10} tracking={0.14} style={{ marginTop: 18 }}>{t(strings.ask.party)}</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 8 }}>
            <Stepper sign="−" label={t(strings.ask.fewer)} onPress={() => setPartySize((n) => Math.max(1, n - 1))} disabled={partySize <= 1} />
            <Heading size={20} style={{ minWidth: 28, textAlign: 'center' }}>{String(partySize)}</Heading>
            <Stepper sign="+" label={t(strings.ask.more)} onPress={() => setPartySize((n) => Math.min(MAX_PARTY, n + 1))} disabled={partySize >= MAX_PARTY} />
          </View>
          {problem('party_size')}

          <Label size={10} tracking={0.14} style={{ marginTop: 18 }}>{t(strings.ask.question)}</Label>
          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={MAX_MESSAGE}
            placeholder={t(strings.ask.questionHint)}
            placeholderTextColor={color.neutral500}
            accessibilityLabel={t(strings.ask.question)}
            style={{
              borderWidth: 1, borderColor: color.neutral400, borderRadius: radius.sm,
              paddingHorizontal: 10, paddingVertical: 10, marginTop: 6, minHeight: 100,
              fontSize: 15, color: color.text, textAlignVertical: 'top',
            }}
          />
          {problem('message')}

          <View style={{ marginTop: 18 }}>
            <NotABooking />
          </View>

          <Button
            label={strings.ask.send.en}
            thai={strings.ask.send.th}
            chinese={strings.ask.send.zh}
            onPress={send}
            busy={busy}
            busyLabel={t({ en: 'Sending…', th: 'กำลังส่ง…', zh: '正在发送…' })}
            style={{ marginTop: 16 }}
          />
          {failed ? (
            <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ marginTop: 8 }}>
              <Body size={13} colour={color.accent2}>{failed}</Body>
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Stepper({
  sign, label, onPress, disabled,
}: { sign: string; label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={8}
      style={{
        width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
        borderWidth: layout.ruleStrong, borderColor: disabled ? color.neutral300 : color.text,
      }}
    >
      <Heading size={18} colour={disabled ? color.neutral400 : color.text}>{sign}</Heading>
    </Pressable>
  );
}
