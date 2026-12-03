/**
 * The keepsake band at the foot of Home, the one stretch of the screen about
 * the traveller rather than the island: the companions card, then the two
 * purses, the passport and the companions as figures.
 */

import { Image, Pressable, View } from 'react-native';
import { mascotBeachUri } from '../../api/photos.ts';
import { ChevronRight } from 'lucide-react-native';
import { passportProgress, strings } from '@chivago/core';
import { color, gutter, platformShadow, radius, shadow } from '../../theme/index.ts';
import { Body, Heading, Label } from '../../components/Type.tsx';
import { t } from '../../i18n/locale.ts';
import { formatInteger } from '../../i18n/format.ts';
import { type Async } from './summary.ts';
import { SectionHead } from './sections.tsx';

/**
 * Meet your Island Companions hero card:
 * the companions on the beach, and the way into the 77-province field guide.
 *
 * NO ISLAND IN THE TITLE. The Thai line read "เกาะสมุย" while the English
 * beside it named no island at all, so the card disagreed with itself in two
 * languages and named the wrong island in every area but the first pilot. The
 * guide behind the card holds all 77 provinces; that is what the card can
 * honestly promise, and it needs no island to say it.
 */
export function MascotHeroCard({
  now, onOpen,
}: {
  now: Date;
  onOpen: () => void;
}) {
  return (
    <View style={{ paddingTop: 20, paddingHorizontal: gutter }}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${t({ en: 'Meet your Island Companions', th: 'แก๊งเพื่อนร่วมทาง', zh: '认识你的岛屿伙伴' })}. ${t({ en: 'Open Field Guide', th: 'เปิดสมุดบันทึกมาสคอต', zh: '打开伙伴图鉴' })}`}
        style={[
          shadow.card,
          {
            backgroundColor: color.surface,
            borderRadius: radius.md,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: color.neutral300,
          },
        ]}
      >
        <View style={{ position: 'relative' }}>
          <Image
            source={{ uri: mascotBeachUri(now) }}
            style={{ width: '100%', aspectRatio: 16 / 10 }}
            resizeMode="cover"
            accessibilityLabel={t(strings.common.companionsAlt)}
          />
          {/* The time-of-day chip went with the second illustration (docs in
              api/photos.ts). One picture has no hour to announce. */}
        </View>

        <View style={{ padding: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Label size={9} tracking={0.12} colour={color.brand}>
                {t({ en: 'ISLAND COMPANIONS', th: 'แก๊งเพื่อนร่วมทาง', zh: '岛屿伙伴' })}
              </Label>
              <Heading size={15} tracking={-0.3} style={{ marginTop: 2 }}>
                {t({ en: 'Meet your Island Companions', th: 'แก๊งเพื่อนร่วมทาง', zh: '认识你的岛屿伙伴' })}
              </Heading>
              <Body size={13} colour={color.neutral700} style={{ marginTop: 4 }}>
                {t({
                  en: 'Explore local habitats, collect provincial passport stamps, and hatch companions.',
                  th: 'ออกสำรวจถิ่นที่อยู่ สะสมตราประทับพาสปอร์ต และฟักไข่เพื่อนร่วมทางจากการเดินทางจริง',
                  zh: '探索本地的栖息地，收集各府的护照印章，孵出属于你的伙伴。',
                })}
              </Body>
            </View>
            <ChevronRight size={18} color={color.neutral500} strokeWidth={2.2} />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

export function Carrying({
  wallet, passport, companions, onOpenWallet, onOpenPassport,
}: {
  wallet: Async<{ balances: { green: number; trip: number } }>;
  passport: Async<{ visited: string[] }>;
  companions: Async<{ summary: { found: number; total: number; grown: number } }>;
  onOpenWallet: () => void;
  onOpenPassport: () => void;
}) {
  const green = wallet.data?.balances.green ?? null;
  const trip = wallet.data?.balances.trip ?? null;
  const stamps = passport.data ? passportProgress(passport.data.visited) : null;
  const found = companions.data?.summary ?? null;

  return (
    <View style={{ paddingTop: 22 }}>
      <SectionHead en="What you’re carrying" th="สิ่งที่คุณสะสมไว้" zh="你随身带着的" />

      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: gutter }}>
        {/*
          The two purses side by side and coloured apart, because this is the
          screen where somebody first learns there are two of them. Green is
          host-verified, gold is self-verified, and the labels say which.
        */}
        <Figure value={green === null ? '—' : formatInteger(green)} unit="G" en="Green · verified" th="ตรวจแล้ว" zh="绿色 · 已验证" tone={color.accent700} onPress={onOpenWallet} />
        <Figure value={trip === null ? '—' : formatInteger(trip)} unit="T" en="Trip · self" th="บันทึกเอง" zh="旅行 · 自行记录" tone={color.goldDeep} onPress={onOpenWallet} />
      </View>

      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: gutter, marginTop: 10 }}>
        <Figure value={stamps === null ? '—' : String(stamps.visited)} unit={stamps === null ? '' : `/ ${stamps.total}`} en="Provinces" th="จังหวัด" zh="府" tone={color.brand} onPress={onOpenPassport} />
        <Figure value={found === null ? '—' : String(found.found)} unit={found === null ? '' : `/ ${found.total}`} en="Companions" th="เพื่อนร่วมทาง" zh="伙伴" tone={color.brand} onPress={onOpenWallet} />
      </View>

      {wallet.error || passport.error || companions.error ? (
        <Label size={9} tracking={0.04} colour={color.neutral600} style={{ paddingHorizontal: gutter, marginTop: 8, textTransform: 'none' }}>
          {t({
            en: 'Some figures could not be loaded and are shown as —, not as zero.',
            th: 'ตัวเลขบางส่วนโหลดไม่สำเร็จ จึงแสดงเป็น — ไม่ใช่ศูนย์',
            zh: '部分数字没有加载成功，所以显示为 —，而不是零。',
          })}
        </Label>
      ) : null}
    </View>
  );
}

/** One figure in a tappable card. `—` when unknown, which is not the same as 0. */
function Figure({
  value, unit, en, th, zh, tone, onPress,
}: {
  value: string; unit: string; en: string; th: string; zh?: string; tone: string; onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${en}, ${value} ${unit}`}
      style={[
        shadow.card,
        {
          flex: 1,
          minHeight: 48,
          padding: 16,
          backgroundColor: color.surface,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: 'rgba(14, 165, 233, 0.16)',
          ...platformShadow('0 2px 6px rgba(2, 132, 199, 0.06)', { shadowColor: color.brand, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 1 }),
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <Heading size={24} colour={tone}>{value}</Heading>
        {unit ? <Label size={10} tracking={0.08} colour={color.neutral600}>{unit}</Label> : null}
      </View>
      <Label size={9} tracking={0.08} colour={color.neutral700} style={{ marginTop: 4 }}>{t({ en, th, zh })}</Label>
    </Pressable>
  );
}
