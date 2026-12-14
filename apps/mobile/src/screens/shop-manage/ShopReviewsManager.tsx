import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { api } from '../../api/client.ts';
import type { Shop, ShopReview } from '../../api/shops.ts';
import { t } from '../../i18n/locale.ts';
import { button, inputStyle } from './styles.ts';

/*
  Reading and answering traveller reviews. Split out of ShopManageScreen.tsx with the
  accommodation dashboard, for the same reason.
*/
export function ShopReviewsManager({ shops, businessName, onBack }: { shops: Shop[]; businessName: string; onBack: () => void }) {
  const [selectedShopId, setSelectedShopId] = React.useState(shops[0]?.id ?? null);
  const [reviews, setReviews] = React.useState<ShopReview[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [replying, setReplying] = React.useState<string | null>(null);
  const [reporting, setReporting] = React.useState<string | null>(null);
  const [replyDraft, setReplyDraft] = React.useState<Record<string, string>>({});
  const [reportDraft, setReportDraft] = React.useState<Record<string, string>>({});
  const [reported, setReported] = React.useState<Set<string>>(new Set());
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const selectedShop = shops.find((shop) => shop.id === selectedShopId) ?? shops[0] ?? null;

  const loadReviews = React.useCallback(async () => {
    if (!selectedShopId) { setReviews([]); setLoading(false); return; }
    setLoading(true); setError(null);
    const result = await api.shopReviews(selectedShopId);
    if (result.ok) setReviews(result.data.reviews);
    else setError(result.error);
    setLoading(false);
  }, [selectedShopId]);
  React.useEffect(() => { void loadReviews(); }, [loadReviews]);

  // A shop with no reviews has no score. This used to average three invented rows, so
  // every shop without reviews showed 4.7 in the header - and the notice saying the rows
  // were samples sat below that number, not on it. `reviews.length === 0` was also true
  // while the request was in flight and after it failed, so a failed load showed the
  // error banner and the invented reviews together.
  const average = reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1) : '—';
  const noReviewsYet = !loading && !error && reviews.length === 0;
  const replyToReview = async (review: ShopReview) => {
    const value = replyDraft[review.id]?.trim();
    // No shop selected means there is nothing to reply to. The old code read that as
    // sample mode and answered "Sample reply saved", so a reply that never left the
    // device looked to the operator like a published one.
    if (!value || !selectedShopId) return;
    setBusyId(review.id); setNotice(null);
    const result = await api.replyShopReview(selectedShopId, review.id, value);
    if (result.ok) { await loadReviews(); setReplying(null); setNotice(t({ en: 'Reply published.', th: 'เผยแพร่คำตอบแล้ว', zh: '回复已发布。' })); }
    else setError(result.error);
    setBusyId(null);
  };
  const reportReview = async (review: ShopReview) => {
    const value = reportDraft[review.id]?.trim();
    if (!value || value.length < 3 || !selectedShopId) return;
    setBusyId(review.id); setNotice(null);
    const result = await api.reportShopReview(selectedShopId, review.id, value);
    if (result.ok) { setReported((current) => new Set(current).add(review.id)); setReporting(null); setNotice(t({ en: 'Report sent to the review team.', th: 'ส่งรายงานให้ทีมตรวจสอบแล้ว', zh: '举报已提交审核。' })); }
    else setError(result.error);
    setBusyId(null);
  };

  return <ScrollView style={{ flex: 1, backgroundColor: '#EAF7FB' }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
    <View style={{ width: '100%', maxWidth: 1180, alignSelf: 'center', padding: 16 }}>
      <View style={{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: '#B8DCE8', padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }}><Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t({ en: 'Back to dashboard', th: 'กลับไปหน้าภาพรวม', zh: '返回概览' })} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#E7F5FA', alignItems: 'center', justifyContent: 'center' }}><ArrowLeft size={22} color="#087DB8" /></Pressable><View style={{ flex: 1 }}><Text style={{ color: '#087DB8', fontSize: 11, fontWeight: '800' }}>CHIVARGO · {t({ en: 'PARTNER REVIEWS', th: 'ระบบรีวิวสำหรับพาร์ตเนอร์', zh: '合作伙伴评价' })}</Text><Text style={{ color: '#073B77', fontSize: 21, fontWeight: '900', marginTop: 2 }}>{t({ en: 'Review management', th: 'จัดการรีวิวจากนักเดินทาง', zh: '旅客评价管理' })}</Text></View></View>

      <View style={{ marginTop: 18, backgroundColor: '#073B77', borderRadius: 24, padding: 24, flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}><View style={{ flex: 1, minWidth: 240 }}><Text style={{ color: '#91D9F2', fontWeight: '800' }}>{selectedShop?.name ?? businessName}</Text><Text style={{ color: '#fff', fontSize: 28, fontWeight: '900', marginTop: 7 }}>{t({ en: 'Listen, reply and improve', th: 'รับฟัง ตอบกลับ และพัฒนาบริการ', zh: '倾听、回复并改进' })}</Text><Text style={{ color: '#C9E6F1', lineHeight: 21, marginTop: 8 }}>{t({ en: 'You can reply or report an inappropriate review. Only the review team can remove a review.', th: 'ผู้ประกอบการตอบกลับหรือรายงานรีวิวที่ไม่เหมาะสมได้ การลบรีวิวทำได้โดยทีมตรวจสอบเท่านั้น', zh: '商家可以回复或举报不当评价，只有审核团队可以删除评价。' })}</Text></View><View style={{ flexDirection: 'row', gap: 12 }}><View style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 18, padding: 16, minWidth: 112 }}><Text style={{ color: '#fff', fontSize: 29, fontWeight: '900' }}>{reviews.length}</Text><Text style={{ color: '#C9E6F1' }}>{t({ en: 'Reviews', th: 'รีวิว', zh: '评价' })}</Text></View><View style={{ backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 18, padding: 16, minWidth: 112 }}><Text style={{ color: '#FFD166', fontSize: 29, fontWeight: '900' }}>{average}</Text><Text style={{ color: '#C9E6F1' }}>{t({ en: 'Average', th: 'คะแนนเฉลี่ย', zh: '平均分' })}</Text></View></View></View>

      {shops.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 14 }}>{shops.map((shop) => <Pressable key={shop.id} onPress={() => setSelectedShopId(shop.id)} style={{ backgroundColor: selectedShopId === shop.id ? '#087DB8' : '#fff', borderRadius: 18, paddingHorizontal: 15, paddingVertical: 9, borderWidth: 1, borderColor: '#B8DCE8' }}><Text style={{ color: selectedShopId === shop.id ? '#fff' : '#123B64', fontWeight: '700' }}>{shop.name}</Text></Pressable>)}</ScrollView> : null}
      {noReviewsYet ? <View style={{ marginTop: 14, backgroundColor: '#F4FBFD', borderWidth: 1, borderColor: '#B8DCE8', borderRadius: 16, padding: 16 }}><Text style={{ color: '#123B64', fontWeight: '800' }}>{t({ en: 'No reviews yet', th: 'ยังไม่มีรีวิวจากนักเดินทาง', zh: '还没有评价' })}</Text><Text style={{ color: '#5B7488', marginTop: 4, fontSize: 13, lineHeight: 20 }}>{t({ en: 'Reviews from travellers appear here once they visit. Nothing stands in for them in the meantime.', th: 'รีวิวจะขึ้นที่นี่เมื่อมีนักเดินทางมาเยี่ยมร้าน ระหว่างนี้หน้าจอจะไม่แสดงตัวอย่างแทน', zh: '旅客到访后评价会显示在这里，在此之前不会用示例代替。' })}</Text></View> : null}
      {notice ? <Text style={{ color: '#15803D', fontWeight: '700', marginTop: 14 }}>{notice}</Text> : null}
      {error ? <View style={{ marginTop: 14 }}><Text style={{ color: '#B91C1C' }}>{error}</Text><Pressable onPress={() => void loadReviews()} style={{ paddingVertical: 8 }}><Text style={{ color: '#087DB8', fontWeight: '700' }}>{t({ en: 'Try again', th: 'ลองใหม่', zh: '重试' })}</Text></Pressable></View> : null}
      {loading ? <ActivityIndicator color="#087DB8" style={{ marginTop: 24 }} /> : <View style={{ gap: 14, marginTop: 16 }}>{reviews.map((review) => <View key={review.id} style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: '#CDE3EA', padding: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}><View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#DFF3F8', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#087DB8', fontWeight: '900', fontSize: 17 }}>{review.author.trim().slice(0, 1).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={{ color: '#073B77', fontWeight: '900', fontSize: 16 }}>{review.author}</Text><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 }}><Text style={{ color: '#F4B000', letterSpacing: 1 }}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</Text><Text style={{ color: '#7B8E9B', fontSize: 12 }}>{new Date(review.createdAt).toLocaleDateString('th-TH')}</Text></View></View></View>
        <Text style={{ color: '#304F64', fontSize: 15, lineHeight: 23, marginTop: 13 }}>{review.body}</Text>
        {review.ownerReply ? <View style={{ marginTop: 14, backgroundColor: '#EAF7FB', borderLeftWidth: 4, borderLeftColor: '#087DB8', borderRadius: 12, padding: 13 }}><Text style={{ color: '#087DB8', fontWeight: '800' }}>{t({ en: 'Reply from the business', th: 'คำตอบจากร้าน', zh: '商家回复' })}</Text><Text style={{ color: '#3E5E72', marginTop: 5, lineHeight: 20 }}>{review.ownerReply}</Text></View> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 13 }}><Pressable onPress={() => { setReplying(replying === review.id ? null : review.id); setReporting(null); }} accessibilityRole="button" accessibilityLabel={t({ en: `Reply to ${review.author}`, th: `ตอบรีวิวของ ${review.author}`, zh: `回复 ${review.author}` })}><Text style={{ color: '#087DB8', fontWeight: '800' }}>{review.ownerReply ? t({ en: 'Edit reply', th: 'แก้ไขคำตอบ', zh: '编辑回复' }) : t({ en: 'Reply', th: 'ตอบรีวิว', zh: '回复' })}</Text></Pressable><Pressable disabled={reported.has(review.id)} onPress={() => { setReporting(reporting === review.id ? null : review.id); setReplying(null); }} accessibilityRole="button" accessibilityLabel={t({ en: `Report review by ${review.author}`, th: `รายงานรีวิวของ ${review.author}`, zh: `举报 ${review.author} 的评价` })}><Text style={{ color: reported.has(review.id) ? '#8899A4' : '#A45C00', fontWeight: '700' }}>{reported.has(review.id) ? t({ en: 'Reported', th: 'รายงานแล้ว', zh: '已举报' }) : t({ en: 'Report', th: 'รายงานรีวิว', zh: '举报' })}</Text></Pressable></View>
        {replying === review.id ? <View style={{ marginTop: 12 }}><TextInput accessibilityLabel={t({ en: `Reply text for ${review.author}`, th: `คำตอบถึง ${review.author}`, zh: `回复 ${review.author} 的内容` })} value={replyDraft[review.id] ?? review.ownerReply ?? ''} onChangeText={(value) => setReplyDraft((current) => ({ ...current, [review.id]: value }))} placeholder={t({ en: 'Write a polite and helpful reply', th: 'เขียนคำตอบที่สุภาพและเป็นประโยชน์', zh: '写下礼貌且有帮助的回复' })} multiline style={[inputStyle, { minHeight: 80, textAlignVertical: 'top' }]} /><Pressable disabled={busyId === review.id || !(replyDraft[review.id] ?? review.ownerReply ?? '').trim()} onPress={() => void replyToReview(review)} accessibilityRole="button" accessibilityLabel={t({ en: `Publish reply to ${review.author}`, th: `เผยแพร่คำตอบถึง ${review.author}`, zh: `发布给 ${review.author} 的回复` })} style={[button, { marginTop: 8, opacity: busyId === review.id ? 0.55 : 1 }]}><Text style={{ color: '#fff', fontWeight: '800' }}>{t({ en: 'Publish reply', th: 'เผยแพร่คำตอบ', zh: '发布回复' })}</Text></Pressable></View> : null}
        {reporting === review.id ? <View style={{ marginTop: 12, backgroundColor: '#FFF9ED', borderRadius: 14, padding: 12 }}><Text style={{ color: '#704100', fontWeight: '800', marginBottom: 7 }}>{t({ en: 'Why is this review inappropriate?', th: 'เหตุผลที่รีวิวนี้ไม่เหมาะสม', zh: '该评价为何不当？' })}</Text><TextInput accessibilityLabel={t({ en: `Report reason for ${review.author}`, th: `เหตุผลรายงานรีวิวของ ${review.author}`, zh: `举报 ${review.author} 的原因` })} value={reportDraft[review.id] ?? ''} onChangeText={(value) => setReportDraft((current) => ({ ...current, [review.id]: value }))} placeholder={t({ en: 'Spam, abusive language, unrelated content…', th: 'เช่น สแปม คำไม่สุภาพ หรือเนื้อหาไม่เกี่ยวข้อง', zh: '例如垃圾内容、辱骂或无关内容' })} style={inputStyle} /><Pressable disabled={busyId === review.id || (reportDraft[review.id]?.trim().length ?? 0) < 3} onPress={() => void reportReview(review)} accessibilityRole="button" accessibilityLabel={t({ en: `Submit report for ${review.author}`, th: `ส่งรายงานรีวิวของ ${review.author}`, zh: `提交对 ${review.author} 的举报` })} style={[button, { backgroundColor: '#A45C00', marginTop: 8, opacity: (reportDraft[review.id]?.trim().length ?? 0) < 3 ? 0.5 : 1 }]}><Text style={{ color: '#fff', fontWeight: '800' }}>{t({ en: 'Send to review team', th: 'ส่งให้ทีมตรวจสอบ', zh: '提交审核' })}</Text></Pressable></View> : null}
      </View>)}</View>}
    </View>
  </ScrollView>;
}
