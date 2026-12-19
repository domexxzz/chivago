/**
 * The phone saying when to set off for the boat back.
 *
 * Local only, like room-alerts.ts: scheduled on the device and never sent
 * through a server. A web page cannot do this once it is closed, so there it
 * answers false and the screen gives the time to set an alarm for instead.
 */

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { HEADS_UP_MIN, backReminders, type BackPlan } from '@chivago/core';
import { t } from '../i18n/locale.ts';

const ABOUT = ['ready', 'go'] as const;
const alertId = (about: (typeof ABOUT)[number]): string => `boat-back-${about}`;

/** Whether this kind of phone can be asked at all. */
export const canRemind = (): boolean => Platform.OS !== 'web';

const words = (plan: BackPlan, pier: string, about: (typeof ABOUT)[number]) => {
  const boat = plan.sailing.at;
  return {
    title: about === 'ready'
      ? t({ en: `Leave in ${HEADS_UP_MIN} minutes`, th: `อีก ${HEADS_UP_MIN} นาทีต้องออก`, zh: `${HEADS_UP_MIN} 分钟后出发` })
      : t({ en: 'Set off for the boat now', th: 'ออกเดินทางไปท่าเรือตอนนี้', zh: '现在出发去码头' }),
    body: t({ en: `The ${boat} boat from ${pier}`, th: `เรือรอบ ${boat} จาก${pier}`, zh: `${boat} 的船，从${pier}开出` }),
  };
};

/**
 * One at a time, in the order they were asked for. Turning it off while the
 * phone is still showing its permission prompt has to win, and a cancel that
 * ran in between would leave the reminder it meant to stop.
 */
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(job: () => Promise<T>): Promise<T> => {
  const mine = last.then(job, job);
  last = mine;
  return mine;
};

/**
 * Replace whatever was set with this plan. False when the phone will not allow
 * it. A plan whose moment has passed clears the old reminders and sets none.
 * `now` is the moment the plan was made, or the two disagree by a minute.
 */
export const setBoatAlerts = (plan: BackPlan, pier: string, now: Date): Promise<boolean> =>
  inTurn(() => schedule(plan, pier, now));

export const cancelBoatAlerts = (): Promise<void> => inTurn(clear);

async function schedule(plan: BackPlan, pier: string, now: Date): Promise<boolean> {
  if (!canRemind()) return false;
  try {
    const granted = (await Notifications.getPermissionsAsync()).status === 'granted'
      || (await Notifications.requestPermissionsAsync()).status === 'granted';
    if (!granted) return false;
    await clear();
    for (const { at, about } of backReminders(plan, now)) {
      await Notifications.scheduleNotificationAsync({
        identifier: alertId(about),
        content: { ...words(plan, pier, about), data: { sailing: plan.sailing.at, travelMin: plan.travelMin } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
      });
    }
    return true;
  } catch {
    // The screen says there is no reminder, and the time to leave is still on it.
    return false;
  }
}

async function clear(): Promise<void> {
  if (!canRemind()) return;
  for (const about of ABOUT) {
    try {
      await Notifications.cancelScheduledNotificationAsync(alertId(about));
    } catch { /* it was never scheduled */ }
  }
}

/**
 * What a waiting reminder was set for, or null. The screen opens on these, so
 * coming back does not say "off" over a reminder that will still ring, nor
 * move one set for the 17:00 to the last boat.
 */
export async function boatAlertsSet(): Promise<{ sailing: string; travelMin: number } | null> {
  if (!canRemind()) return null;
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const data = all.find((n) => ABOUT.some((about) => n.identifier === alertId(about)))?.content.data;
    return typeof data?.sailing === 'string' && typeof data.travelMin === 'number'
      ? { sailing: data.sailing, travelMin: data.travelMin } : null;
  } catch {
    return null;
  }
}
