export type SensitivityProfile = 'general' | 'sensitive' | 'respiratory' | 'athlete';

export interface CityLocation {
  id: string;
  name: string;
  country: string;
  region?: string;
  lat: number;
  lon: number;
}

export interface ForecastPoint {
  time: string;
  predictedAqi: number;
  lowerBound: number;
  upperBound: number;
}

export interface AqiTelemetryResponse {
  source: string;
  coordinates: {
    lat: number;
    lon: number;
  };
  timezone: string;
  timezoneAbbr: string;
  observedAt: string;
  current: {
    usAqi: number;
    europeanAqi: number;
    category: string;
    dominantPollutant: string;
    pollutants: {
      pm25: number;
      pm10: number;
      co: number;
      no2: number;
      o3: number;
    };
  };
  forecast: {
    modelName: string;
    trainingHours: number;
    r2Score: number;
    rmse: number;
    mae: number;
    trendDirection: 'Rising' | 'Improving' | 'Stable';
    trendDelta: number;
    surgeAlert: boolean;
    peakAqi: number;
    peakTime: string;
    historicalSeries: Array<{ time: string; usAqi: number }>;
    forecastSeries: ForecastPoint[];
  };
}

export interface RegionalStation {
  id: string;
  label: string;
  lat: number;
  lon: number;
  usAqi: number;
  category: string;
  dominantPollutant: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  observedAt: string | null;
}

export interface UserPreferences {
  sensitivityProfile: SensitivityProfile;
  alertThreshold: number;
  savedLocations: CityLocation[];
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  lastLoginAt: string;
}

export interface SecurityStatusInfo {
  geminiProxyActive: boolean;
  apiKeyExposedToClient: boolean;
  passwordHashing: string;
  sessionSigning: string;
  ssrfAllowlistHosts: string[];
  rateLimiting: {
    telemetryPer5Min: number;
    assistantPer5Min: number;
    authPer15Min: number;
  };
  securityHeadersEnabled: boolean;
  sessionAuthenticated: boolean;
  sessionExpiresAt: string | null;
}

export interface AqiBandMeta {
  label: string;
  shortLabel: string;
  hex: string;
  textClass: string;
  surfaceClass: string;
  borderClass: string;
  summary: string;
}

export function getAqiBandMeta(aqi: number): AqiBandMeta {
  if (aqi <= 50) {
    return {
      label: 'Good',
      shortLabel: 'Good',
      hex: '#10B981',
      textClass: 'text-emerald-400',
      surfaceClass: 'bg-emerald-500/12',
      borderClass: 'border-emerald-500/30',
      summary: 'Clean atmospheric conditions with minimal respiratory risk.',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Moderate',
      shortLabel: 'Moderate',
      hex: '#EAB308',
      textClass: 'text-amber-300',
      surfaceClass: 'bg-amber-400/12',
      borderClass: 'border-amber-400/30',
      summary: 'Acceptable air quality; unusually sensitive individuals should monitor symptoms.',
    };
  }
  if (aqi <= 150) {
    return {
      label: 'Unhealthy for Sensitive Groups',
      shortLabel: 'Sensitive',
      hex: '#F97316',
      textClass: 'text-orange-400',
      surfaceClass: 'bg-orange-500/12',
      borderClass: 'border-orange-500/30',
      summary: 'Elevated particulate or ozone load; limit prolonged exertion if sensitive.',
    };
  }
  if (aqi <= 200) {
    return {
      label: 'Unhealthy',
      shortLabel: 'Unhealthy',
      hex: '#EF4444',
      textClass: 'text-red-400',
      surfaceClass: 'bg-red-500/12',
      borderClass: 'border-red-500/30',
      summary: 'Everyone may begin experiencing respiratory irritation outdoors.',
    };
  }
  if (aqi <= 300) {
    return {
      label: 'Very Unhealthy',
      shortLabel: 'Very Unhealthy',
      hex: '#C084FC',
      textClass: 'text-purple-300',
      surfaceClass: 'bg-purple-500/15',
      borderClass: 'border-purple-400/35',
      summary: 'Health alert: avoid strenuous outdoor activity and keep indoor air filtered.',
    };
  }
  return {
    label: 'Hazardous',
    shortLabel: 'Hazardous',
    hex: '#FB7185',
    textClass: 'text-rose-300',
    surfaceClass: 'bg-rose-500/15',
    borderClass: 'border-rose-400/40',
    summary: 'Emergency conditions: remain indoors with sealed windows and HEPA filtration.',
  };
}

export function formatHourLabel(isoString: string): string {
  const match = isoString.match(/T(\d{2}:\d{2})/);
  if (match) return match[1];
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export interface HealthGuidance {
  riskLevel: string;
  outdoorActivity: string;
  maskGuidance: string;
  indoorAction: string;
  bestWindowNote: string;
}

export function buildHealthGuidance(
  currentAqi: number,
  peakAqi: number,
  profile: SensitivityProfile
): HealthGuidance {
  const effectiveAqi = Math.max(currentAqi, Math.round(peakAqi * 0.9));

  if (effectiveAqi <= 50) {
    return {
      riskLevel: 'Low Exposure Risk',
      outdoorActivity:
        profile === 'athlete'
          ? 'Optimal conditions for high-intensity endurance training and interval sessions outdoors.'
          : 'Safe for all outdoor activities, walking, commuting, and open-air exercise.',
      maskGuidance: 'No particulate respirator needed under current conditions.',
      indoorAction: 'Natural cross-ventilation is recommended to refresh indoor CO2 levels.',
      bestWindowNote: 'Air quality remains favorable across the immediate forecast window.',
    };
  }

  if (effectiveAqi <= 100) {
    return {
      riskLevel: profile === 'general' ? 'Mild Caution' : 'Moderate Sensitivity Watch',
      outdoorActivity:
        profile === 'respiratory' || profile === 'sensitive'
          ? 'Keep outdoor activity moderate and avoid high-traffic roadside corridors during peak rush hours.'
          : profile === 'athlete'
            ? 'Proceed with training, but shift intense intervals away from congested roadways.'
            : 'Normal outdoor activity is generally safe; stay hydrated and monitor local trends.',
      maskGuidance:
        profile === 'respiratory'
          ? 'Keep a KN95 or N95 mask handy when commuting near heavy traffic.'
          : 'Optional for sensitive commuters near industrial or highway corridors.',
      indoorAction: 'Ventilate during early morning or lower-AQI hours; run standard air circulation.',
      bestWindowNote: 'Prefer lower-AQI intervals shown in the 24-hour forecast chart.',
    };
  }

  if (effectiveAqi <= 150) {
    return {
      riskLevel: 'Elevated Exposure Advisory',
      outdoorActivity:
        profile === 'general'
          ? 'Reduce prolonged or heavy outdoor exertion; take frequent indoor breaks.'
          : 'Move workouts indoors and limit outdoor exposure to essential short trips.',
      maskGuidance: 'Wear a well-fitted N95 / FFP2 respirator for extended outdoor commutes.',
      indoorAction: 'Close exterior windows during peak pollution hours and run HEPA air purification.',
      bestWindowNote: 'Schedule essential errands during the lowest predicted AQI hour.',
    };
  }

  return {
    riskLevel: 'High Pollution Health Warning',
    outdoorActivity: 'Avoid outdoor exercise and strenuous exertion; remain indoors whenever possible.',
    maskGuidance: 'Wear a tightly sealed N95 / P100 respirator whenever stepping outside.',
    indoorAction: 'Seal windows and doors, run HEPA purifiers on medium-high, and avoid indoor smoke/candles.',
    bestWindowNote: 'Monitor the 24-hour trajectory closely for when AQI drops below 100.',
  };
}
