/**
 * THE SIX-STEP EDITOR.
 *
 * The designed wizard walks an owner from a blank property to a published
 * one: details, where it is, what it has, room types, prices, then policies
 * and publish.
 *
 * STEPS FOUR AND FIVE ARE NOT REBUILT HERE. Room types and prices are
 * already whole pages of this console, each with its own form, its own
 * refusals and its own tests, and both were walked through on a real
 * device. The wizard renders those very components. A second room form
 * would be a second place for the rules to drift, and the one that drifted
 * would be whichever one the owner happened to open.
 *
 * WHAT THE STEPS ARE FOR, rather than what they contain: the owner is not
 * filling in a database, they are answering "is this place ready to sell?".
 * So every step carries the part of the publish checklist it is responsible
 * for, and the last step shows the whole list. The checklist is the
 * server's `publishProblems`, not a copy: the screen never decides that
 * something is done.
 */

import * as React from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { Check, ChevronRight } from 'lucide-react-native';
import { PROPERTY_AMENITIES, PROPERTY_TYPES } from '@chivago/core';
import { api } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { Body, Label } from '../../components/Type.tsx';
import { ErrorState, LoadingState } from '../../components/States.tsx';
import { useAsync } from '../../state/store.tsx';
import { color, radius } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import type { StayBlocker, StayPhotosView, StayProfileView } from '../../api/stay.ts';
import { Panel } from './ui.tsx';
import { BLOCKER_TEXT, RatesSection, RoomsSection } from './sections.tsx';
import { StayPhotoStrip } from './photos.tsx';

const copy = {
  editor: { en: 'Edit property', th: 'แก้ไขข้อมูลที่พัก', zh: '编辑住宿信息' },
  step1: { en: 'Property', th: 'ข้อมูลที่พัก', zh: '住宿信息' },
  step2: { en: 'Location', th: 'ทำเลและติดต่อ', zh: '位置与联系' },
  step3: { en: 'Amenities', th: 'สิ่งอำนวยความสะดวก', zh: '设施服务' },
  step4: { en: 'Rooms', th: 'ประเภทห้องพัก', zh: '房型' },
  step5: { en: 'Rates', th: 'ราคาและห้องว่าง', zh: '价格与房量' },
  step6: { en: 'Publish', th: 'นโยบายและเผยแพร่', zh: '政策与发布' },
  back: { en: 'Back', th: 'ย้อนกลับ', zh: '上一步' },
  next: { en: 'Next', th: 'ถัดไป', zh: '下一步' },
  save: { en: 'Save', th: 'บันทึก', zh: '保存' },
  photos: { en: 'Photos', th: 'รูปภาพที่พัก', zh: '住宿照片' },
  roomPhotos: { en: 'Room photos', th: 'รูปของแต่ละห้อง', zh: '房型照片' },
  saved: { en: 'Saved', th: 'บันทึกแล้ว', zh: '已保存' },
  nameTh: { en: 'Name (Thai)', th: 'ชื่อที่พัก (ภาษาไทย)', zh: '住宿名称（泰文）' },
  nameEn: { en: 'Name (English)', th: 'ชื่อที่พัก (ภาษาอังกฤษ)', zh: '住宿名称（英文）' },
  kind: { en: 'Property type', th: 'ประเภทที่พัก', zh: '住宿类型' },
  aboutTh: { en: 'About (Thai)', th: 'คำอธิบาย (ภาษาไทย)', zh: '介绍（泰文）' },
  aboutEn: { en: 'About (English)', th: 'คำอธิบาย (ภาษาอังกฤษ)', zh: '介绍（英文）' },
  address: { en: 'Address', th: 'ที่อยู่', zh: '地址' },
  province: { en: 'Province', th: 'จังหวัด', zh: '府' },
  district: { en: 'District', th: 'อำเภอ', zh: '县' },
  postal: { en: 'Postcode', th: 'รหัสไปรษณีย์', zh: '邮编' },
  lat: { en: 'Latitude', th: 'ละติจูด', zh: '纬度' },
  lng: { en: 'Longitude', th: 'ลองจิจูด', zh: '经度' },
  phone: { en: 'Phone', th: 'เบอร์โทรศัพท์', zh: '电话' },
  email: { en: 'Email', th: 'อีเมล', zh: '邮箱' },
  website: { en: 'Website', th: 'เว็บไซต์', zh: '网站' },
  pinBoth: {
    en: 'Fill both latitude and longitude, or leave both empty.',
    th: 'ใส่ละติจูดและลองจิจูดให้ครบคู่ หรือเว้นว่างทั้งคู่',
    zh: '纬度和经度需同时填写，或同时留空。',
  },
  checkInFrom: { en: 'Check-in from', th: 'เช็กอินตั้งแต่', zh: '入住开始' },
  checkInUntil: { en: 'Check-in until', th: 'เช็กอินถึง', zh: '入住截止' },
  checkOutUntil: { en: 'Check-out by', th: 'เช็กเอาต์ก่อน', zh: '退房截止' },
  pickAmenities: {
    en: 'Tap the ones this place has.',
    th: 'กดเลือกสิ่งที่ที่พักนี้มี',
    zh: '点击选择本住宿提供的设施。',
  },
  checklist: { en: 'Ready to publish?', th: 'ตรวจความครบถ้วนก่อนเผยแพร่', zh: '发布前检查' },
  allDone: { en: 'Everything is filled in.', th: 'ครบทุกอย่างแล้ว', zh: '全部完成' },
  publish: { en: 'Publish', th: 'เผยแพร่', zh: '发布' },
  alreadyLive: { en: 'This property is published.', th: 'ที่พักนี้เผยแพร่แล้ว', zh: '本住宿已发布' },
  policiesOnStep: {
    en: 'Policies are written on the property settings page.',
    th: 'นโยบายเขียนที่หน้าตั้งค่าที่พัก',
    zh: '政策在住宿设置页填写。',
  },
} as const;

const TYPE_TEXT: Record<string, { en: string; th: string; zh: string }> = {
  hotel: { en: 'Hotel', th: 'โรงแรม', zh: '酒店' },
  resort: { en: 'Resort', th: 'รีสอร์ต', zh: '度假村' },
  hostel: { en: 'Hostel', th: 'โฮสเทล', zh: '旅舍' },
  villa: { en: 'Villa', th: 'วิลลา', zh: '别墅' },
  apartment: { en: 'Apartment', th: 'อพาร์ตเมนต์', zh: '公寓' },
  guesthouse: { en: 'Guesthouse', th: 'เกสต์เฮาส์', zh: '民宿' },
};

const AMENITY_TEXT: Record<string, { en: string; th: string; zh: string }> = {
  wifi: { en: 'Wi-Fi', th: 'ไวไฟ', zh: '无线网络' },
  parking: { en: 'Parking', th: 'ที่จอดรถ', zh: '停车场' },
  pool: { en: 'Pool', th: 'สระว่ายน้ำ', zh: '泳池' },
  restaurant: { en: 'Restaurant', th: 'ห้องอาหาร', zh: '餐厅' },
  fitness: { en: 'Fitness', th: 'ฟิตเนส', zh: '健身房' },
  airport_transfer: { en: 'Transfer', th: 'รับส่ง', zh: '接送服务' },
  accessible: { en: 'Accessible', th: 'สิ่งอำนวยฯ ผู้พิการ', zh: '无障碍设施' },
};

/* Which step answers which item on the publish checklist. */
const BLOCKER_ON_STEP: Record<StayBlocker, number> = {
  description: 1, location: 2, property_photo: 3,
  no_room_type: 4, room_count: 4, room_photo: 4,
  rate_plan: 5, no_availability: 5, room_availability: 5, rate_price: 5,
  policies: 6,
};

const STEPS = [copy.step1, copy.step2, copy.step3, copy.step4, copy.step5, copy.step6] as const;

/*
  The form's times when the property has none yet. They are the usual Thai
  hotel hours and the mockup's own values, and they sit in the FORM, not in
  the database: nothing is stored until the owner presses save, having seen
  and had the chance to change them. The service rejects an empty time, so
  a blank field here would only produce a refusal the owner cannot act on.
*/
const DEFAULT_TIMES = { checkInFrom: '14:00', checkInUntil: '22:00', checkOutUntil: '12:00' };

function Field({ label, value, onText, multiline, numeric }: {
  label: { en: string; th: string; zh: string };
  value: string;
  onText: (next: string) => void;
  multiline?: boolean;
  numeric?: boolean;
}) {
  return (
    <View style={{ flexGrow: 1, flexBasis: multiline ? '100%' : 150, gap: 4 }}>
      <Label size={10} colour="#5E7A92">{t(label)}</Label>
      <TextInput
        accessibilityLabel={t(label)}
        value={value}
        onChangeText={onText}
        multiline={multiline}
        keyboardType={numeric ? 'numbers-and-punctuation' : 'default'}
        style={{
          minHeight: multiline ? 72 : 44, paddingHorizontal: 12,
          paddingVertical: multiline ? 10 : 0, borderRadius: radius.sm,
          backgroundColor: '#fff', borderWidth: 1, borderColor: '#CFE3F1',
          color: color.text, textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
    </View>
  );
}

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        minHeight: 44, justifyContent: 'center', paddingHorizontal: 14,
        borderRadius: radius.lg, borderWidth: 1,
        backgroundColor: on ? color.brand : '#fff',
        borderColor: on ? color.brand : '#CFE3F1',
      }}
    >
      <Label size={10} colour={on ? '#fff' : '#2B5876'}>{label}</Label>
    </Pressable>
  );
}

/*
  THE STEP STRIP. Each step says whether the checklist still has anything
  on it for that step, so an owner can see where the work is without
  walking all six. A step with nothing outstanding gets a tick.
*/
function Strip({ step, blockers, onGo }: {
  step: number;
  blockers: StayBlocker[];
  onGo: (next: number) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {STEPS.map((label, index) => {
        const n = index + 1;
        const on = n === step;
        const outstanding = blockers.some((b) => BLOCKER_ON_STEP[b] === n);
        return (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${n} ${t(label)}`}
            accessibilityState={{ selected: on }}
            onPress={() => onGo(n)}
            style={{
              minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6,
              paddingHorizontal: 12, borderRadius: radius.lg, borderWidth: 1,
              backgroundColor: on ? '#102D59' : '#fff',
              borderColor: on ? '#102D59' : '#CFE3F1',
            }}
          >
            <View style={{
              width: 20, height: 20, borderRadius: 10, alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: outstanding ? '#F3D9DD' : '#D7F0E2',
            }}
            >
              {outstanding
                ? <Label size={10} colour="#8E2639">{String(n)}</Label>
                : <Check size={12} color="#166A43" />}
            </View>
            <Label size={10} colour={on ? '#fff' : '#2B5876'}>{t(label)}</Label>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function StayWizard({ onOpenSettings }: { onOpenSettings?: () => void }) {
  const data = useAsync(() => api.stayProfile(), []);
  const [step, setStep] = React.useState(1);
  const [form, setForm] = React.useState<Record<string, string> | null>(null);
  const [picked, setPicked] = React.useState<string[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const photos = useAsync(() => api.stayPhotos(), []);
  const [shots, setShots] = React.useState<StayPhotosView | null>(null);

  const view = data.data;
  /* The server’s answer until an upload replaces it, then whatever that returned. */
  const gallery = shots ?? photos.data;
  /*
    Seeded once from the server's answer and then left alone, so that
    anything else re-rendering does not wipe what is being typed.
  */
  const values = form ?? (view ? {
    nameTh: view.property.nameTh, nameEn: view.property.nameEn,
    propertyType: view.property.propertyType,
    descriptionTh: view.property.descriptionTh, descriptionEn: view.property.descriptionEn,
    addressLine: view.property.addressLine, province: view.property.province,
    district: view.property.district, postalCode: view.property.postalCode,
    lat: view.property.lat === null ? '' : String(view.property.lat),
    lng: view.property.lng === null ? '' : String(view.property.lng),
    phone: view.property.phone, email: view.property.email, website: view.property.website,
    checkInFrom: view.property.checkInFrom || DEFAULT_TIMES.checkInFrom,
    checkInUntil: view.property.checkInUntil || DEFAULT_TIMES.checkInUntil,
    checkOutUntil: view.property.checkOutUntil || DEFAULT_TIMES.checkOutUntil,
  } : {});
  const amenities = picked ?? view?.property.amenities ?? [];

  if (data.loading) return <LoadingState />;
  if (data.error) return <ErrorState message={data.error} onRetry={data.reload} />;
  if (!view) return null;

  const set = (key: string) => (next: string) => {
    setSaved(false);
    setForm({ ...values, [key]: next });
  };

  const done = (result: { ok: true; data: StayProfileView } | { ok: false; error: string }) => {
    setBusy(false);
    if (!result.ok) { setFailed(result.error); return false; }
    setSaved(true);
    data.reload();
    return true;
  };

  const saveInfo = async () => {
    setBusy(true); setFailed(null);
    done(await api.saveStayInfo({
      nameTh: values.nameTh, nameEn: values.nameEn, propertyType: values.propertyType,
      descriptionTh: values.descriptionTh, descriptionEn: values.descriptionEn,
    }));
  };

  const saveLocation = async () => {
    setBusy(true); setFailed(null);
    /*
      Empty goes over as nothing, not as 0. A pin at 0,0 is a point in the
      Atlantic, and the publish check only asks whether lat and lng are
      set - it would read that as a located property.
    */
    const number = (raw: string) => (raw.trim() === '' ? undefined : Number(raw));
    done(await api.saveStayLocation({
      addressLine: values.addressLine, province: values.province,
      district: values.district, postalCode: values.postalCode,
      lat: number(values.lat), lng: number(values.lng),
      phone: values.phone, email: values.email, website: values.website,
    }));
  };

  const saveFacilities = async () => {
    setBusy(true); setFailed(null);
    /*
      ONLY THE TICKED ONES GO IN THE BODY. The service treats an amenity
      key as wanted when it is merely PRESENT, so sending `amenity_pool:
      false` would turn the pool on. There is a test on the server that
      pins that behaviour, so this stays correct if anyone changes it.
    */
    const flags: Record<string, unknown> = {};
    for (const key of amenities) flags[`amenity_${key}`] = true;
    done(await api.saveStayFacilities({
      checkInFrom: values.checkInFrom, checkInUntil: values.checkInUntil,
      checkOutUntil: values.checkOutUntil, ...flags,
    }));
  };

  const publish = async () => {
    setBusy(true); setFailed(null);
    done(await api.publishStay());
  };

  const foot = (onSave?: () => void) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      {step > 1 ? (
        <Button
          label={t(copy.back)}
          variant="secondary"
          onPress={() => { setFailed(null); setSaved(false); setStep(step - 1); }}
        />
      ) : null}
      {onSave ? <Button label={t(copy.save)} onPress={onSave} disabled={busy} /> : null}
      {step < 6 ? (
        <Button
          label={t(copy.next)}
          variant={onSave ? 'secondary' : 'primary'}
          onPress={() => { setFailed(null); setSaved(false); setStep(step + 1); }}
        />
      ) : null}
      {saved ? <Label size={11} colour="#166A43">{t(copy.saved)}</Label> : null}
      {failed ? <Label size={11} colour={color.coralDeep}>{failed}</Label> : null}
    </View>
  );

  const pinHalf = (values.lat.trim() === '') !== (values.lng.trim() === '');

  return (
    <>
      <Panel title={t(copy.editor)}>
        <Strip step={step} blockers={view.blockers} onGo={(next) => {
          setFailed(null); setSaved(false); setStep(next);
        }}
        />
      </Panel>

      {step === 1 ? (
        <Panel title={`1 · ${t(copy.step1)}`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Field label={copy.nameTh} value={values.nameTh} onText={set('nameTh')} />
            <Field label={copy.nameEn} value={values.nameEn} onText={set('nameEn')} />
          </View>
          <Label size={10} colour="#5E7A92">{t(copy.kind)}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PROPERTY_TYPES.map((kind) => (
              <Choice
                key={kind}
                label={t(TYPE_TEXT[kind]!)}
                on={values.propertyType === kind}
                onPress={() => set('propertyType')(kind)}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Field label={copy.aboutTh} value={values.descriptionTh} onText={set('descriptionTh')} multiline />
            <Field label={copy.aboutEn} value={values.descriptionEn} onText={set('descriptionEn')} multiline />
          </View>
          {/*
            The property's photographs sit on step one, with its name and
            its description, because they are the same question: what is
            this place? They save on their own the moment one is chosen -
            there is no half-uploaded photograph to press Save for.
          */}
          <Label size={10} colour="#5E7A92">{t(copy.photos)}</Label>
          {gallery ? (
            <StayPhotoStrip
              photos={gallery.property}
              kind="property"
              category="exterior"
              onChanged={(next) => { setShots(next); data.reload(); }}
            />
          ) : null}
          {foot(() => { void saveInfo(); })}
        </Panel>
      ) : null}

      {step === 2 ? (
        <Panel title={`2 · ${t(copy.step2)}`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Field label={copy.address} value={values.addressLine} onText={set('addressLine')} multiline />
            <Field label={copy.district} value={values.district} onText={set('district')} />
            <Field label={copy.province} value={values.province} onText={set('province')} />
            <Field label={copy.postal} value={values.postalCode} onText={set('postalCode')} numeric />
            <Field label={copy.lat} value={values.lat} onText={set('lat')} numeric />
            <Field label={copy.lng} value={values.lng} onText={set('lng')} numeric />
            <Field label={copy.phone} value={values.phone} onText={set('phone')} />
            <Field label={copy.email} value={values.email} onText={set('email')} />
            <Field label={copy.website} value={values.website} onText={set('website')} />
          </View>
          {/*
            Said before the save, not after it. The server refuses half a
            pin, but by then the owner has pressed a button and been told
            only to check the details - which is a worse way to learn it.
          */}
          {pinHalf ? <Label size={11} colour={color.coralDeep}>{t(copy.pinBoth)}</Label> : null}
          {foot(() => { void saveLocation(); })}
        </Panel>
      ) : null}

      {step === 3 ? (
        <Panel title={`3 · ${t(copy.step3)}`}>
          <Label size={11} colour="#5E7A92">{t(copy.pickAmenities)}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PROPERTY_AMENITIES.map((key) => (
              <Choice
                key={key}
                label={t(AMENITY_TEXT[key]!)}
                on={amenities.includes(key)}
                onPress={() => {
                  setSaved(false);
                  setPicked(amenities.includes(key)
                    ? amenities.filter((a: string) => a !== key)
                    : [...amenities, key]);
                }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Field label={copy.checkInFrom} value={values.checkInFrom} onText={set('checkInFrom')} />
            <Field label={copy.checkInUntil} value={values.checkInUntil} onText={set('checkInUntil')} />
            <Field label={copy.checkOutUntil} value={values.checkOutUntil} onText={set('checkOutUntil')} />
          </View>
          {foot(() => { void saveFacilities(); })}
        </Panel>
      ) : null}

      {/* The existing pages, not copies of them. */}
      {step === 4 ? (
        <>
          <RoomsSection />
          {/*
            A photograph belongs to one room type, so this can only be
            offered once the room types exist. Before that the rooms page
            above is the whole of the step.
          */}
          {gallery && Object.keys(gallery.roomNames).length > 0 ? (
            <Panel title={t(copy.roomPhotos)}>
              {Object.entries(gallery.roomNames).map(([id, name]) => (
                <View key={id} style={{ gap: 4 }}>
                  <Label size={11} colour="#2B5876">{name}</Label>
                  <StayPhotoStrip
                    photos={gallery.rooms.filter((photo) => photo.roomTypeId === id)}
                    kind="room"
                    roomTypeId={id}
                    onChanged={(next) => { setShots(next); data.reload(); }}
                  />
                </View>
              ))}
            </Panel>
          ) : null}
          {foot()}
        </>
      ) : null}
      {step === 5 ? <><RatesSection />{foot()}</> : null}

      {step === 6 ? (
        <Panel title={`6 · ${t(copy.step6)}`}>
          <Label size={11} colour="#2B5876">{t(copy.checklist)}</Label>
          {view.blockers.length === 0 ? (
            <Body size={13}>{t(copy.allDone)}</Body>
          ) : (
            <View style={{ gap: 8 }}>
              {view.blockers.map((code: StayBlocker) => (
                <Pressable
                  key={code}
                  accessibilityRole="button"
                  accessibilityLabel={`${t(BLOCKER_TEXT[code] ?? { en: code, th: code, zh: code })} · ${t(STEPS[BLOCKER_ON_STEP[code] - 1]!)}`}
                  onPress={() => setStep(BLOCKER_ON_STEP[code])}
                  style={{
                    minHeight: 44, flexDirection: 'row', alignItems: 'center',
                    justifyContent: 'space-between', gap: 8, paddingHorizontal: 12,
                    borderRadius: radius.md, borderWidth: 1, borderColor: '#CFE3F1',
                    backgroundColor: '#fff',
                  }}
                >
                  <Body size={13}>
                    {t(BLOCKER_TEXT[code] ?? { en: code, th: code, zh: code })}
                  </Body>
                  <ChevronRight size={16} color="#5E7A92" />
                </Pressable>
              ))}
            </View>
          )}
          <Label size={11} colour="#5E7A92">{t(copy.policiesOnStep)}</Label>
          {onOpenSettings ? (
            <Button label={t(copy.step6)} variant="ghost" onPress={onOpenSettings} />
          ) : null}
          {view.published ? <Body size={13}>{t(copy.alreadyLive)}</Body> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Button
              label={t(copy.back)}
              variant="secondary"
              onPress={() => { setFailed(null); setStep(5); }}
            />
            {/*
              Greyed while anything is outstanding. That is a kindness, not
              a control: the server runs the same check again and refuses,
              so a request that never saw this screen is refused too.
            */}
            <Button
              label={t(copy.publish)}
              onPress={() => { void publish(); }}
              disabled={busy || view.blockers.length > 0 || view.published}
            />
            {failed ? <Label size={11} colour={color.coralDeep}>{failed}</Label> : null}
          </View>
        </Panel>
      ) : null}
    </>
  );
}
