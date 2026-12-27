/** The weather card's marks, in one place so that a button and what it opens carry the same one. */
import {
  Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSun, Moon, Sun, Thermometer, Waves, type LucideIcon,
} from 'lucide-react-native';
import type { AreaWeather, WeatherCategoryKey } from '@chivago/core';

import { CATEGORY_COLOURS, type PanelColours } from './weather-colours.ts';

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

interface SkyColours { /** The hour's card. */ tile: string; /** What is drawn on it. */ mark: string }

const DAY: SkyColours = { tile: '#0F6DB8', mark: '#FFD60A' };
const NIGHT: SkyColours = { tile: '#061631', mark: '#FFE9A8' };
/** A sky's own colours: blue with a gold sun by day, near black with a pale moon at night, grey under cloud. Its name is always beside it. */
export const SKY_COLOURS: Record<Sky, SkyColours> = {
  thunder: { tile: '#3B5F96', mark: '#FFE04A' }, rain: { tile: '#1F5FCB', mark: '#D3EAFF' },
  fog: { tile: '#64717B', mark: '#FFFFFF' }, cloud: { tile: '#55697D', mark: '#FFFFFF' },
  sun: DAY, sunAndCloud: DAY, moon: NIGHT, moonAndCloud: NIGHT,
};

export const skyMark = (code: number | null, at: SkyMoment): LucideIcon => SKY_MARKS[skyOf(code, at)];
export const skyColours = (code: number | null, at: SkyMoment): SkyColours => SKY_COLOURS[skyOf(code, at)];

/** A panel's colours. The sky's tile is the colour of the sun, moon or cloud it shows. */
export const panelColours = (key: WeatherCategoryKey, code: number | null, skyAt: SkyMoment): PanelColours =>
  (key === 'weather' ? { ...CATEGORY_COLOURS.weather, tile: skyColours(code, skyAt).mark } : CATEGORY_COLOURS[key]);

/**
 * When the sky in a reading was read. Not `observedAt`, which can be a
 * station's hour, three hours back: the sky beside it is the model's, read
 * when the answer came.
 */
export const skyReadAt = (w: Pick<AreaWeather, 'provenance' | 'observedAt'>, receivedAt: number): SkyMoment =>
  w.provenance === 'stale' ? w.observedAt : receivedAt;
