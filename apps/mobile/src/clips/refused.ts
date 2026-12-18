/** Why a chosen clip cannot go up, said where it was chosen and again in the corner if it stops on the way. */

import { t } from '../i18n/locale.ts';

export const REFUSED = {
  unopened: () => t({ en: 'That file could not be opened. Choose another.', th: 'เปิดไฟล์นี้ไม่ได้ ลองเลือกไฟล์อื่น', zh: '无法打开该文件，请选择其他文件。' }),
  failed: () => t({ en: 'This clip could not be made smaller. Try once more, or choose another.', th: 'ย่อคลิปนี้ไม่สำเร็จ ลองอีกครั้งหรือเลือกคลิปอื่น', zh: '压缩失败，请重试或选择其他短片。' }),
  long: () => t({ en: 'This browser cannot cut clips. Choose one of a minute or less.', th: 'เบราว์เซอร์นี้ตัดคลิปไม่ได้ เลือกคลิปที่ยาวไม่เกิน 1 นาที', zh: '此浏览器无法剪辑，请选择一分钟以内的短片。' }),
  large: () => t({ en: 'This file is over 25 MB and cannot be made smaller here. Choose a smaller one.', th: 'ไฟล์นี้ใหญ่เกิน 25 MB และเครื่องนี้ย่อให้ไม่ได้ เลือกไฟล์ที่เล็กกว่านี้', zh: '文件超过 25 MB，此设备无法压缩，请选择更小的文件。' }),
};
