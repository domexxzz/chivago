import type { OperatorBusinessType } from '../api/client.ts';

/** The public profile category created from the operator's registration choice. */
export const BUSINESS_CATEGORY: Record<OperatorBusinessType, string> = {
  accommodation: 'ที่พัก',
  restaurant: 'ร้านอาหาร',
  tour: 'ไกด์นำเที่ยว',
  transport: 'เช่ารถ',
  retail: 'ร้านขายของ',
  activity: 'อื่นๆ',
  other: 'อื่นๆ',
};

export const categoryForBusinessType = (businessType?: OperatorBusinessType | null): string =>
  businessType ? BUSINESS_CATEGORY[businessType] : '';
