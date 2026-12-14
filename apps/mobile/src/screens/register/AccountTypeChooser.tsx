/**
 * Traveller or business, chosen once and never again.
 *
 * This is the most consequential control on the screen and the easiest to
 * miss: the two account types have different features, and the notice above
 * the tabs says plainly that they cannot be switched later. Somebody who
 * picks wrong here finds out weeks afterwards, with data behind the wrong
 * account.
 *
 * The two tabs were written out twice in the screen, thirty-five lines each,
 * identical but for the icon and the words. They are one list now, so the
 * selected styling, the `radio` role and the `selected` state cannot be right
 * on one tab and wrong on the other.
 */

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Compass, Store } from 'lucide-react-native';

import type { Localised } from '@chivago/core';
import { color } from '../../theme/index.ts';
import { t } from '../../i18n/locale.ts';
import type { AccountType } from './form.ts';
import { styles } from './styles.ts';

interface Choice {
  type: AccountType;
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  label: Localised;
  /** Spoken aloud; fuller than the label, which has a tab's worth of room. */
  spoken: Localised;
  /** Shown under the tabs once chosen, so the consequence is visible. */
  hint: Localised;
}

const CHOICES: readonly Choice[] = [
  {
    type: 'traveller',
    icon: Compass,
    label: { en: 'Traveller', th: 'นักท่องเที่ยว', zh: '旅行者' },
    spoken: { en: 'Traveller', th: 'นักท่องเที่ยว คนเข้ามาเที่ยว', zh: '旅行者' },
    hint: { en: 'Explore, join community activities, track your trips, and earn wellness points.', th: 'สัมผัสการเดินทาง กิจกรรมชุมชน บันทึกการเดินทาง และรับคะแนนสุขภาพ', zh: '探索海岛、参与社区活动、记录您的行程，并赚取健康积分。' },
  },
  {
    type: 'operator',
    icon: Store,
    label: { en: 'Business operator', th: 'ผู้ประกอบการ', zh: '商家' },
    spoken: { en: 'Business operator', th: 'ผู้ประกอบการ ร้านค้า ที่พัก ทัวร์', zh: '商家' },
    hint: { en: 'For accommodation, restaurants, car rental, tours, and other island services.', th: 'สำหรับเจ้าของที่พัก ร้านอาหาร รถเช่า เรือนำเที่ยว หรือบริการบนเกาะ', zh: '适用于住宿、餐厅、租车、旅游团以及其他岛上服务。' },
  },
];

export interface AccountTypeChooserProps {
  value: AccountType;
  onChange: (next: AccountType) => void;
  isSmallMobile?: boolean;
}

export function AccountTypeChooser({
  value, onChange, isSmallMobile = false,
}: AccountTypeChooserProps) {
  const chosen = CHOICES.find((choice) => choice.type === value) ?? CHOICES[0];

  return (
    <View style={styles.roleSelectorContainer}>
      <View style={styles.roleNotice}>
        <Text style={styles.roleNoticeTitle}>
          {t({ en: 'Choose your account type', th: 'เลือกประเภทบัญชีของคุณ', zh: '选择您的账户类型' })}
        </Text>
        <Text style={styles.roleNoticeBody}>
          {t({ en: 'Traveller and business accounts have different features and cannot be switched later.', th: 'บัญชีนักท่องเที่ยวและผู้ประกอบการมีฟังก์ชันและหน้าตาการใช้งานแยกจากกันอย่างสิ้นเชิง และไม่สามารถสลับเปลี่ยนประเภทได้ในภายหลัง', zh: '旅行者账户与商家账户的功能不同，注册之后无法再切换类型。' })}
        </Text>
      </View>

      <Text style={styles.roleSectionLabel}>
        {t({ en: 'Register as', th: 'ลงทะเบียนในฐานะ', zh: '注册身份' })}
      </Text>

      <View style={styles.roleTabs} accessibilityRole="radiogroup">
        {CHOICES.map(({ type, icon: Icon, label, spoken }) => {
          const active = value === type;
          return (
            <Pressable
              key={type}
              onPress={() => onChange(type)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t(spoken)}
              style={[
                styles.roleTab,
                isSmallMobile && styles.roleTabSmall,
                active && styles.roleTabActive,
              ]}
            >
              <Icon
                size={isSmallMobile ? 16 : 18}
                color={active ? color.brand : color.neutral600}
                strokeWidth={active ? 2.4 : 2}
              />
              <Text
                style={[
                  styles.roleTabText,
                  isSmallMobile && styles.roleTabTextSmall,
                  active && styles.roleTabTextActive,
                ]}
              >
                {t(label)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.roleHintText}>{t(chosen.hint)}</Text>
    </View>
  );
}
