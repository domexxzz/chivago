import React from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AREAS, DEFAULT_AREA, type AreaKey, type PromoteProfile } from '@chivago/core';
import { ArrowLeft, Camera, ChevronDown, ChevronRight, MapPin, Plus, Ship, Store, UserRound } from 'lucide-react-native';
import { api, type OperatorBusinessType } from '../api/client.ts';
import { SHOP_CATEGORIES, shopImageUri, type Shop, type ShopInput } from '../api/shops.ts';
import { useAuthedImage } from '../api/authed-image.ts';
import { PhotoCropper, needsCropper } from '../components/PhotoCropper.tsx';
import { useAsync } from '../state/store.tsx';
import { useHere } from '../state/here.ts';
import { PromoteChecklist } from '../components/PromoteChecklist.tsx';
import { t } from '../i18n/locale.ts';
import { GuideLanguageFlag, guideLanguageLabel } from '../components/GuideLanguageFlag.tsx';
import { SamuiMap } from '../components/SamuiMap.tsx';
import { ShopRewardsPanel } from '../components/ShopRewardsPanel.tsx';
import { categoryForBusinessType } from '../operator/business.ts';
import { AccommodationPartnerDashboard } from './shop-manage/AccommodationPartnerDashboard.tsx';
import { ShopReviewsManager } from './shop-manage/ShopReviewsManager.tsx';
import { blue, button, inputStyle } from './shop-manage/styles.ts';
import chivarGoLogo from '../../assets/chivago-color-logo.webp';
import restaurantPreview from '../../assets/operator-restaurant-preview-v1.webp';

type ShopManageForm = ShopInput & Pick<Shop, 'guideStatus' | 'guideProfilePhotoUrl'>;
const BUSINESS_TYPE_LABELS: Record<OperatorBusinessType, { en: string; th: string; zh: string }> = {
  accommodation: { en: 'Accommodation / hotel', th: 'ที่พัก / โรงแรม', zh: '住宿 / 酒店' },
  restaurant: { en: 'Restaurant / cafe', th: 'ร้านอาหาร / คาเฟ่', zh: '餐厅 / 咖啡馆' },
  tour: { en: 'Tour operator', th: 'ทัวร์ / นำเที่ยว', zh: '旅游服务' },
  transport: { en: 'Transport / vehicle rental', th: 'ขนส่ง / รถเช่า / เรือ', zh: '交通 / 租车 / 船运' },
  retail: { en: 'Shop / local products', th: 'ร้านค้า / สินค้าท้องถิ่น', zh: '商店 / 本地商品' },
  activity: { en: 'Activity / attraction', th: 'กิจกรรม / สถานที่ท่องเที่ยว', zh: '活动 / 景点' },
  other: { en: 'Other services', th: 'บริการอื่น ๆ', zh: '其他服务' },
};
/* A new business starts in the pilot's area, like the rest of the app. The list still offers every area. */
const blank = (businessType?: OperatorBusinessType | null, businessName = ''): ShopManageForm => {
  const category = categoryForBusinessType(businessType);
  return { name: businessName, category, areaKey: DEFAULT_AREA, description: '', address: '', lat: Number.NaN,
    lng: Number.NaN, phone: '', email: '', openingHours: '', amenities: [], active: true,
    serviceType: category === 'ไกด์นำเที่ยว' ? 'guide' : 'business', guideLanguages: [], guideSkills: [], guideTourStyles: [], lineId: '', guideStatus: 'not_required', guideProfilePhotoUrl: null };
};

/** Stored as names so existing guide profiles remain compatible; flags are presentation only. */
const GUIDE_LANGUAGE_OPTIONS = [
  { name: 'ไทย', search: 'thai thailand ไทย' },
  { name: 'English', search: 'english อังกฤษ uk usa' },
  { name: '中文', search: 'chinese china mandarin 中文 จีน' },
  { name: '日本語', search: 'japanese japan 日本語 ญี่ปุ่น' },
  { name: '한국어', search: 'korean korea 한국어 เกาหลี' },
  { name: 'Français', search: 'french france français ฝรั่งเศส' },
  { name: 'Deutsch', search: 'german germany deutsch เยอรมัน' },
  { name: 'Español', search: 'spanish spain español สเปน' },
  { name: 'Русский', search: 'russian russia русский รัสเซีย' },
  { name: 'العربية', search: 'arabic العربية อาหรับ' },
] as const;
const GUIDE_TOUR_STYLES = [
  { en: 'Nature', th: 'ทัวร์ธรรมชาติ', zh: '自然生态' }, { en: 'Snorkelling', th: 'ดำน้ำ', zh: '浮潜' },
  { en: 'Hiking', th: 'เดินป่า', zh: '徒步' }, { en: 'Culture & temples', th: 'วัฒนธรรม/วัด', zh: '文化与寺庙' },
  { en: 'Local food', th: 'อาหารท้องถิ่น', zh: '当地美食' }, { en: 'Island hopping', th: 'เที่ยวเกาะ', zh: '跳岛游' },
] as const;

export function ShopManageScreen({ initialShopId, initialBusinessType, initialBusinessName, startNew = false, onSetupConsumed, onBack, onOpenShop, onOpenBoatDesk, exitLabel }: {
  initialShopId?: string | null;
  initialBusinessType?: OperatorBusinessType | null;
  initialBusinessName?: string | null;
  startNew?: boolean;
  onSetupConsumed?: () => void;
  onBack: () => void;
  /*
    What the way out of this workspace is called. An operator has no tab bar
    (see state/operator-shell.ts), so for them this button does not go "back to
    the app" - there is no traveller app for them to go back to - it goes to
    their own account. Left unset it keeps the traveller wording.
  */
  exitLabel?: string;
  onOpenShop: (id: string) => void;
  /*
    The boat desk (BoatDeskScreen): registering a boat and confirming who
    paid. Offered to transport operators only - boats share that type with
    car and bike rentals, so the shop desk stays their home and this is a door.
  */
  onOpenBoatDesk?: () => void;
}) {
  const mine = useAsync(() => api.shops({ owner: 'me' }), []);
  const [editing, setEditing] = React.useState<string | 'new' | null>(initialShopId ?? (startNew && initialBusinessType ? 'new' : null));
  const [form, setForm] = React.useState<ShopManageForm>(blank(initialBusinessType, initialBusinessName ?? ''));
  const [lat, setLat] = React.useState('');
  const [lng, setLng] = React.useState('');
  const [pickingCoordinates, setPickingCoordinates] = React.useState(false);
  const [pickedCoordinates, setPickedCoordinates] = React.useState<{ lat: number; lng: number } | null>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [amenities, setAmenities] = React.useState('');
  const [languageQuery, setLanguageQuery] = React.useState('');
  const [openDropdown, setOpenDropdown] = React.useState<'category' | 'area' | 'language' | null>(null);
  const [skillDraft, setSkillDraft] = React.useState('');
  const [pendingGuidePhoto, setPendingGuidePhoto] = React.useState<ImagePicker.ImagePickerAsset | null>(null);
  const [pendingCoverPhoto, setPendingCoverPhoto] = React.useState<ImagePicker.ImagePickerAsset | null>(null);
  const [pendingDetailPhotos, setPendingDetailPhotos] = React.useState<ImagePicker.ImagePickerAsset[]>([]);
  /**
   * The picked photo while it is being framed, on the platform that has no
   * cropper of its own. Null everywhere else: a phone has already cropped by
   * the time the picker returns.
   */
  const [cropping, setCropping] = React.useState<ImagePicker.ImagePickerAsset | null>(null);
  /**
   * The saved photograph, fetched with the device key.
   *
   * A guide waiting for approval is not public, and `<Image>` cannot send the
   * header that proves this is their own profile - so the plain URL came back
   * 404 and the avatar rendered as an empty circle, which reads as a failed
   * upload rather than as a gate. See api/authed-image.ts.
   */
  const savedGuidePhoto = useAuthedImage(form.guideProfilePhotoUrl);
  const [busy, setBusy] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [saveConfirmation, setSaveConfirmation] = React.useState<{ ok: boolean; title: string; body: string } | null>(null);
  const [reviewing, setReviewing] = React.useState(false);
  React.useEffect(() => {
    if (startNew) onSetupConsumed?.();
  }, [onSetupConsumed, startNew]);
  React.useEffect(() => setConfirmDelete(false), [editing]);
  /**
   * The banner carries whether it is good news, rather than the screen
   * sniffing the words for it.
   *
   * This line used to be coloured by a regex of English and Thai failure
   * words - /failed|could not|ไม่สำเร็จ|กรุณา|…/. A Chinese message matches
   * none of them, so every Chinese error, "照片上传失败" included, rendered in
   * the success green. A regex over copy cannot survive a new language; the
   * tone belongs with the message.
   */
  const [message, setMessage] = React.useState<{ text: string; ok: boolean } | null>(null);
  const fail = (text: string) => setMessage({ text, ok: false });
  const done = (text: string) => setMessage({ text, ok: true });
  const [images, setImages] = React.useState<{ id: string; kind: string; url: string }[]>([]);
  const here = useHere();
  const pickerArea = AREAS.find((area) => area.key === form.areaKey)!;
  React.useEffect(() => {
    if (!editing || editing === 'new') return;
    const shop = mine.data?.find((s) => s.id === editing);
    if (shop) { setForm(shop); setLat(shop.lat === null ? '' : String(shop.lat)); setLng(shop.lng === null ? '' : String(shop.lng)); setAmenities(shop.amenities.join(', ')); setLanguageQuery(''); }
  }, [editing, mine.data]);
  React.useEffect(() => {
    if (editing !== 'new' || !initialBusinessType || form.category) return;
    setForm(blank(initialBusinessType, initialBusinessName ?? ''));
  }, [editing, form.category, initialBusinessName, initialBusinessType]);
  const reloadImages = React.useCallback(async (id: string) => {
    const result = await api.shop(id);
    if (result.ok) setImages(result.data.images);
  }, []);
  React.useEffect(() => { if (editing && editing !== 'new') void reloadImages(editing); else setImages([]); }, [editing, reloadImages]);
  const update = (key: keyof ShopManageForm, value: unknown) => setForm((prev) => ({ ...prev, [key]: value }));
  const openNew = () => { const next = blank(initialBusinessType, initialBusinessName ?? ''); setForm(next); setLat(''); setLng(''); setAmenities(''); setLanguageQuery(''); setOpenDropdown(null); setSkillDraft(''); setPendingGuidePhoto(null); setPendingCoverPhoto(null); setPendingDetailPhotos([]); setMessage(null); setConfirmDelete(false); setEditing('new'); };
  const save = async () => {
    setBusy(true); setMessage(null); setSaveConfirmation(null);
    const data = { ...form, serviceType: form.category === 'ไกด์นำเที่ยว' ? 'guide' as const : 'business' as const,
      lat: form.category === 'ไกด์นำเที่ยว' ? null : lat.trim() ? Number(lat) : Number.NaN,
      lng: form.category === 'ไกด์นำเที่ยว' ? null : lng.trim() ? Number(lng) : Number.NaN,
      amenities: amenities.split(',').map((v) => v.trim()).filter(Boolean) };
    const result = editing === 'new' ? await api.createShop(data) : await api.updateShop(editing!, data);
    if (!result.ok) { setBusy(false); fail(result.error); return; }
    const uploadErrors: string[] = [];
    if (result.data.serviceType === 'guide' && pendingGuidePhoto) {
      try {
        const photo = await api.uploadGuidePhoto(result.data.id, pendingGuidePhoto.uri, pendingGuidePhoto.mimeType ?? 'image/jpeg');
        if (photo.ok) { setPendingGuidePhoto(null); update('guideProfilePhotoUrl', photo.data.url); }
        else uploadErrors.push(photo.error);
      } catch { uploadErrors.push(t({ en: 'Profile photo upload failed', th: 'อัปโหลดรูปโปรไฟล์ไม่สำเร็จ', zh: '头像上传失败' })); }
    }
    if (pendingCoverPhoto) {
      try {
        const photo = await api.uploadShopImage(result.data.id, 'cover', pendingCoverPhoto.uri, pendingCoverPhoto.mimeType ?? 'image/jpeg');
        if (photo.ok) setPendingCoverPhoto(null);
        else uploadErrors.push(photo.error);
      } catch { uploadErrors.push(t({ en: 'Main photo upload failed', th: 'อัปโหลดรูปหลักไม่สำเร็จ', zh: '主图上传失败' })); }
    }
    if (pendingDetailPhotos.length) {
      const failed: ImagePicker.ImagePickerAsset[] = [];
      for (const asset of pendingDetailPhotos) {
        try {
          const photo = await api.uploadShopImage(result.data.id, 'interior', asset.uri, asset.mimeType ?? 'image/jpeg');
          if (!photo.ok) { uploadErrors.push(photo.error); failed.push(asset); }
        } catch {
          uploadErrors.push(t({ en: 'A detail photo could not be uploaded', th: 'มีรูปภาพรายละเอียดที่อัปโหลดไม่สำเร็จ', zh: '有详情图片上传失败' }));
          failed.push(asset);
        }
      }
      setPendingDetailPhotos(failed);
    }
    const savedMessage = uploadErrors.length ? t({ en: 'Profile saved, but some images did not upload: ', th: 'บันทึกโปรไฟล์แล้ว แต่บางรูปอัปโหลดไม่สำเร็จ: ', zh: '资料已保存，但部分图片未能上传：' }) + uploadErrors.join(', ') : t(result.data.serviceType === 'guide'
      ? { en: 'Guide profile saved and is now public.', th: 'บันทึกโปรไฟล์ไกด์และแสดงบนหน้าแรกแล้ว', zh: '导游资料已保存并公开显示。' }
      : { en: 'Business information has been saved.', th: 'บันทึกข้อมูลสถานประกอบการเรียบร้อยแล้ว', zh: '商家资料已保存。' });
    mine.reload(); setEditing(result.data.id); (uploadErrors.length ? fail : done)(savedMessage);
    setSaveConfirmation({
      ok: uploadErrors.length === 0,
      title: t({ en: 'Saved successfully', th: 'บันทึกข้อมูลแล้ว', zh: '保存成功' }),
      body: savedMessage,
    });
    void reloadImages(result.data.id);
    setBusy(false);
  };
  const pickShopPhotos = async (kind: 'cover' | 'interior') => {
    const savedDetailCount = images.filter((image) => image.kind === 'interior').length;
    const pendingDetailCount = pendingDetailPhotos.length;
    const remainingDetails = Math.max(0, 12 - savedDetailCount - pendingDetailCount);
    if (kind === 'interior' && remainingDetails === 0) {
      fail(t({ en: 'You can add up to 12 detail photos.', th: 'เพิ่มรูปภาพรายละเอียดได้สูงสุด 12 รูป', zh: '详情图片最多可添加 12 张。' }));
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { fail(t({ en: 'Allow photo library access to choose a picture.', th: 'กรุณาอนุญาตเข้าถึงรูปภาพ', zh: '请允许访问相册以选择图片。' })); return; }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], quality: 0.8,
      allowsMultipleSelection: kind === 'interior',
      selectionLimit: kind === 'interior' ? remainingDetails : 1,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const selected = kind === 'cover' ? [picked.assets[0]] : picked.assets.slice(0, remainingDetails);
    if (editing === 'new') {
      if (kind === 'cover') setPendingCoverPhoto(selected[0] ?? null);
      else setPendingDetailPhotos((current) => {
        const known = new Set(current.map((asset) => asset.assetId ?? asset.uri));
        return [...current, ...selected.filter((asset) => !known.has(asset.assetId ?? asset.uri))].slice(0, 12);
      });
      return;
    }
    if (!editing) return;
    setBusy(true); setMessage(null);
    const errors: string[] = [];
    let uploaded = 0;
    for (const asset of selected) {
      try {
        const result = await api.uploadShopImage(editing, kind, asset.uri, asset.mimeType ?? 'image/jpeg');
        if (result.ok) uploaded += 1;
        else errors.push(result.error);
      } catch { errors.push(t({ en: 'Photo upload failed.', th: 'อัปโหลดรูปไม่สำเร็จ', zh: '照片上传失败。' })); }
    }
    if (uploaded) { mine.reload(); await reloadImages(editing); }
    if (errors.length) fail(t({ en: `${uploaded} photo(s) uploaded; ${errors.length} failed.`, th: `อัปโหลดสำเร็จ ${uploaded} รูป และไม่สำเร็จ ${errors.length} รูป`, zh: `已上传 ${uploaded} 张，失败 ${errors.length} 张。` }));
    else done(t(kind === 'cover'
      ? { en: 'Main photo updated.', th: 'อัปเดตรูปหลักแล้ว', zh: '主图已更新。' }
      : { en: `${uploaded} detail photo(s) uploaded.`, th: `เพิ่มรูปภาพรายละเอียดแล้ว ${uploaded} รูป`, zh: `已添加 ${uploaded} 张详情图片。` }));
    setBusy(false);
  };
  const uploadGuidePhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { fail(t({ en: 'Allow photo library access to choose a profile photo.', th: 'กรุณาอนุญาตเข้าถึงรูปภาพเพื่อเลือกรูปโปรไฟล์', zh: '请允许访问相册以选择头像。' })); return; }
    // `allowsEditing` opens the platform's own square cropper on a phone and
    // is ignored on the web, which is why the web hands the picked file to
    // `PhotoCropper` instead of straight to the form.
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (picked.canceled || !picked.assets[0]) return;
    if (needsCropper) setCropping(picked.assets[0]);
    else setPendingGuidePhoto(picked.assets[0]);
  };
  const removeGuidePhoto = async () => {
    if (!editing || editing === 'new') return;
    setBusy(true); setMessage(null);
    const result = await api.deleteGuidePhoto(editing);
    if (result.ok) { update('guideProfilePhotoUrl', null); mine.reload(); done(t({ en: 'Profile photo removed.', th: 'ลบรูปโปรไฟล์แล้ว', zh: '头像已删除。' })); }
    else fail(result.error);
    setBusy(false);
  };
  const remove = async () => {
    if (!editing || editing === 'new') return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    setBusy(true);
    const result = await api.deleteShop(editing);
    setBusy(false);
    if (!result.ok) { fail(result.error); return; }
    setEditing(null); setConfirmDelete(false); mine.reload();
  };
  const removeImage = async (imageId: string) => {
    if (!editing || editing === 'new') return;
    setBusy(true);
    const result = await api.deleteShopImage(editing, imageId);
    setBusy(false);
    if (result.ok) { mine.reload(); void reloadImages(editing); }
    else fail(result.error);
  };
  const selectArea = (areaKey: AreaKey) => { update('areaKey', areaKey); setLat(''); setLng(''); };
  const addGuideSkill = () => {
    const value = skillDraft.trim();
    if (!value || form.guideSkills.some((skill) => skill.toLocaleLowerCase() === value.toLocaleLowerCase())) return;
    update('guideSkills', [...form.guideSkills, value]); setSkillDraft('');
  };
  const toggleGuideLanguage = (language: string) => update('guideLanguages', form.guideLanguages.includes(language)
    ? form.guideLanguages.filter((item) => item !== language)
    : [...form.guideLanguages, language]);
  const openCoordinatePicker = () => {
    const current = lat.trim() && lng.trim() ? { lat: Number(lat), lng: Number(lng) } : null;
    setPickedCoordinates(current && Number.isFinite(current.lat) && Number.isFinite(current.lng) ? current : null);
    setPickingCoordinates(true);
  };
  const acceptPickedCoordinates = () => {
    if (!pickedCoordinates) return;
    setLat(pickedCoordinates.lat.toFixed(6));
    setLng(pickedCoordinates.lng.toFixed(6));
    setPickingCoordinates(false);
  };
  const visibleLanguages = GUIDE_LANGUAGE_OPTIONS.filter((language) => {
    const query = languageQuery.trim().toLocaleLowerCase();
    return !query || `${language.name} ${language.search}`.toLocaleLowerCase().includes(query);
  });
  const operatorCopy = (() => {
    switch (initialBusinessType) {
      case 'accommodation': return {
        dashboard: t({ en: 'Accommodation dashboard', th: 'หลังบ้านที่พัก / โรงแรม', zh: '住宿管理后台' }),
        add: t({ en: 'Add accommodation', th: 'เพิ่มที่พัก', zh: '添加住宿' }),
        empty: t({ en: 'No accommodation profile yet. Add your first property.', th: 'ยังไม่มีข้อมูลที่พัก เพิ่มที่พักแห่งแรกได้เลย', zh: '尚无住宿资料，请添加第一个住宿。' }),
        name: t({ en: 'Property name', th: 'ชื่อที่พัก', zh: '住宿名称' }),
        details: t({ en: 'Accommodation details', th: 'รายละเอียดที่พัก', zh: '住宿详情' }),
        detailsHint: t({ en: 'Describe rooms, atmosphere and highlights', th: 'อธิบายห้องพัก บรรยากาศ และจุดเด่น', zh: '介绍房型、氛围与特色' }),
        coordinates: t({ en: 'Property coordinates', th: 'พิกัดที่พัก', zh: '住宿坐标' }),
        hours: t({ en: 'Service / check-in hours', th: 'เวลาให้บริการ / เช็กอิน–เช็กเอาต์', zh: '服务及入住时间' }),
        amenities: t({ en: 'Facilities (comma-separated)', th: 'สิ่งอำนวยความสะดวก (คั่นด้วยจุลภาค)', zh: '设施（用逗号分隔）' }),
      };
      case 'restaurant': return {
        dashboard: t({ en: 'Restaurant & cafe dashboard', th: 'หลังบ้านร้านอาหาร / คาเฟ่', zh: '餐厅与咖啡馆后台' }),
        add: t({ en: 'Add restaurant or cafe', th: 'เพิ่มร้านอาหารหรือคาเฟ่', zh: '添加餐厅或咖啡馆' }),
        empty: t({ en: 'No restaurant profile yet. Add your first venue.', th: 'ยังไม่มีข้อมูลร้าน เพิ่มร้านอาหารหรือคาเฟ่ได้เลย', zh: '尚无店铺资料，请添加第一个店铺。' }),
        name: t({ en: 'Restaurant / cafe name', th: 'ชื่อร้านอาหาร / คาเฟ่', zh: '餐厅 / 咖啡馆名称' }),
        details: t({ en: 'Food, drinks and menu highlights', th: 'รายละเอียดอาหาร เครื่องดื่ม และเมนูเด่น', zh: '餐饮与特色菜单' }),
        detailsHint: t({ en: 'Describe cuisine, signature menus and price range', th: 'อธิบายประเภทอาหาร เมนูแนะนำ และช่วงราคา', zh: '介绍菜系、招牌菜单与价格范围' }),
        coordinates: t({ en: 'Restaurant coordinates', th: 'พิกัดร้าน', zh: '店铺坐标' }),
        hours: t({ en: 'Opening hours', th: 'เวลาเปิด–ปิด', zh: '营业时间' }),
        amenities: t({ en: 'Services (comma-separated)', th: 'บริการและสิ่งอำนวยความสะดวก (คั่นด้วยจุลภาค)', zh: '服务与设施（用逗号分隔）' }),
      };
      case 'transport': return {
        dashboard: t({ en: 'Transport dashboard', th: 'หลังบ้านขนส่ง / รถเช่า / เรือ', zh: '交通服务后台' }),
        add: t({ en: 'Add transport service', th: 'เพิ่มบริการขนส่ง', zh: '添加交通服务' }),
        empty: t({ en: 'No transport service yet. Add your first service.', th: 'ยังไม่มีข้อมูลบริการขนส่ง เพิ่มบริการแรกได้เลย', zh: '尚无交通服务，请添加第一个服务。' }),
        name: t({ en: 'Service name', th: 'ชื่อผู้ให้บริการ', zh: '服务名称' }),
        details: t({ en: 'Transport and vehicle details', th: 'รายละเอียดบริการและพาหนะ', zh: '交通与车辆详情' }),
        detailsHint: t({ en: 'Describe routes, vehicle types and service terms', th: 'อธิบายเส้นทาง ประเภทรถหรือเรือ และเงื่อนไขบริการ', zh: '介绍路线、车辆类型与服务条款' }),
        coordinates: t({ en: 'Service point coordinates', th: 'พิกัดจุดให้บริการ', zh: '服务点坐标' }),
        hours: t({ en: 'Service hours', th: 'เวลาให้บริการ', zh: '服务时间' }),
        amenities: t({ en: 'Available services (comma-separated)', th: 'บริการที่มี (คั่นด้วยจุลภาค)', zh: '可用服务（用逗号分隔）' }),
      };
      case 'retail': return {
        dashboard: t({ en: 'Local shop dashboard', th: 'หลังบ้านร้านค้า / สินค้าท้องถิ่น', zh: '本地商店后台' }),
        add: t({ en: 'Add a shop', th: 'เพิ่มร้านค้า', zh: '添加商店' }),
        empty: t({ en: 'No shop profile yet. Add your first shop.', th: 'ยังไม่มีข้อมูลร้านค้า เพิ่มร้านแรกได้เลย', zh: '尚无商店资料，请添加第一个商店。' }),
        name: t({ en: 'Shop name', th: 'ชื่อร้านค้า', zh: '商店名称' }),
        details: t({ en: 'Products and shop details', th: 'รายละเอียดสินค้าและร้านค้า', zh: '商品与商店详情' }),
        detailsHint: t({ en: 'Describe products, local specialties and price range', th: 'อธิบายสินค้า ของเด่นท้องถิ่น และช่วงราคา', zh: '介绍商品、本地特色与价格范围' }),
        coordinates: t({ en: 'Shop coordinates', th: 'พิกัดร้านค้า', zh: '商店坐标' }),
        hours: t({ en: 'Opening hours', th: 'เวลาเปิด–ปิด', zh: '营业时间' }),
        amenities: t({ en: 'Services (comma-separated)', th: 'บริการที่มี (คั่นด้วยจุลภาค)', zh: '可用服务（用逗号分隔）' }),
      };
      case 'activity': return {
        dashboard: t({ en: 'Activity dashboard', th: 'หลังบ้านกิจกรรม / สถานที่ท่องเที่ยว', zh: '活动与景点后台' }),
        add: t({ en: 'Add an activity', th: 'เพิ่มกิจกรรม', zh: '添加活动' }),
        empty: t({ en: 'No activity profile yet. Add your first activity.', th: 'ยังไม่มีข้อมูลกิจกรรม เพิ่มกิจกรรมแรกได้เลย', zh: '尚无活动资料，请添加第一个活动。' }),
        name: t({ en: 'Activity name', th: 'ชื่อกิจกรรม / สถานที่', zh: '活动 / 景点名称' }),
        details: t({ en: 'Activity details', th: 'รายละเอียดกิจกรรม', zh: '活动详情' }),
        detailsHint: t({ en: 'Describe the experience, duration and participation details', th: 'อธิบายประสบการณ์ ระยะเวลา และรายละเอียดการเข้าร่วม', zh: '介绍体验、时长与参与信息' }),
        coordinates: t({ en: 'Activity coordinates', th: 'พิกัดกิจกรรม', zh: '活动坐标' }),
        hours: t({ en: 'Activity hours', th: 'เวลาให้บริการ / รอบกิจกรรม', zh: '活动时间' }),
        amenities: t({ en: 'Included services (comma-separated)', th: 'บริการที่รวม (คั่นด้วยจุลภาค)', zh: '包含服务（用逗号分隔）' }),
      };
      case 'tour': return {
        dashboard: t({ en: 'Tour dashboard', th: 'หลังบ้านทัวร์ / นำเที่ยว', zh: '旅游服务后台' }),
        add: t({ en: 'Add a tour profile', th: 'เพิ่มโปรไฟล์ทัวร์หรือไกด์', zh: '添加旅游服务资料' }),
        empty: t({ en: 'No tour profile yet. Add your first service.', th: 'ยังไม่มีข้อมูลทัวร์หรือไกด์ เพิ่มบริการแรกได้เลย', zh: '尚无旅游服务资料，请添加第一个服务。' }),
        name: t({ en: 'Tour / guide name', th: 'ชื่อทัวร์ / ชื่อไกด์', zh: '旅游服务 / 导游名称' }),
        details: t({ en: 'Tour details', th: 'รายละเอียดทัวร์', zh: '旅游详情' }),
        detailsHint: t({ en: 'Describe routes and experiences', th: 'อธิบายเส้นทางและประสบการณ์', zh: '介绍路线与体验' }),
        coordinates: t({ en: 'Meeting point', th: 'จุดนัดพบ', zh: '集合地点' }),
        hours: t({ en: 'Service hours', th: 'เวลาให้บริการ', zh: '服务时间' }),
        amenities: t({ en: 'Included services', th: 'บริการที่รวม', zh: '包含服务' }),
      };
      default: return {
        dashboard: t({ en: 'Business dashboard', th: 'หลังบ้านผู้ประกอบการ', zh: '商家后台' }),
        add: t({ en: 'Add a service', th: 'เพิ่มบริการ', zh: '添加服务' }),
        empty: t({ en: 'No service profile yet. Add your first service.', th: 'ยังไม่มีข้อมูลบริการ เพิ่มรายการแรกได้เลย', zh: '尚无服务资料，请添加第一个服务。' }),
        name: t({ en: 'Business name', th: 'ชื่อสถานประกอบการ', zh: '商家名称' }),
        details: t({ en: 'Business details', th: 'รายละเอียดบริการ', zh: '商家详情' }),
        detailsHint: t({ en: 'Describe your products and services', th: 'อธิบายสินค้าและบริการของคุณ', zh: '介绍您的商品与服务' }),
        coordinates: t({ en: 'Business coordinates', th: 'พิกัดสถานประกอบการ', zh: '商家坐标' }),
        hours: t({ en: 'Service hours', th: 'เวลาให้บริการ', zh: '服务时间' }),
        amenities: t({ en: 'Services (comma-separated)', th: 'บริการและสิ่งอำนวยความสะดวก (คั่นด้วยจุลภาค)', zh: '服务与设施（用逗号分隔）' }),
      };
    }
  })();
  const workspaceCopy = (() => {
    switch (initialBusinessType) {
      case 'accommodation': return {
        eyebrow: t({ en: 'Accommodation partner workspace', th: 'ระบบจัดการพาร์ตเนอร์ที่พัก', zh: '住宿合作伙伴工作台' }),
        title: t({ en: 'Manage stays with confidence', th: 'จัดการที่พักได้ครบในที่เดียว', zh: '一站式管理住宿' }),
        subtitle: t({ en: 'Keep property details, room highlights, facilities and contact information ready for travellers.', th: 'ดูแลข้อมูลที่พัก จุดเด่นห้องพัก สิ่งอำนวยความสะดวก และช่องทางติดต่อให้นักท่องเที่ยวค้นพบได้ง่าย', zh: '集中维护住宿、房型亮点、设施和联系方式。' }),
        listTitle: t({ en: 'Your accommodation', th: 'ที่พักของคุณ', zh: '您的住宿' }), profileTab: t({ en: 'Accommodation', th: 'ข้อมูลที่พัก', zh: '住宿资料' }),
        totalLabel: t({ en: 'Properties', th: 'ที่พักทั้งหมด', zh: '住宿总数' }), detailLabel: t({ en: 'Rooms, facilities and check-in information', th: 'ห้องพัก สิ่งอำนวยความสะดวก และเวลาเช็กอิน', zh: '房型、设施与入住信息' }), symbol: '🏨',
      };
      case 'restaurant': return {
        eyebrow: t({ en: 'Restaurant & cafe partner workspace', th: 'ระบบจัดการพาร์ตเนอร์ร้านอาหารและคาเฟ่', zh: '餐厅与咖啡馆合作伙伴工作台' }),
        title: t({ en: 'Turn every search into a visit', th: 'พร้อมรับนักเดินทางมาที่ร้าน', zh: '让每次搜索带来一次到店' }),
        subtitle: t({ en: 'Keep menus, signature dishes, opening hours and your location clear and up to date.', th: 'จัดการเมนูแนะนำ เวลาเปิด–ปิด รูปภาพ และตำแหน่งร้านให้ข้อมูลพร้อมเสมอ', zh: '随时更新菜单、招牌菜、营业时间和位置。' }),
        listTitle: t({ en: 'Your restaurants & cafes', th: 'ร้านอาหารและคาเฟ่ของคุณ', zh: '您的餐厅与咖啡馆' }), profileTab: t({ en: 'Restaurant details', th: 'ข้อมูลร้านอาหาร', zh: '餐厅资料' }),
        totalLabel: t({ en: 'Venues', th: 'ร้านทั้งหมด', zh: '店铺总数' }), detailLabel: t({ en: 'Menus, prices and opening hours', th: 'เมนู ราคา และเวลาเปิด–ปิด', zh: '菜单、价格与营业时间' }), symbol: '🍽️',
      };
      case 'tour': return {
        eyebrow: t({ en: 'Tour partner workspace', th: 'ระบบจัดการพาร์ตเนอร์ทัวร์และไกด์', zh: '旅游合作伙伴工作台' }),
        title: t({ en: 'Make every journey memorable', th: 'พานักเดินทางไปพบประสบการณ์ใหม่', zh: '让每段旅程难忘' }),
        subtitle: t({ en: 'Present routes, languages, guide expertise and contact details in one trusted profile.', th: 'จัดการเส้นทาง ภาษา ความเชี่ยวชาญ และช่องทางติดต่อไว้ในโปรไฟล์เดียว', zh: '集中展示路线、语言、导游专长与联系方式。' }),
        listTitle: t({ en: 'Your tours & guides', th: 'ทัวร์และไกด์ของคุณ', zh: '您的旅游与导游服务' }), profileTab: t({ en: 'Tour details', th: 'ข้อมูลทัวร์และไกด์', zh: '旅游资料' }),
        totalLabel: t({ en: 'Tour profiles', th: 'โปรไฟล์ทัวร์', zh: '旅游资料总数' }), detailLabel: t({ en: 'Routes, languages and expertise', th: 'เส้นทาง ภาษา และความเชี่ยวชาญ', zh: '路线、语言与专长' }), symbol: '🧭',
      };
      case 'transport': return {
        eyebrow: t({ en: 'Transport partner workspace', th: 'ระบบจัดการพาร์ตเนอร์ขนส่ง', zh: '交通合作伙伴工作台' }),
        title: t({ en: 'Connect travellers to every stop', th: 'เชื่อมทุกจุดหมายให้เดินทางง่ายขึ้น', zh: '连接旅客与每个目的地' }),
        subtitle: t({ en: 'Manage routes, vehicle or boat details, service points and operating hours.', th: 'จัดการเส้นทาง ประเภทรถหรือเรือ จุดให้บริการ และเวลาให้บริการ', zh: '管理路线、车辆或船只、服务点与营业时间。' }),
        listTitle: t({ en: 'Your transport services', th: 'บริการขนส่งของคุณ', zh: '您的交通服务' }), profileTab: t({ en: 'Transport details', th: 'ข้อมูลบริการขนส่ง', zh: '交通资料' }),
        totalLabel: t({ en: 'Services', th: 'บริการทั้งหมด', zh: '服务总数' }), detailLabel: t({ en: 'Routes, vehicles and service hours', th: 'เส้นทาง พาหนะ และเวลาให้บริการ', zh: '路线、车辆与服务时间' }), symbol: '⛴️',
      };
      case 'retail': return {
        eyebrow: t({ en: 'Local shop partner workspace', th: 'ระบบจัดการพาร์ตเนอร์ร้านค้าท้องถิ่น', zh: '本地商店合作伙伴工作台' }),
        title: t({ en: 'Put local favourites on the map', th: 'พาของดีท้องถิ่นไปเจอนักเดินทาง', zh: '让本地好物出现在地图上' }),
        subtitle: t({ en: 'Show products, local highlights, prices, opening hours and the exact shop location.', th: 'จัดการสินค้า ของเด่น ราคา เวลาเปิด–ปิด และตำแหน่งร้านให้ครบถ้วน', zh: '展示商品、特色、价格、营业时间与准确位置。' }),
        listTitle: t({ en: 'Your local shops', th: 'ร้านค้าของคุณ', zh: '您的本地商店' }), profileTab: t({ en: 'Shop details', th: 'ข้อมูลร้านค้า', zh: '商店资料' }),
        totalLabel: t({ en: 'Shops', th: 'ร้านค้าทั้งหมด', zh: '商店总数' }), detailLabel: t({ en: 'Products, prices and opening hours', th: 'สินค้า ราคา และเวลาเปิด–ปิด', zh: '商品、价格与营业时间' }), symbol: '🛍️',
      };
      case 'activity': return {
        eyebrow: t({ en: 'Activity partner workspace', th: 'ระบบจัดการพาร์ตเนอร์กิจกรรม', zh: '活动合作伙伴工作台' }),
        title: t({ en: 'Turn places into experiences', th: 'เปลี่ยนสถานที่ให้เป็นประสบการณ์น่าจดจำ', zh: '把地点变成难忘体验' }),
        subtitle: t({ en: 'Manage activity highlights, participation details, schedules and service locations.', th: 'จัดการจุดเด่นกิจกรรม รายละเอียดการเข้าร่วม รอบเวลา และสถานที่ให้บริการ', zh: '管理活动亮点、参与说明、时段与地点。' }),
        listTitle: t({ en: 'Your activities', th: 'กิจกรรมของคุณ', zh: '您的活动' }), profileTab: t({ en: 'Activity details', th: 'ข้อมูลกิจกรรม', zh: '活动资料' }),
        totalLabel: t({ en: 'Activities', th: 'กิจกรรมทั้งหมด', zh: '活动总数' }), detailLabel: t({ en: 'Highlights, schedules and participation details', th: 'จุดเด่น รอบเวลา และรายละเอียดการเข้าร่วม', zh: '亮点、时段与参与说明' }), symbol: '🎯',
      };
      default: return {
        eyebrow: t({ en: 'ChivarGo partner workspace', th: 'ระบบจัดการพาร์ตเนอร์ ChivarGo', zh: 'ChivarGo 合作伙伴工作台' }),
        title: t({ en: 'Grow your presence with ChivarGo', th: 'จัดการธุรกิจให้พร้อมต้อนรับนักเดินทาง', zh: '用 ChivarGo 提升商家曝光' }),
        subtitle: t({ en: 'Keep your business profile, services, photos and contact information up to date.', th: 'ดูแลข้อมูลบริการ รูปภาพ และช่องทางติดต่อให้เป็นปัจจุบันในที่เดียว', zh: '集中维护商家资料、服务、图片与联系方式。' }),
        listTitle: t({ en: 'Your business profiles', th: 'สถานประกอบการของคุณ', zh: '您的商家资料' }), profileTab: t({ en: 'Business details', th: 'ข้อมูลสถานประกอบการ', zh: '商家资料' }),
        totalLabel: t({ en: 'Profiles', th: 'โปรไฟล์ทั้งหมด', zh: '资料总数' }), detailLabel: t({ en: 'Services, photos and contact information', th: 'บริการ รูปภาพ และช่องทางติดต่อ', zh: '服务、图片与联系方式' }), symbol: '🏪',
      };
    }
  })();
  const selectedBusinessLabel = initialBusinessType ? t(BUSINESS_TYPE_LABELS[initialBusinessType]) : null;
  const managedCategory = categoryForBusinessType(initialBusinessType);
  const managedShops = (mine.data ?? []).filter((shop) => !managedCategory || shop.category === managedCategory);
  /*
    The workspace is scoped to the category the operator registered, which is the point of
    it. What was missing is any trace of the rest: a shop of another category vanished from
    the list, the counts and the review manager, with no way left to open it. Count them by
    category here so they are at least reachable. The names stay out on purpose - the scoped
    dashboard is still the registered category's.
  */
  const otherShops = managedCategory ? (mine.data ?? []).filter((shop) => shop.category !== managedCategory) : [];
  const otherShopsByCategory = [...otherShops.reduce((groups, shop) => {
    groups.set(shop.category, [...(groups.get(shop.category) ?? []), shop]);
    return groups;
  }, new Map<string, Shop[]>())];
  const publicProfiles = managedShops.filter((shop) => shop.active).length;
  const totalReviews = managedShops.reduce((sum, shop) => sum + shop.reviewCount, 0);
  const leadShop = managedShops[0] ?? null;
  const savedCoverPhoto = images.find((image) => image.kind === 'cover') ?? null;
  const savedDetailPhotos = images.filter((image) => image.kind === 'interior');
  const detailPhotoCount = savedDetailPhotos.length + pendingDetailPhotos.length;
  const profilePreviewSource = pendingCoverPhoto ? { uri: pendingCoverPhoto.uri }
    : savedCoverPhoto ? { uri: shopImageUri(savedCoverPhoto.url) }
      : initialBusinessType === 'restaurant' ? restaurantPreview : null;
  /*
    The same four things every kind of business is asked for, from core. The
    donut below counts eight fields and says 62%; this says which of the four
    that matter is missing and whether travellers can see the place yet, which
    is the question an owner on their first day is actually asking.
  */
  const promoteProfile: PromoteProfile = {
    name: form.name,
    category: form.category,
    description: form.description,
    whereLabel: form.address,
    // A guide has no premises - they meet people - so no address is asked for.
    needsAddress: form.category !== 'ไกด์นำเที่ยว',
    /*
      The pin, separately from the address. Saving is refused without one
      (INVALID_LOCATION), so the checklist has to count it or it sends people
      to a save it knows will fail. `lat`/`lng` are the map's own strings here
      and are empty until somebody places it.
    */
    hasPin: Boolean(lat && lng),
    hasPhoto: form.category === 'ไกด์นำเที่ยว'
      ? Boolean(pendingGuidePhoto || form.guideProfilePhotoUrl)
      : Boolean(pendingCoverPhoto || savedCoverPhoto),
    phone: form.phone,
    lineId: form.lineId,
  };
  const completionFields = [form.name, form.category, form.description, form.address, lat && lng, form.phone, form.email, pendingCoverPhoto || savedCoverPhoto];
  const profileCompletion = Math.round((completionFields.filter(Boolean).length / completionFields.length) * 100);
  const categoryLabel = (category: string) => t({ en: category === 'ไกด์นำเที่ยว' ? 'Tour guide' : category === 'ที่พัก' ? 'Accommodation' : category === 'ร้านอาหาร' ? 'Restaurant' : category === 'ร้านขายของ' ? 'Souvenirs & shopping' : category === 'เช่ารถ' ? 'Car rental' : category === 'เสริมสวย' ? 'Beauty' : category === 'ตัดผม' ? 'Haircut' : 'Other', th: category, zh: category === 'ไกด์นำเที่ยว' ? '导游' : category === 'ที่พัก' ? '住宿' : category === 'ร้านอาหาร' ? '餐厅' : category === 'ร้านขายของ' ? '伴手礼/购物' : category === 'เช่ารถ' ? '租车' : category === 'เสริมสวย' ? '美容' : category === 'ตัดผม' ? '理发' : '其他' });
  const sectionTitle = (en: string, th: string, zh: string) => <Text style={{ color: '#0077B6', fontSize: 15, fontWeight: '800', marginTop: 18, marginBottom: 12 }}>{t({ en, th, zh })}</Text>;
  /*
    Two fields side by side on a wide screen, one above the other on a phone.
    Only side by side do they share the space. Stacked, an equal share is a
    share of the HEIGHT: it cut the open list of areas in half and ran the rest
    under the description box, where Ko Sichang could not be pressed.
  */
  const sideBySide = windowWidth >= 720;
  const pairRow = { flexDirection: sideBySide ? 'row' : 'column', gap: 12 } as const;
  const pairHalf = sideBySide ? { flex: 1 } : undefined;
  const dropdownHeader = (label: string, value: React.ReactNode, key: 'category' | 'area' | 'language', accessibilityValue = typeof value === 'string' ? value : '') => <View style={{ marginBottom: 6 }}><Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{label}</Text><Pressable onPress={() => setOpenDropdown((current) => current === key ? null : key)} accessibilityRole="button" accessibilityState={{ expanded: openDropdown === key }} accessibilityLabel={`${label}: ${accessibilityValue}`} style={[inputStyle, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}><View style={{ flex: 1 }}>{typeof value === 'string' ? <Text style={{ color: '#123B64' }} numberOfLines={1}>{value}</Text> : value}</View><ChevronDown size={18} color={blue} /></Pressable></View>;
  const field = (label: string, key: keyof ShopInput, placeholder = '', multiline = false) => <View style={{ marginBottom: 12 }}><Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{label}</Text><TextInput value={String(form[key] ?? '')} onChangeText={(v) => update(key, v)} placeholder={placeholder} multiline={multiline} style={[inputStyle, multiline && { minHeight: 85, textAlignVertical: 'top' }]} /></View>;

  if (reviewing) return <ShopReviewsManager shops={managedShops} businessName={initialBusinessName ?? operatorCopy.dashboard} onBack={() => setReviewing(false)} />;

  if (!editing && initialBusinessType === 'accommodation') return <AccommodationPartnerDashboard
    shops={managedShops}
    businessName={initialBusinessName ?? ''}
    onEdit={(shopId) => {
      setPendingGuidePhoto(null);
      setPendingCoverPhoto(null);
      setPendingDetailPhotos([]);
      setEditing(shopId);
    }}
    onAdd={openNew}
    onReviews={() => setReviewing(true)}
    onOpenShop={onOpenShop}
    onBack={onBack}
  />;

  return <><ScrollView style={{ flex: 1, backgroundColor: '#EAF7FB' }} contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
    {editing ? <View style={{ width: '100%', maxWidth: 1240, alignSelf: 'center', marginTop: 14, paddingHorizontal: 16 }}><View style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: '#B8DCE8', borderRadius: 22, paddingHorizontal: 18, paddingVertical: 12, flexDirection: windowWidth >= 760 ? 'row' : 'column', alignItems: windowWidth >= 760 ? 'center' : 'stretch', justifyContent: 'space-between', gap: 12, shadowColor: '#123B64', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 }}><Pressable onPress={() => setEditing(null)} accessibilityLabel={t({ en: 'Back', th: 'กลับ', zh: '返回' })} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#E8F6FA', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft color="#087DB8" size={21} /></Pressable><Image source={chivarGoLogo} resizeMode="contain" style={{ width: 112, height: 50 }} /><View style={{ width: 1, height: 34, backgroundColor: '#D5E7ED' }} /><View style={{ flex: 1 }}><Text style={{ color: '#087DB8', fontSize: 11, fontWeight: '800' }}>CHIVARGO · {operatorCopy.dashboard}</Text><Text style={{ color: '#073B77', fontWeight: '900', fontSize: 19, marginTop: 2 }}>{editing === 'new' ? operatorCopy.add : t({ en: 'Edit business information', th: 'แก้ไขข้อมูลสถานประกอบการ', zh: '编辑商家资料' })}</Text></View></View><View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}><Text style={{ color: '#60798A', fontSize: 12 }}>{t({ en: 'Overview / Business details / Edit', th: 'ภาพรวม / ข้อมูลร้าน / แก้ไข', zh: '概览 / 商家资料 / 编辑' })}</Text><View style={{ backgroundColor: form.active ? '#DDF7E8' : '#EEF2F4', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 }}><Text style={{ color: form.active ? '#167346' : '#60798A', fontWeight: '800', fontSize: 12 }}>{form.active ? t({ en: 'Published', th: 'เผยแพร่แล้ว', zh: '已发布' }) : t({ en: 'Hidden', th: 'ซ่อนอยู่', zh: '已隐藏' })}</Text></View></View></View></View> : null}
    <View style={{ width: '100%', maxWidth: 1240, alignSelf: 'center', padding: 16 }}>
      {!editing && initialBusinessType === 'transport' && onOpenBoatDesk ? <BoatDeskDoor onPress={onOpenBoatDesk} /> : null}
      {!editing ? <>
        <View style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: '#B8DCE8', borderRadius: 22, padding: 18, flexDirection: windowWidth >= 820 ? 'row' : 'column', alignItems: windowWidth >= 820 ? 'center' : 'stretch', justifyContent: 'space-between', gap: 16, shadowColor: '#123B64', shadowOpacity: 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 7 } }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}><Image source={chivarGoLogo} resizeMode="contain" style={{ width: 92, height: 48 }} /><View style={{ width: 1, height: 34, backgroundColor: '#D5E7ED' }} /><View style={{ flex: 1 }}><Text style={{ color: '#0077B6', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 }}>CHIVARGO · {workspaceCopy.eyebrow}</Text><Text style={{ color: '#123B64', fontSize: 18, fontWeight: '900', marginTop: 2 }} numberOfLines={1}>{initialBusinessName || leadShop?.name || operatorCopy.dashboard}</Text></View></View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}><View style={{ backgroundColor: '#073B77', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 }}><Text style={{ color: '#fff', fontWeight: '800' }}>{t({ en: 'Overview', th: 'ภาพรวม', zh: '概览' })}</Text></View><Pressable onPress={() => leadShop ? setEditing(leadShop.id) : openNew()} accessibilityRole="button" accessibilityLabel={workspaceCopy.profileTab} style={{ backgroundColor: '#F2F8FB', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 }}><Text style={{ color: '#123B64', fontWeight: '700' }}>{workspaceCopy.profileTab}</Text></Pressable><Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={exitLabel ?? t({ en: 'Back to app', th: 'กลับหน้าหลัก', zh: '返回应用' })} style={{ paddingHorizontal: 12, paddingVertical: 10 }}><Text style={{ color: '#537087', fontWeight: '700' }}>{exitLabel ?? t({ en: 'Back to app', th: 'กลับหน้าหลัก', zh: '返回应用' })}</Text></Pressable></View>
        </View>

        <View style={{ marginTop: 22, backgroundColor: '#DFF4FC', borderWidth: 1, borderColor: '#B4DCEB', borderRadius: 26, overflow: 'hidden', flexDirection: windowWidth >= 820 ? 'row' : 'column', minHeight: windowWidth >= 820 ? 290 : undefined }}>
          <View style={{ flex: 1.08, padding: windowWidth >= 820 ? 34 : 24, justifyContent: 'center' }}><Text style={{ color: '#25709A', fontSize: 12, fontWeight: '800', letterSpacing: 0.7 }}>{workspaceCopy.eyebrow}</Text><Text style={{ color: '#073B77', fontSize: windowWidth >= 820 ? 37 : 29, lineHeight: windowWidth >= 820 ? 46 : 37, fontWeight: '900', marginTop: 18 }}>{workspaceCopy.title}</Text><Text style={{ color: '#456B83', fontSize: 15, lineHeight: 23, marginTop: 14, maxWidth: 560 }}>{workspaceCopy.subtitle}</Text><View style={{ width: 82, height: 3, backgroundColor: '#1388E8', borderRadius: 3, marginTop: 24 }} /></View>
          <View style={{ flex: 1, minHeight: 240, backgroundColor: '#BCE9F2', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{leadShop?.coverUrl ? <Image source={{ uri: shopImageUri(leadShop.coverUrl) }} resizeMode="cover" style={{ width: '100%', height: '100%', minHeight: 240 }} /> : initialBusinessType === 'restaurant' ? <Image source={restaurantPreview} resizeMode="cover" style={{ width: '100%', height: '100%', minHeight: 240 }} /> : <><Text style={{ fontSize: 76 }}>{workspaceCopy.symbol}</Text><Text style={{ color: '#0B6E8A', fontWeight: '800', marginTop: 12, textAlign: 'center', paddingHorizontal: 20 }}>{workspaceCopy.detailLabel}</Text></>}</View>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
          {[{ value: managedShops.length, label: workspaceCopy.totalLabel, accent: '#1688D4', action: undefined }, { value: publicProfiles, label: t({ en: 'Published', th: 'เผยแพร่แล้ว', zh: '已发布' }), accent: '#22A06B', action: undefined }, { value: totalReviews, label: t({ en: 'Traveller reviews', th: 'รีวิวจากนักเดินทาง', zh: '旅客评价' }), accent: '#F4B000', action: () => setReviewing(true) }].map((metric) => <Pressable key={metric.label} disabled={!metric.action} onPress={metric.action} accessibilityRole={metric.action ? 'button' : undefined} accessibilityLabel={metric.action ? t({ en: 'View traveller reviews', th: 'ดูรีวิวจากนักเดินทาง', zh: '查看旅客评价' }) : undefined} style={({ pressed }) => ({ flexGrow: 1, flexBasis: windowWidth >= 700 ? 210 : 135, backgroundColor: pressed ? '#F6FBFD' : '#fff', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: metric.action ? '#B9DCE8' : '#D4E8EF', transform: [{ scale: pressed ? 0.99 : 1 }] })}><View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: metric.accent, marginBottom: 12 }} /><Text style={{ color: '#073B77', fontSize: 28, fontWeight: '900' }}>{metric.value}</Text><Text style={{ color: '#60798A', marginTop: 3 }}>{metric.label}{metric.action ? '  ›' : ''}</Text></Pressable>)}
        </View>

        <View style={{ marginTop: 24, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 24, padding: windowWidth >= 700 ? 24 : 16, borderWidth: 1, borderColor: '#D4E8EF' }}>
          <View style={{ flexDirection: windowWidth >= 620 ? 'row' : 'column', alignItems: windowWidth >= 620 ? 'center' : 'stretch', justifyContent: 'space-between', gap: 12, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: '#DCEAF0' }}><View><Text style={{ color: '#073B77', fontSize: 25, fontWeight: '900' }}>{workspaceCopy.listTitle} · {managedShops.length}</Text><Text style={{ color: '#60798A', marginTop: 4 }}>{workspaceCopy.detailLabel}</Text></View><Pressable onPress={openNew} style={[button, { flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 0, paddingHorizontal: 20 }]}><Plus color="#fff" size={18} /><Text style={{ color: '#fff', fontWeight: '800' }}>{operatorCopy.add}</Text></Pressable></View>
        {mine.loading && !mine.data ? <ActivityIndicator color={blue} /> : null}
        {mine.error ? <Pressable onPress={mine.reload}><Text style={{ color: '#B91C1C' }}>{mine.error} · {t({ en: 'Try again', th: 'ลองใหม่', zh: '重试' })}</Text></Pressable> : null}
        {!mine.loading && managedShops.length === 0 ? <View style={{ paddingVertical: 34, alignItems: 'center' }}><Text style={{ fontSize: 44 }}>{workspaceCopy.symbol}</Text><Text style={{ color: '#64748B', marginTop: 10, textAlign: 'center' }}>{operatorCopy.empty}</Text></View> : null}
        <View style={{ gap: 12, marginTop: managedShops.length ? 16 : 0 }}>{managedShops.map((shop) => <View key={shop.id} style={{ backgroundColor: '#F8FCFE', borderWidth: 1, borderColor: '#CDE3EA', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 82, height: 82, borderRadius: shop.serviceType === 'guide' ? 41 : 14, backgroundColor: '#DFF3F8', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>{shop.serviceType === 'guide' && shop.guideProfilePhotoUrl ? <Image source={{ uri: shopImageUri(shop.guideProfilePhotoUrl) }} style={{ width: 82, height: 82 }} /> : shop.coverUrl ? <Image source={{ uri: shopImageUri(shop.coverUrl) }} style={{ width: 82, height: 82 }} /> : <Store size={38} color={blue} />}</View>
          <View style={{ flex: 1, minWidth: 0 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}><Text style={{ color: '#073B77', fontWeight: '900', fontSize: 17 }} numberOfLines={1}>{shop.name}</Text><View style={{ backgroundColor: shop.active ? '#DDF7E8' : '#EEF2F4', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: shop.active ? '#167346' : '#60798A', fontSize: 11, fontWeight: '800' }}>{t(shop.active ? { en: 'Published', th: 'เผยแพร่แล้ว', zh: '已发布' } : { en: 'Hidden', th: 'ซ่อนอยู่', zh: '已隐藏' })}</Text></View></View><Text style={{ color: '#60798A', marginTop: 5 }} numberOfLines={1}>{t({ en: shop.category === 'ไกด์นำเที่ยว' ? 'Tour guide' : shop.category, th: shop.category, zh: shop.category === 'ไกด์นำเที่ยว' ? '导游' : shop.category })} · {t(AREAS.find((a) => a.key === shop.areaKey)?.name ?? { en: shop.areaKey, th: shop.areaKey, zh: shop.areaKey })}</Text><Text style={{ color: '#60798A', marginTop: 4, fontSize: 12 }}>{t({ en: `${shop.reviewCount} reviews`, th: `${shop.reviewCount} รีวิว`, zh: `${shop.reviewCount} 条评价` })}{shop.openingHours ? ` · ${shop.openingHours}` : ''}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 10 }}><Pressable onPress={() => { setPendingGuidePhoto(null); setPendingCoverPhoto(null); setPendingDetailPhotos([]); setEditing(shop.id); }}><Text style={{ color: blue, fontWeight: '800' }}>{t({ en: 'Manage details', th: 'จัดการข้อมูล', zh: '管理资料' })}</Text></Pressable><Pressable onPress={() => onOpenShop(shop.id)}><Text style={{ color: blue, fontWeight: '800' }}>{t({ en: 'View public profile', th: 'ดูหน้าโปรไฟล์', zh: '查看公开资料' })}</Text></Pressable></View></View>
        </View>)}</View>
        {otherShopsByCategory.length ? <View style={{ marginTop: 16, borderTopWidth: 1, borderTopColor: '#DCEAF0', paddingTop: 14, gap: 8 }}><Text style={{ color: '#60798A', fontSize: 12 }}>{t({ en: 'Also in this account, outside this workspace:', th: 'ในบัญชีนี้ยังมีรายการนอกพื้นที่ทำงานนี้:', zh: '此账户中还有不属于此工作区的项目：' })}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{otherShopsByCategory.map(([category, group]) => <Pressable key={category} onPress={() => onOpenShop(group[0]!.id)} accessibilityRole="button" accessibilityLabel={t({ en: `Open ${category}`, th: `เปิด${category}`, zh: `打开${category}` })} style={{ borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#EEF6FA', borderWidth: 1, borderColor: '#CDE3EA' }}><Text style={{ color: '#123B64', fontWeight: '700', fontSize: 12 }}>{category} · {group.length}</Text></Pressable>)}</View></View> : null}
        </View>
      </> : editing !== 'new' && !mine.data?.some((shop) => shop.id === editing) ? <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 18 }}><Text style={{ color: '#123B64' }}>{mine.loading ? t({ en: 'Loading service…', th: 'กำลังโหลดร้านค้า...', zh: '正在加载服务…' }) : mine.error ?? t({ en: 'This service was not found in your account.', th: 'ไม่พบร้านค้านี้ในบัญชีของคุณ', zh: '您的账户中未找到此服务。' })}</Text><Pressable onPress={mine.reload} style={{ paddingTop: 10 }}><Text style={{ color: blue }}>{t({ en: 'Try again', th: 'ลองใหม่', zh: '重试' })}</Text></Pressable></View> : <View style={{ flexDirection: windowWidth >= 980 ? 'row' : 'column', alignItems: 'flex-start', gap: 16 }}>
        <View style={{ width: windowWidth >= 980 ? 230 : '100%', backgroundColor: '#fff', borderRadius: 22, padding: 18, borderWidth: 1, borderColor: '#CDE3EA', shadowColor: '#123B64', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } }}>
          <Text style={{ color: '#073B77', fontSize: 19, fontWeight: '900', marginBottom: 15 }}>{t({ en: 'Manage business details', th: 'จัดการข้อมูลร้าน', zh: '管理商家资料' })}</Text>
          {[t({ en: 'Basic information', th: 'ข้อมูลพื้นฐาน', zh: '基本信息' }), t({ en: 'Location & contact', th: 'ที่ตั้งและการติดต่อ', zh: '位置与联系' }), t({ en: 'Business photos', th: 'รูปภาพร้าน', zh: '商家图片' }), t({ en: 'Publishing', th: 'การเผยแพร่', zh: '发布设置' })].map((label, index) => <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: index === 0 ? '#DDF4FA' : 'transparent', borderRadius: 13, paddingHorizontal: 10, paddingVertical: 11, marginBottom: 5 }}><View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: index === 0 ? '#00A7A0' : '#fff', borderWidth: 1, borderColor: index === 0 ? '#00A7A0' : '#B8DCE8', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: index === 0 ? '#fff' : '#073B77', fontWeight: '900' }}>{index + 1}</Text></View><Text style={{ color: '#073B77', fontWeight: index === 0 ? '900' : '700', flex: 1 }}>{label}</Text><Text style={{ color: '#7A94A6' }}>›</Text></View>)}
          <View style={{ borderTopWidth: 1, borderTopColor: '#DCEAF0', marginTop: 10, paddingTop: 18, alignItems: 'center' }}><Text style={{ color: '#073B77', fontWeight: '800', textAlign: 'center' }}>{t({ en: 'Profile completeness', th: 'ความสมบูรณ์ของข้อมูลร้าน', zh: '资料完整度' })}</Text><View style={{ width: 112, height: 112, borderRadius: 56, borderWidth: 11, borderColor: profileCompletion >= 75 ? '#00A78E' : '#F4B000', alignItems: 'center', justifyContent: 'center', marginTop: 14, backgroundColor: '#F8FCFE' }}><Text style={{ color: '#073B77', fontSize: 25, fontWeight: '900' }}>{profileCompletion}%</Text></View><Text style={{ color: '#60798A', fontSize: 12, textAlign: 'center', marginTop: 10 }}>{t({ en: 'Complete your profile to help travellers decide.', th: 'กรอกข้อมูลให้ครบ เพื่อช่วยนักท่องเที่ยวตัดสินใจ', zh: '完善资料，帮助旅客做决定。' })}</Text></View>
        </View>
        <View style={{ flex: 1, minWidth: 0, width: windowWidth >= 980 ? undefined : '100%' }}>
          <View style={{ flexDirection: windowWidth >= 1120 ? 'row' : 'column', alignItems: 'flex-start', gap: 16 }}>
            <View style={{ flex: 1, width: windowWidth >= 1120 ? undefined : '100%', backgroundColor: '#fff', borderRadius: 22, padding: windowWidth >= 700 ? 22 : 16, borderWidth: 1, borderColor: '#CDE3EA', shadowColor: '#123B64', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 5 }}><View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: '#DDF4FA', alignItems: 'center', justifyContent: 'center' }}><Store size={22} color="#087DB8" /></View><View style={{ flex: 1 }}><Text style={{ fontSize: 21, fontWeight: '900', color: '#073B77' }}>{t({ en: 'Basic information', th: 'ข้อมูลพื้นฐาน', zh: '基本信息' })}</Text><Text style={{ color: '#60798A', fontSize: 12, marginTop: 2 }}>{t({ en: 'Information travellers will see on your public profile', th: 'ข้อมูลที่นักท่องเที่ยวจะเห็นบนหน้าโปรไฟล์ร้าน', zh: '旅客将在公开资料页看到的信息' })}</Text></View></View>
        <View style={{ marginBottom: 16 }}><PromoteChecklist profile={promoteProfile} state={editing === 'new' ? 'unsaved' : form.active ? 'live' : 'hidden'} /></View>
        {selectedBusinessLabel && editing === 'new' ? <View style={{ marginBottom: 12 }}><Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{t({ en: 'Registered business type', th: 'ประเภทผู้ประกอบการที่เลือก', zh: '注册商家类型' })}</Text><View style={[inputStyle, { backgroundColor: '#E9F6FA', borderColor: '#8CCFDC' }]}><Text style={{ color: '#005D82', fontWeight: '700' }}>{selectedBusinessLabel}</Text></View></View> : <>
          {dropdownHeader(t({ en: 'Service type', th: 'ประเภทบริการ', zh: '服务类型' }), form.category ? categoryLabel(form.category) : t({ en: 'Select service type', th: 'เลือกประเภทบริการ', zh: '选择服务类型' }), 'category')}
          {openDropdown === 'category' ? <View style={{ backgroundColor: '#F0F9FD', borderRadius: 12, marginBottom: 12, overflow: 'hidden' }}>{SHOP_CATEGORIES.map((category) => <Pressable key={category} onPress={() => { setForm((prev) => ({ ...prev, category, serviceType: category === 'ไกด์นำเที่ยว' ? 'guide' : 'business' })); setOpenDropdown(null); }} accessibilityRole="button" style={{ paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#D7EAF0' }}><Text style={{ color: form.category === category ? blue : '#123B64', fontWeight: form.category === category ? '700' : '400' }}>{categoryLabel(category)}{form.category === category ? ' ✓' : ''}</Text></Pressable>)}</View> : null}
        </>}
        {form.category === 'ไกด์นำเที่ยว' ? <View style={{ alignItems: 'center', marginVertical: 12 }}><Pressable onPress={() => void uploadGuidePhoto()} disabled={busy} accessibilityRole="button" accessibilityLabel={t({ en: 'Choose guide profile photo', th: 'เลือกรูปโปรไฟล์ไกด์', zh: '选择导游头像' })} style={{ width: 108, height: 108 }}><View style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: '#E9F6FA', borderWidth: 3, borderColor: '#48CAE4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{pendingGuidePhoto ? <Image source={{ uri: pendingGuidePhoto.uri }} style={{ width: 98, height: 98, borderRadius: 49 }} /> : savedGuidePhoto ? <Image source={savedGuidePhoto} style={{ width: 98, height: 98, borderRadius: 49 }} /> : <UserRound size={48} color={blue} />}</View><View style={{ position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, backgroundColor: blue, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' }}><Camera size={16} color="#fff" /></View></Pressable><Text style={{ color: blue, marginTop: 7 }}>{t({ en: 'Tap to choose a profile photo', th: 'แตะเพื่อเลือกรูปโปรไฟล์', zh: '点击选择头像' })}</Text>{pendingGuidePhoto ? <Pressable onPress={() => setPendingGuidePhoto(null)} style={{ padding: 6 }}><Text style={{ color: '#B91C1C' }}>{t({ en: 'Remove selected photo', th: 'ยกเลิกรูปที่เลือก', zh: '取消所选照片' })}</Text></Pressable> : form.guideProfilePhotoUrl && editing !== 'new' ? <Pressable onPress={() => void removeGuidePhoto()} disabled={busy} style={{ padding: 6 }}><Text style={{ color: '#B91C1C' }}>{t({ en: 'Remove profile photo', th: 'ลบรูปโปรไฟล์', zh: '删除头像' })}</Text></Pressable> : null}</View> : null}
        <View style={pairRow}><View style={pairHalf}>{field(operatorCopy.name, 'name', initialBusinessName ?? t({ en: 'Enter a business name', th: 'กรอกชื่อสถานประกอบการ', zh: '请输入商家名称' }))}</View><View style={pairHalf}>{dropdownHeader(t({ en: 'Service area', th: 'พื้นที่ให้บริการ', zh: '服务区域' }), t(AREAS.find((area) => area.key === form.areaKey)?.name ?? { en: 'Select area', th: 'เลือกพื้นที่', zh: '选择区域' }), 'area')}{openDropdown === 'area' ? <View style={{ backgroundColor: '#F0F9FD', borderRadius: 12, marginBottom: 12, overflow: 'hidden' }}>{AREAS.map((area) => <Pressable key={area.key} onPress={() => { selectArea(area.key); setOpenDropdown(null); }} accessibilityRole="button" style={{ paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#D7EAF0' }}><Text style={{ color: form.areaKey === area.key ? blue : '#123B64', fontWeight: form.areaKey === area.key ? '700' : '400' }}>{t(area.name)}{form.areaKey === area.key ? ' ✓' : ''}</Text></Pressable>)}</View> : null}</View></View>
        {form.category === 'ไกด์นำเที่ยว' ? <>
          {sectionTitle('Expertise & skills', 'ความเชี่ยวชาญและความสามารถ', '专长与技能')}
          <View style={{ marginBottom: 12 }}>{dropdownHeader(t({ en: 'Languages', th: 'ภาษาที่สื่อสารได้', zh: '可用语言' }), form.guideLanguages.length ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ flexDirection: 'row', gap: 3 }}>{form.guideLanguages.slice(0, 4).map((name) => <GuideLanguageFlag key={name} language={name} size={22} />)}</View><Text style={{ color: '#123B64' }} numberOfLines={1}>{form.guideLanguages.map(guideLanguageLabel).join(', ')}</Text></View> : t({ en: 'Select languages', th: 'เลือกภาษา', zh: '选择语言' }), 'language', form.guideLanguages.map(guideLanguageLabel).join(', '))}{openDropdown === 'language' ? <View style={{ backgroundColor: '#F0F9FD', borderRadius: 12, padding: 10 }}><TextInput value={languageQuery} onChangeText={setLanguageQuery} placeholder={t({ en: 'Search language', th: 'ค้นหาภาษา', zh: '搜索语言' })} style={inputStyle} accessibilityLabel={t({ en: 'Search language', th: 'ค้นหาภาษา', zh: '搜索语言' })} /><Text style={{ color: '#64748B', fontSize: 12, marginVertical: 8 }}>{t({ en: 'Select one or more languages', th: 'เลือกได้มากกว่า 1 ภาษา', zh: '可选择一种或多种语言' })}</Text><ScrollView nestedScrollEnabled style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">{visibleLanguages.map((language) => { const selected = form.guideLanguages.includes(language.name); return <Pressable key={language.name} onPress={() => toggleGuideLanguage(language.name)} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10, borderRadius: 10, backgroundColor: selected ? '#D8F0F8' : 'transparent' }}><GuideLanguageFlag language={language.name} size={28} /><Text style={{ color: '#123B64', flex: 1 }}>{guideLanguageLabel(language.name)}</Text><Text style={{ color: blue }}>{selected ? '✓' : ''}</Text></Pressable>; })}{visibleLanguages.length === 0 ? <Text style={{ color: '#64748B', padding: 10 }}>{t({ en: 'No matching language', th: 'ไม่พบภาษาที่ค้นหา', zh: '未找到匹配的语言' })}</Text> : null}</ScrollView><Pressable onPress={() => { setOpenDropdown(null); setLanguageQuery(''); }} style={{ alignSelf: 'flex-end', padding: 10 }}><Text style={{ color: blue, fontWeight: '700' }}>{t({ en: 'Done', th: 'เสร็จสิ้น', zh: '完成' })}</Text></Pressable></View> : null}</View>
          {form.guideLanguages.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 }}>{form.guideLanguages.map((name) => <Pressable key={name} onPress={() => toggleGuideLanguage(name)} accessibilityLabel={t({ en: `Remove ${guideLanguageLabel(name)}`, th: `ลบภาษา ${guideLanguageLabel(name)}`, zh: `移除${guideLanguageLabel(name)}` })} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 18, backgroundColor: '#DDF4FA', paddingHorizontal: 10, paddingVertical: 6 }}><GuideLanguageFlag language={name} size={20} /><Text style={{ color: '#005D82' }}>{guideLanguageLabel(name)} ×</Text></Pressable>)}</View> : null}
          <Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{t({ en: 'Tour style', th: 'ประเภททัวร์/สไตล์การนำเที่ยว', zh: '导览风格' })}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 }}>{GUIDE_TOUR_STYLES.map((style) => { const selected = form.guideTourStyles.includes(style.th); return <Pressable key={style.th} onPress={() => update('guideTourStyles', selected ? form.guideTourStyles.filter((value) => value !== style.th) : [...form.guideTourStyles, style.th])} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} style={{ borderRadius: 18, backgroundColor: selected ? blue : '#E9F6FA', paddingHorizontal: 12, paddingVertical: 8 }}><Text style={{ color: selected ? '#fff' : '#123B64' }}>{selected ? '✓ ' : '+ '}{t(style)}</Text></Pressable>; })}</View>
          <View style={{ marginBottom: 12 }}><Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{t({ en: 'Guide skills', th: 'ความสามารถของไกด์', zh: '导游技能' })}</Text><View style={{ flexDirection: 'row', gap: 8 }}><TextInput value={skillDraft} onChangeText={setSkillDraft} onSubmitEditing={addGuideSkill} returnKeyType="done" placeholder={t({ en: 'Add one skill at a time', th: 'กรอกความสามารถทีละข้อ', zh: '每次添加一项技能' })} style={[inputStyle, { flex: 1 }]} /><Pressable onPress={addGuideSkill} style={{ backgroundColor: blue, borderRadius: 12, paddingHorizontal: 16, justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '700' }}>{t({ en: 'Add', th: 'เพิ่ม', zh: '添加' })}</Text></Pressable></View><View style={{ gap: 6, marginTop: 8 }}>{form.guideSkills.map((skill, index) => <View key={`${skill}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F0F9FD', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}><Text style={{ color: '#123B64', flex: 1 }}>• {skill}</Text><Pressable onPress={() => update('guideSkills', form.guideSkills.filter((_, i) => i !== index))} accessibilityLabel={t({ en: `Remove ${skill}`, th: `ลบ${skill}`, zh: `移除${skill}` })}><Text style={{ color: '#B91C1C', fontSize: 18 }}>×</Text></Pressable></View>)}</View></View>
          {sectionTitle('About the guide', 'เกี่ยวกับไกด์', '关于导游')}
          {field(t({ en: 'Background & experience', th: 'ประวัติและประสบการณ์', zh: '背景与经验' }), 'description', t({ en: 'Tell travellers about your guiding experience', th: 'เล่าประสบการณ์การนำเที่ยวของคุณ', zh: '向旅行者介绍您的带团经验' }), true)}
        </> : <>
          {field(operatorCopy.details, 'description', operatorCopy.detailsHint, true)}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, marginBottom: 12, paddingTop: 18, borderTopWidth: 1, borderTopColor: '#DCEAF0' }}><View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#DDF4FA', alignItems: 'center', justifyContent: 'center' }}><MapPin size={21} color="#087DB8" /></View><View><Text style={{ color: '#073B77', fontSize: 19, fontWeight: '900' }}>{t({ en: 'Location & contact', th: 'ที่ตั้งและการติดต่อ', zh: '位置与联系' })}</Text><Text style={{ color: '#60798A', fontSize: 12, marginTop: 2 }}>{t({ en: 'Help travellers find and contact you easily', th: 'ช่วยให้นักท่องเที่ยวค้นหาและติดต่อร้านได้ง่าย', zh: '帮助旅客轻松找到并联系您' })}</Text></View></View>
          {field(t({ en: 'Address', th: 'ที่อยู่', zh: '地址' }), 'address', t({ en: 'Street, subdistrict, district', th: 'บ้านเลขที่ ถนน ตำบล', zh: '街道、分区、区县' }))}
        </>}
        {form.category !== 'ไกด์นำเที่ยว' ? <><Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{operatorCopy.coordinates}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}><TextInput value={lat} onChangeText={setLat} keyboardType="decimal-pad" placeholder={t({ en: 'Latitude', th: 'ละติจูด', zh: '纬度' })} style={[inputStyle, { flex: 1 }]} /><TextInput value={lng} onChangeText={setLng} keyboardType="decimal-pad" placeholder={t({ en: 'Longitude', th: 'ลองจิจูด', zh: '经度' })} style={[inputStyle, { flex: 1 }]} /></View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Pressable onPress={openCoordinatePicker} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: '#E4F4F8' }}><MapPin size={16} color={blue} /><Text style={{ color: blue, fontWeight: '700' }}>{t({ en: 'Choose on map', th: 'เลือกจากแผนที่', zh: '在地图上选择' })}</Text></Pressable>
          <Pressable onPress={() => { if (here) { setLat(String(here.lat)); setLng(String(here.lng)); } else fail(t({ en: 'Could not get the device location.', th: 'ยังไม่ได้รับตำแหน่งจากอุปกรณ์', zh: '无法获取设备位置。' })); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 10 }}><MapPin size={16} color={blue} /><Text style={{ color: blue }}>{t({ en: 'Use current location', th: 'ใช้ตำแหน่งปัจจุบัน', zh: '使用当前位置' })}</Text></Pressable>
        </View></> : null}
        {sectionTitle('Contact information', 'ช่องทางติดต่อ', '联系方式')}
        {/*
          LINE SITS BESIDE THE PHONE FOR EVERY KIND OF BUSINESS, not only a
          guide. It used to be a guide-only field, which on this island is
          backwards: a rental shop or a homestay answers LINE all day and lets
          the phone ring. Asking a restaurant for an email address and not for
          the handle its customers actually message was asking the wrong
          question politely.
        */}
        <View style={pairRow}><View style={pairHalf}>{field(t({ en: 'Contact phone', th: 'เบอร์ติดต่อ', zh: '联系电话' }), 'phone')}</View><View style={pairHalf}>{field('LINE ID', 'lineId', t({ en: 'LINE ID, or paste your add-friend link', th: 'LINE ID หรือวางลิงก์เพิ่มเพื่อน', zh: 'LINE ID，或粘贴加好友链接' }))}</View></View>
        <Text style={{ color: '#60798A', fontSize: 12, marginTop: -6, marginBottom: 12 }}>{t({ en: 'Phone or LINE - one is enough. Travellers see a button for each one you fill in.', th: 'ใส่เบอร์โทรหรือ LINE อย่างใดอย่างหนึ่งก็พอ นักท่องเที่ยวจะเห็นปุ่มติดต่อตามช่องทางที่กรอก', zh: '电话或 LINE 填一个即可。你填了哪个，旅客就会看到哪个按钮。' })}</Text>
        {field(t({ en: 'Email', th: 'อีเมล', zh: '邮箱' }), 'email')}
        {form.category !== 'ไกด์นำเที่ยว' ? field(operatorCopy.hours, 'openingHours', '09:00-18:00') : null}
        {form.category !== 'ไกด์นำเที่ยว' ? <><Text style={{ color: '#123B64', fontWeight: '700', marginBottom: 6 }}>{operatorCopy.amenities}</Text><TextInput value={amenities} onChangeText={setAmenities} style={inputStyle} placeholder="Wi-Fi" /></> : null}
        <View style={{ marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#D7EAF0' }}>
          <Text style={{ color: '#0077B6', fontSize: 17, fontWeight: '800', marginBottom: 4 }}>{t({ en: 'Business photos', th: 'รูปภาพสถานประกอบการ', zh: '商家图片' })}</Text>
          <Text style={{ color: '#64748B', fontSize: 13, marginBottom: 14 }}>{t({ en: 'Choose one main photo and up to 12 detail photos.', th: 'เลือกรูปหลัก 1 รูป และรูปภาพรายละเอียดได้สูงสุด 12 รูป', zh: '选择 1 张主图和最多 12 张详情图片。' })}</Text>

          <Text style={{ color: '#123B64', fontWeight: '800', marginBottom: 7 }}>{t({ en: 'Main photo', th: 'รูปหลัก', zh: '主图' })}</Text>
          <Pressable onPress={() => void pickShopPhotos('cover')} disabled={busy} accessibilityRole="button" accessibilityLabel={t({ en: 'Choose main photo', th: 'เลือกรูปหลัก', zh: '选择主图' })} style={{ height: 190, borderRadius: 16, overflow: 'hidden', backgroundColor: '#E9F6FA', borderWidth: 1, borderColor: '#9FD4E0', alignItems: 'center', justifyContent: 'center' }}>
            {pendingCoverPhoto ? <Image source={{ uri: pendingCoverPhoto.uri }} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : savedCoverPhoto ? <Image source={{ uri: shopImageUri(savedCoverPhoto.url) }} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : <><Camera size={34} color={blue} /><Text style={{ color: blue, fontWeight: '700', marginTop: 8 }}>{t({ en: 'Tap to choose the main photo', th: 'แตะเพื่อเลือกรูปหลัก', zh: '点击选择主图' })}</Text></>}
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7, marginBottom: 16 }}>
            <Text style={{ color: '#64748B', fontSize: 12, flex: 1 }}>{t({ en: 'Shown first on the business profile and map cards.', th: 'ใช้เป็นภาพแรกบนหน้าโปรไฟล์และการ์ดแผนที่', zh: '显示在商家资料页和地图卡片首位。' })}</Text>
            {pendingCoverPhoto ? <Pressable onPress={() => setPendingCoverPhoto(null)} style={{ padding: 7 }}><Text style={{ color: '#B91C1C', fontWeight: '700' }}>{t({ en: 'Remove', th: 'ลบ', zh: '删除' })}</Text></Pressable> : savedCoverPhoto ? <Pressable onPress={() => void removeImage(savedCoverPhoto.id)} disabled={busy} style={{ padding: 7 }}><Text style={{ color: '#B91C1C', fontWeight: '700' }}>{t({ en: 'Remove', th: 'ลบ', zh: '删除' })}</Text></Pressable> : null}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}><Text style={{ color: '#123B64', fontWeight: '800' }}>{t({ en: 'Detail photos', th: 'รูปภาพรายละเอียด', zh: '详情图片' })}</Text><Text style={{ color: '#64748B', fontSize: 12 }}>{t({ en: `${detailPhotoCount} of 12 photos`, th: `${detailPhotoCount} จาก 12 รูป`, zh: `${detailPhotoCount}/12 张` })}</Text></View>
            <Pressable onPress={() => void pickShopPhotos('interior')} disabled={busy || detailPhotoCount >= 12} accessibilityRole="button" accessibilityLabel={t({ en: 'Add multiple detail photos', th: 'เพิ่มรูปภาพรายละเอียดหลายรูป', zh: '添加多张详情图片' })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: detailPhotoCount >= 12 ? '#B8C9D0' : blue, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 }}><Plus size={17} color="#fff" /><Text style={{ color: '#fff', fontWeight: '800' }}>{t({ en: 'Add photos', th: 'เพิ่มหลายรูป', zh: '添加图片' })}</Text></Pressable>
          </View>
          {detailPhotoCount ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 12 }}>
            {savedDetailPhotos.map((image, index) => <View key={image.id} style={{ width: 126 }}><View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: '#E9F6FA' }}><Image source={{ uri: shopImageUri(image.url) }} resizeMode="cover" style={{ width: 126, height: 94 }} /><View style={{ position: 'absolute', left: 6, top: 6, backgroundColor: 'rgba(0,40,64,0.72)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{index + 1}</Text></View></View><Pressable onPress={() => void removeImage(image.id)} disabled={busy} style={{ paddingVertical: 6 }}><Text style={{ color: '#B91C1C', textAlign: 'center', fontWeight: '700' }}>{t({ en: 'Remove', th: 'ลบรูป', zh: '删除' })}</Text></Pressable></View>)}
            {pendingDetailPhotos.map((asset, index) => <View key={asset.assetId ?? asset.uri} style={{ width: 126 }}><View style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: '#E9F6FA' }}><Image source={{ uri: asset.uri }} resizeMode="cover" style={{ width: 126, height: 94 }} /><View style={{ position: 'absolute', left: 6, top: 6, backgroundColor: 'rgba(0,40,64,0.72)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{savedDetailPhotos.length + index + 1}</Text></View></View><Pressable onPress={() => setPendingDetailPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))} style={{ paddingVertical: 6 }}><Text style={{ color: '#B91C1C', textAlign: 'center', fontWeight: '700' }}>{t({ en: 'Remove', th: 'ลบรูป', zh: '删除' })}</Text></Pressable></View>)}
          </ScrollView> : <Pressable onPress={() => void pickShopPhotos('interior')} disabled={busy} style={{ marginTop: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#8CCFDC', borderRadius: 14, paddingVertical: 22, alignItems: 'center', backgroundColor: '#F4FBFD' }}><Camera size={25} color={blue} /><Text style={{ color: blue, fontWeight: '700', marginTop: 6 }}>{t({ en: 'Choose several photos at once', th: 'เลือกหลายรูปพร้อมกัน', zh: '一次选择多张图片' })}</Text></Pressable>}
        </View>
        <Pressable onPress={() => update('active', !form.active)} style={{ paddingVertical: 14 }}><Text style={{ color: blue }}>{form.active ? t({ en: '☑ Show profile publicly', th: '☑ แสดงโปรไฟล์', zh: '☑ 公开显示资料' }) : t({ en: '□ Hide profile', th: '□ ซ่อนโปรไฟล์', zh: '□ 隐藏资料' })}</Text></Pressable>
        {editing !== 'new' ? <Pressable onPress={() => void remove()} disabled={busy} style={{ padding: 14 }}><Text style={{ color: '#B91C1C', textAlign: 'center' }}>{confirmDelete ? t({ en: 'Confirm deleting this profile and all reviews', th: 'ยืนยันลบร้านค้าและรีวิวทั้งหมด', zh: '确认删除此资料及全部评价' }) : t({ en: 'Delete this profile', th: 'ลบโปรไฟล์นี้', zh: '删除此资料' })}</Text></Pressable> : null}
        {editing !== 'new' ? <ShopRewardsPanel shopId={editing} /> : null}
        {message ? <Text style={{ color: message.ok ? '#15803D' : '#B91C1C', marginTop: 8 }}>{message.text}</Text> : null}
            </View>
            <View style={{ width: windowWidth >= 1120 ? 270 : '100%', backgroundColor: '#fff', borderRadius: 22, padding: 14, borderWidth: 1, borderColor: '#CDE3EA', shadowColor: '#123B64', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}><Image source={chivarGoLogo} resizeMode="contain" style={{ width: 66, height: 36 }} /><View style={{ flex: 1 }}><Text style={{ color: '#A46500', fontWeight: '900', fontSize: 13 }}>{t({ en: 'Public profile preview', th: 'ตัวอย่างหน้าโปรไฟล์ร้าน', zh: '公开资料预览' })}</Text><Text style={{ color: '#7B8E9B', fontSize: 10 }}>{t({ en: 'Updates as you edit', th: 'อัปเดตตามข้อมูลที่กรอก', zh: '随编辑更新' })}</Text></View></View>
              <View style={{ height: 170, borderRadius: 16, overflow: 'hidden', backgroundColor: '#DFF3F8', alignItems: 'center', justifyContent: 'center' }}>{profilePreviewSource ? <Image source={profilePreviewSource} resizeMode="cover" style={{ width: '100%', height: '100%' }} /> : <Text style={{ fontSize: 54 }}>{workspaceCopy.symbol}</Text>}</View>
              <Text style={{ color: '#073B77', fontSize: 24, fontWeight: '900', marginTop: 14 }} numberOfLines={1}>{form.name || t({ en: 'Business name', th: 'ชื่อร้านของคุณ', zh: '商家名称' })}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 }}><Store size={16} color="#F0A000" /><Text style={{ color: '#425F73', fontWeight: '700' }}>{form.category ? categoryLabel(form.category) : selectedBusinessLabel}</Text></View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 }}><MapPin size={16} color="#F0A000" /><Text style={{ color: '#425F73', fontWeight: '700' }}>{t(AREAS.find((area) => area.key === form.areaKey)?.name ?? { en: form.areaKey, th: form.areaKey, zh: form.areaKey })}</Text></View>
              {form.openingHours ? <View style={{ marginTop: 12, backgroundColor: '#EAF7FB', borderRadius: 12, padding: 10 }}><Text style={{ color: '#087DB8', fontWeight: '800', fontSize: 12 }}>{t({ en: 'Service hours', th: 'เวลาให้บริการ', zh: '服务时间' })}</Text><Text style={{ color: '#425F73', marginTop: 3 }}>{form.openingHours}</Text></View> : null}
              <Pressable onPress={() => void pickShopPhotos('cover')} disabled={busy} accessibilityRole="button" accessibilityLabel={t({ en: 'Change preview photo', th: 'เปลี่ยนรูปตัวอย่างโปรไฟล์', zh: '更换预览图片' })} style={{ borderWidth: 1, borderColor: '#8CCFDC', borderRadius: 12, paddingVertical: 10, alignItems: 'center', marginTop: 14 }}><Text style={{ color: '#087DB8', fontWeight: '800' }}>{t({ en: 'Change main photo', th: 'เปลี่ยนรูปหลัก', zh: '更换主图' })}</Text></Pressable>
            </View>
          </View>
        </View>
      </View>}
    </View>
  </ScrollView>{editing ? <View style={{ backgroundColor: 'rgba(255,255,255,0.97)', borderTopWidth: 1, borderTopColor: '#D7EAF0', paddingHorizontal: 16, paddingBottom: 12, paddingTop: 10 }}><View style={{ maxWidth: 1240, width: '100%', alignSelf: 'center', flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}><Pressable onPress={() => setEditing(null)} disabled={busy} style={{ borderWidth: 1, borderColor: '#087DB8', borderRadius: 14, paddingHorizontal: 28, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#087DB8', fontWeight: '800' }}>{t({ en: 'Cancel', th: 'ยกเลิก', zh: '取消' })}</Text></Pressable><Pressable onPress={() => void save()} disabled={busy} accessibilityRole="button" accessibilityLabel={t({ en: 'Save profile', th: 'บันทึกข้อมูลโปรไฟล์', zh: '保存资料' })} style={[button, { width: windowWidth >= 520 ? 240 : undefined, flex: windowWidth < 520 ? 1 : undefined, marginTop: 0, opacity: busy ? 0.6 : 1 }]}><Text style={{ color: '#fff', fontWeight: '800' }}>{busy ? t({ en: 'Saving…', th: 'กำลังบันทึก...', zh: '保存中…' }) : t({ en: 'Save profile', th: 'บันทึกข้อมูล', zh: '保存资料' })}</Text></Pressable></View></View> : null}
  <Modal visible={saveConfirmation !== null} transparent animationType="fade" onRequestClose={() => setSaveConfirmation(null)}>
    <View style={{ flex: 1, backgroundColor: 'rgba(3,28,48,0.56)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View accessibilityRole="alert" style={{ width: '100%', maxWidth: 420, backgroundColor: '#fff', borderRadius: 24, padding: 24, alignItems: 'center', shadowColor: '#001B2E', shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12 }}>
        <View style={{ width: 66, height: 66, borderRadius: 33, backgroundColor: saveConfirmation?.ok ? '#DDF7E8' : '#FFF3D7', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: saveConfirmation?.ok ? '#168553' : '#B87800', fontSize: 34, fontWeight: '900' }}>{saveConfirmation?.ok ? '✓' : '!'}</Text></View>
        <Text style={{ color: '#073B77', fontSize: 23, fontWeight: '900', marginTop: 16, textAlign: 'center' }}>{saveConfirmation?.title}</Text>
        <Text style={{ color: '#5D7485', fontSize: 15, lineHeight: 22, marginTop: 9, textAlign: 'center' }}>{saveConfirmation?.body}</Text>
        <Pressable onPress={() => setSaveConfirmation(null)} accessibilityRole="button" accessibilityLabel={t({ en: 'Close saved message', th: 'ปิดข้อความบันทึกสำเร็จ', zh: '关闭保存提示' })} style={{ width: '100%', backgroundColor: '#087DB8', borderRadius: 14, paddingVertical: 13, alignItems: 'center', marginTop: 22 }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{t({ en: 'Done', th: 'ตกลง', zh: '完成' })}</Text></Pressable>
      </View>
    </View>
  </Modal>
  <Modal visible={pickingCoordinates} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setPickingCoordinates(false)}>
    <View style={{ flex: 1, backgroundColor: '#EAF7FB' }}>
      <SamuiMap
        area={pickerArea}
        places={[]}
        shops={[]}
        onSelect={() => {}}
        height={windowHeight}
        compact={false}
        interactive
        fullScreenControls
        /*
          THE PHOTOGRAPH, NOT THE DRAWING. An operator does not know their
          shop as a coordinate or as a line on a street plan; they know it as
          the building, the roof, the yard beside it. On the imagery they
          find it and point at it. Off the web this prop falls through to the
          flat SVG island, which is already top-down.
        */
        satellite2D
        onPickCoordinate={setPickedCoordinates}
        selectedCoordinate={pickedCoordinates}
      />
      <View style={{ position: 'absolute', top: Platform.OS === 'web' ? 14 : 52, left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={() => setPickingCoordinates(false)} accessibilityRole="button" accessibilityLabel={t({ en: 'Back', th: 'กลับ', zh: '返回' })} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', elevation: 5 }}><ArrowLeft size={23} color={blue} /></Pressable>
        <Text style={{ flex: 1, color: '#123B64', fontWeight: '800', fontSize: 16, backgroundColor: 'rgba(255,255,255,0.94)', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18 }}>{t({ en: 'Tap the map to choose a location', th: 'แตะแผนที่เพื่อเลือกตำแหน่งร้าน', zh: '点击地图选择店铺位置' })}</Text>
      </View>
      <View style={{ position: 'absolute', left: 14, right: 14, bottom: 14, backgroundColor: '#fff', borderRadius: 20, padding: 16, elevation: 8, shadowColor: '#123B64', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }}>
        <Text style={{ color: '#123B64', fontWeight: '700' }}>{pickedCoordinates ? `${pickedCoordinates.lat.toFixed(6)}, ${pickedCoordinates.lng.toFixed(6)}` : t({ en: 'No location selected', th: 'ยังไม่ได้เลือกตำแหน่ง', zh: '尚未选择位置' })}</Text>
        <Pressable onPress={acceptPickedCoordinates} disabled={!pickedCoordinates} style={{ backgroundColor: pickedCoordinates ? blue : '#9CBAC7', borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 12 }}><Text style={{ color: '#fff', fontWeight: '800' }}>{t({ en: 'Use this location', th: 'ใช้ตำแหน่งนี้', zh: '使用此位置' })}</Text></Pressable>
      </View>
    </View>
  </Modal>
  {cropping ? (
    <PhotoCropper
      uri={cropping.uri}
      onCancel={() => setCropping(null)}
      onDone={(croppedUri) => {
        // The cropper hands back an object URL. The upload path already
        // turns a web URI into a blob, so it needs nothing else - and the
        // result is a square, which is what the avatar was always drawn as.
        setPendingGuidePhoto({ ...cropping, uri: croppedUri, mimeType: 'image/jpeg' });
        setCropping(null);
      }}
    />
  ) : null}</>;
}

/** The door from the shop desk to the boat desk, for a business that runs a boat. */
function BoatDeskDoor({ onPress }: { onPress: () => void }) {
  const words = t({ en: 'My boat: register it, see bookings, confirm tickets', th: 'เรือของฉัน: ลงทะเบียนเรือ ดูการจอง ยืนยันตั๋ว', zh: '我的船：登记、查看预订、确认船票' });
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={words} style={({ pressed }) => ({ marginBottom: 14, backgroundColor: pressed ? '#DDF1F7' : '#fff', borderWidth: 1, borderColor: '#0077B6', borderRadius: 22, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 })}>
    <Ship size={26} color="#0077B6" />
    <Text style={{ flex: 1, color: '#073B77', fontSize: 16, fontWeight: '800' }}>{words}</Text>
    <ChevronRight size={22} color="#0077B6" />
  </Pressable>;
}
