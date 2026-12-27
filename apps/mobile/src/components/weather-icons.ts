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

type Sky = 'thunder' | 'rain' | 'fog' | 'cloud' | 'sun' | 'sunAndCloud' | 'moon' | 'moonAndCloud';

/** What a WMO code looks like, with no sun in it at two in the morning. */
function skyOf(code: number | null, at: SkyMoment): Sky {
  if (code === null) return 'cloud';
  if (code >= 95) return 'thunder';
  if (code >= 51) return 'rain';
  if (code >= 45) return 'fog';
  if (code >= 3) return 'cloud';
  if (code === 0) return isNight(at) ? 'moon' : 'sun';
  return isNight(at) ? 'moonAndCloud' : 'sunAndCloud';
}

const SKY_MARKS: Record<Sky, LucideIcon> = {
  thunder: CloudLightning, rain: CloudRain, fog: CloudFog, cloud: Cloud,
  sun: Sun, sunAndCloud: CloudSun, moon: Moon, moonAndCloud: CloudMoon,
};

const DAY = { mark: '#B36B00', tile: '#FFF1D0' };
const NIGHT = { mark: '#5A55C9', tile: '#E9E8FA' };
/** A sky's own colour: the sun's gold, the night's violet, the grey of a cloud. Its name is always beside it. */
const SKY_COLOURS: Record<Sky, { mark: string; tile: string }> = {
  thunder: { mark: '#7A3FD1', tile: '#EFE7FB' }, rain: { mark: '#1F6FE0', tile: '#E3EEFD' },
  fog: { mark: '#66757F', tile: '#EDEFF0' }, cloud: { mark: '#5F7486', tile: '#E9EEF3' },
  sun: DAY, sunAndCloud: DAY, moon: NIGHT, moonAndCloud: NIGHT,
};

export const skyMark = (code: number | null, at: SkyMoment): LucideIcon => SKY_MARKS[skyOf(code, at)];
export const skyColours = (code: number | null, at: SkyMoment): { mark: string; tile: string } => SKY_COLOURS[skyOf(code, at)];

/**
 * When the sky in a reading was read. Not `observedAt`, which can be a
 * station's hour, three hours back: the sky beside it is the model's, read
 * when the answer came.
 */
export const skyReadAt = (w: Pick<AreaWeather, 'provenance' | 'observedAt'>, receivedAt: number): SkyMoment =>
  w.provenance === 'stale' ? w.observedAt : receivedAt;
