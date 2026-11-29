export type WeatherCondition = 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm' | 'snow';

export type SeaStateLevel = 'calmo' | 'poco_mosso' | 'mosso' | 'agitato';

export interface SeaStateInfo {
  level: SeaStateLevel;
  label: string;
  waveAmp: number;
  waveSpeed: number;
  foamThreshold: number;
}

export interface ChiusiWeather {
  temperatureC: number;
  weatherCode: number;
  condition: WeatherCondition;
  label: string;
  windSpeedKmh: number;
  windDirectionDeg: number;
  isDay: boolean;
  fetchedAt: number;
}

export const CHIUSI_OPEN_METEO_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=43.0156&longitude=11.9486&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day';

export function classifySeaState(windSpeedKmh: number): SeaStateInfo {
  const spd = Number.isFinite(windSpeedKmh) ? Math.max(0, windSpeedKmh) : 8;
  if (spd <= 8) {
    return {
      level: 'calmo',
      label: 'Mare calmo',
      waveAmp: 0.05,
      waveSpeed: 0.72,
      foamThreshold: 0.94,
    };
  }
  if (spd <= 18) {
    return {
      level: 'poco_mosso',
      label: 'Mare poco mosso',
      waveAmp: 0.18,
      waveSpeed: 1.25,
      foamThreshold: 0.82,
    };
  }
  if (spd <= 30) {
    return {
      level: 'mosso',
      label: 'Mare mosso',
      waveAmp: 0.36,
      waveSpeed: 1.85,
      foamThreshold: 0.66,
    };
  }
  return {
    level: 'agitato',
    label: 'Mare agitato',
    waveAmp: 0.66,
    waveSpeed: 2.55,
    foamThreshold: 0.46,
  };
}

export function classifyWeatherCode(code: number): WeatherCondition {
  if (!Number.isFinite(code)) return 'clear';
  if (code <= 1) return 'clear';
  if (code === 2 || code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  return 'clear';
}

export function getWeatherLabel(condition: WeatherCondition): string {
  switch (condition) {
    case 'clear':
      return 'Sereno';
    case 'cloudy':
      return 'Nuvoloso';
    case 'fog':
      return 'Nebbia';
    case 'rain':
      return 'Pioggia';
    case 'storm':
      return 'Temporale';
    case 'snow':
      return 'Neve';
  }
}

export function parseOpenMeteoCurrent(raw: unknown): ChiusiWeather | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const cur = root.current;
  if (!cur || typeof cur !== 'object') return null;
  const c = cur as Record<string, unknown>;

  const tempRaw = Number(c.temperature_2m);
  const codeRaw = Number(c.weather_code);
  const windSpdRaw = Number(c.wind_speed_10m);
  const windDirRaw = Number(c.wind_direction_10m);

  if (!Number.isFinite(tempRaw)) return null;

  const weatherCode = Number.isFinite(codeRaw) ? codeRaw : 0;
  const condition = classifyWeatherCode(weatherCode);

  return {
    temperatureC: Math.round(tempRaw * 10) / 10,
    weatherCode,
    condition,
    label: getWeatherLabel(condition),
    windSpeedKmh: Number.isFinite(windSpdRaw) ? Math.max(0, Math.round(windSpdRaw)) : 0,
    windDirectionDeg: Number.isFinite(windDirRaw) ? ((windDirRaw % 360) + 360) % 360 : 0,
    isDay: c.is_day === undefined ? true : Number(c.is_day) === 1,
    fetchedAt: Date.now(),
  };
}

export async function fetchChiusiWeather(): Promise<ChiusiWeather | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(CHIUSI_OPEN_METEO_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timeout);
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return parseOpenMeteoCurrent(json);
  } catch {
    window.clearTimeout(timeout);
    return null;
  }
}
