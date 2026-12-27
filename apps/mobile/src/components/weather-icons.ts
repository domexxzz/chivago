/** The weather card's marks, in one place so that a button and what it opens carry the same one. */
import {
  Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSun, Moon, Sun, Thermometer, Waves, type LucideIcon,
} from 'lucide-react-native';
import type { AreaWeather, WeatherCategoryKey } from '@chivago/core';

export const WEATHER_ICONS: Record<WeatherCategoryKey, LucideIcon> = {
  waves: Waves, temp: Thermometer, weather: Cloud, rain: CloudRain,
};

/** A moment as an ISO string or in milliseconds; null when it is not known. */
export type SkyMoment = string | number | null;

const BANGKOK_OFFSET_MS = 7 * 3_600_000;

/** Near enough all year this far south: the sun is up from about six until about half past six. */
const isNight = (at: SkyMoment): boolean => {
  if (at === null) return false;
  const hour = new Date(new Date(at).getTime() + BANGKOK_OFFSET_MS).getUTCHours();
  return hour < 6 || hour >= 19;
};

/** The mark for a WMO code, with no sun in it at two in the morning. */
export function skyMark(code: number | null, at: SkyMoment): LucideIcon {
  if (code === null) return Cloud;
  if (code >= 95) return CloudLightning;
  if (code >= 51) return CloudRain;
  if (code >= 45) return CloudFog;
  if (code >= 3) return Cloud;
  if (code === 0) return isNight(at) ? Moon : Sun;
  return isNight(at) ? CloudMoon : CloudSun;
}

/**
 * When the sky in a reading was read. Not `observedAt`, which can be a
 * station's hour, three hours back: the sky beside it is the model's, read
 * when the answer came.
 */
export const skyReadAt = (w: Pick<AreaWeather, 'provenance' | 'observedAt'>, receivedAt: number): SkyMoment =>
  w.provenance === 'stale' ? w.observedAt : receivedAt;
