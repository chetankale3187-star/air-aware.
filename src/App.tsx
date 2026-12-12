import { useCallback, useEffect, useState } from 'react';
import { AboutSection } from './components/AboutSection';
import { AccountModal } from './components/AccountModal';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { ForecastSection } from './components/ForecastSection';
import { HeroSection } from './components/HeroSection';
import { LiveAqiDashboard } from './components/LiveAqiDashboard';
import { Navbar } from './components/Navbar';
import { PollutionMap } from './components/PollutionMap';
import { SecuritySection } from './components/SecuritySection';
import { HealthRecommendations } from './components/HealthRecommendations';
import type {
  AqiTelemetryResponse,
  AuthUser,
  CityLocation,
  RegionalStation,
  SecurityStatusInfo,
  SensitivityProfile,
  UserPreferences,
} from './types/airaware';

const GUEST_PREFS_KEY = 'airaware_guest_prefs_v1';

const DEFAULT_PREFERENCES: UserPreferences = {
  sensitivityProfile: 'general',
  alertThreshold: 100,
  savedLocations: [
    { id: '28.6139,77.209', name: 'New Delhi', country: 'India', lat: 28.6139, lon: 77.209 },
    { id: '51.5074,-0.1278', name: 'London', country: 'United Kingdom', lat: 51.5074, lon: -0.1278 },
    { id: '35.6762,139.6503', name: 'Tokyo', country: 'Japan', lat: 35.6762, lon: 139.6503 },
  ],
};

function loadGuestPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(GUEST_PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      sensitivityProfile: parsed.sensitivityProfile ?? DEFAULT_PREFERENCES.sensitivityProfile,
      alertThreshold:
        typeof parsed.alertThreshold === 'number'
          ? parsed.alertThreshold
          : DEFAULT_PREFERENCES.alertThreshold,
      savedLocations:
        Array.isArray(parsed.savedLocations) && parsed.savedLocations.length > 0
          ? parsed.savedLocations
          : DEFAULT_PREFERENCES.savedLocations,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export default function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadGuestPreferences());
  const [activeLocation, setActiveLocation] = useState<CityLocation>(
    () => loadGuestPreferences().savedLocations[0] ?? DEFAULT_PREFERENCES.savedLocations[0]
  );

  // Auth state: signed session token is kept strictly in React memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  // Live telemetry state
  const [telemetry, setTelemetry] = useState<AqiTelemetryResponse | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  // Regional Leaflet map grid state
  const [regionalStations, setRegionalStations] = useState<RegionalStation[]>([]);
  const [regionalLoading, setRegionalLoading] = useState(false);
  const [regionalError, setRegionalError] = useState<string | null>(null);

  // Geolocation state
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  // Security posture state
  const [securityStatus, setSecurityStatus] = useState<SecurityStatusInfo | null>(null);

  // AI Assistant state
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const fetchTelemetryForLocation = useCallback(async (loc: CityLocation) => {
    setTelemetryLoading(true);
    setTelemetryError(null);
    setRegionalLoading(true);
    setRegionalError(null);

    try {
      const [aqiRes, regRes] = await Promise.all([
        fetch(`/api/aqi?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(loc.lon)}`),
        fetch(
          `/api/aqi/regional?lat=${encodeURIComponent(loc.lat)}&lon=${encodeURIComponent(loc.lon)}`
        ),
      ]);

      const aqiData = (await aqiRes.json()) as AqiTelemetryResponse & { error?: string };
      if (!aqiRes.ok) {
        throw new Error(aqiData.error || 'Failed to fetch live air quality telemetry.');
      }
      setTelemetry(aqiData);

      const regData = (await regRes.json()) as {
        stations?: RegionalStation[];
        error?: string;
      };
      if (!regRes.ok) {
        setRegionalError(regData.error || 'Unable to load regional map stations.');
        setRegionalStations([]);
      } else {
        setRegionalStations(regData.stations ?? []);
      }
    } catch (err) {
      setTelemetryError(
        err instanceof Error ? err.message : 'Unable to reach live telemetry service.'
      );
      setTelemetry(null);
    } finally {
      setTelemetryLoading(false);
      setRegionalLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTelemetryForLocation(activeLocation);
  }, [activeLocation, fetchTelemetryForLocation]);

  const fetchSecurityStatus = useCallback(async (token: string | null) => {
    try {
      const res = await fetch('/api/security/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = (await res.json()) as SecurityStatusInfo;
        setSecurityStatus(data);
      }
    } catch {
      // Non-blocking status check
    }
  }, []);

  useEffect(() => {
    void fetchSecurityStatus(authToken);
  }, [authToken, fetchSecurityStatus]);

  const persistPreferences = useCallback(
    async (nextPrefs: UserPreferences) => {
      setPreferences(nextPrefs);

      if (authToken) {
        try {
          await fetch('/api/preferences', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify(nextPrefs),
          });
        } catch {
          // Keep optimistic local UI state
        }
      } else {
        try {
          localStorage.setItem(GUEST_PREFS_KEY, JSON.stringify(nextPrefs));
        } catch {
          // Ignore storage quota errors
        }
      }
    },
    [authToken]
  );

  const handleToggleSaveLocation = (loc: CityLocation) => {
    const exists = preferences.savedLocations.some(
      (item) => Math.abs(item.lat - loc.lat) < 0.01 && Math.abs(item.lon - loc.lon) < 0.01
    );
    const updated = exists
      ? preferences.savedLocations.filter(
          (item) => !(Math.abs(item.lat - loc.lat) < 0.01 && Math.abs(item.lon - loc.lon) < 0.01)
        )
      : [loc, ...preferences.savedLocations].slice(0, 10);

    void persistPreferences({
      ...preferences,
      savedLocations: updated.length > 0 ? updated : [loc],
    });
  };

  const handleChangeProfile = (sensitivityProfile: SensitivityProfile) => {
    void persistPreferences({ ...preferences, sensitivityProfile });
  };

  const handleChangeThreshold = (alertThreshold: number) => {
    void persistPreferences({ ...preferences, alertThreshold });
  };

  const handleUseGeolocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoNotice('Geolocation is not supported in this browser.');
      return;
    }

    setGeoLoading(true);
    setGeoNotice(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Math.round(position.coords.latitude * 10000) / 10000;
        const lon = Math.round(position.coords.longitude * 10000) / 10000;
        setActiveLocation({
          id: `${lat},${lon}`,
          name: 'Current Location',
          country: 'GPS',
          lat,
          lon,
        });
        setGeoLoading(false);
        const dashboardEl = document.getElementById('dashboard');
        dashboardEl?.scrollIntoView({ behavior: 'smooth' });
      },
      (err) => {
        setGeoLoading(false);
        setGeoNotice(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was denied. Use the city search bar to check any location.'
            : 'Unable to determine your current coordinates right now.'
        );
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleSelectCoordinates = useCallback((lat: number, lon: number, label: string) => {
    setActiveLocation({
      id: `${lat.toFixed(4)},${lon.toFixed(4)}`,
      name: label,
      country: '',
      lat,
      lon,
    });
  }, []);

  const handleAuthSuccess = (token: string, user: AuthUser, syncedPrefs: UserPreferences) => {
    setAuthToken(token);
    setAuthUser(user);
    setPreferences(syncedPrefs);
    if (syncedPrefs.savedLocations[0]) {
      setActiveLocation(syncedPrefs.savedLocations[0]);
    }
  };

  const handleLogout = async () => {
    const token = authToken;
    setAuthToken(null);
    setAuthUser(null);
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Session cleared client-side immediately
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#060A08] text-[#ECF3EF]">
      <Navbar user={authUser} onOpenAccountModal={() => setAccountModalOpen(true)} />

      <main>
        <HeroSection
          activeLocation={activeLocation}
          onSelectLocation={(loc) => {
            setGeoNotice(null);
            setActiveLocation(loc);
          }}
          onUseGeolocation={handleUseGeolocation}
          geoLoading={geoLoading}
        />

        {geoNotice && (
          <div className="mx-auto mt-4 max-w-7xl px-4 sm:px-6 lg:px-8">
            <div
              role="status"
              className="flex items-center justify-between gap-4 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
            >
              <span>{geoNotice}</span>
              <button
                type="button"
                onClick={() => setGeoNotice(null)}
                className="font-semibold text-amber-300 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <LiveAqiDashboard
          activeLocation={activeLocation}
          savedLocations={preferences.savedLocations}
          telemetry={telemetry}
          loading={telemetryLoading}
          error={telemetryError}
          alertThreshold={preferences.alertThreshold}
          onRetry={() => void fetchTelemetryForLocation(activeLocation)}
          onSelectLocation={(loc) => setActiveLocation(loc)}
          onToggleSaveLocation={handleToggleSaveLocation}
        />

        <ForecastSection telemetry={telemetry} loading={telemetryLoading} />

        <PollutionMap
          activeLocation={activeLocation}
          stations={regionalStations}
          loading={regionalLoading}
          error={regionalError}
          onSelectCoordinates={handleSelectCoordinates}
        />

        <HealthRecommendations
          activeLocation={activeLocation}
          telemetry={telemetry}
          sensitivityProfile={preferences.sensitivityProfile}
          alertThreshold={preferences.alertThreshold}
          onChangeProfile={handleChangeProfile}
          onChangeThreshold={handleChangeThreshold}
          onAskAssistant={(prompt) => {
            setPendingPrompt(prompt);
            setAssistantOpen(true);
          }}
        />

        <SecuritySection
          user={authUser}
          securityStatus={securityStatus}
          onOpenAccountModal={() => setAccountModalOpen(true)}
          onLogout={() => void handleLogout()}
        />

        <AboutSection />
      </main>

      <AccountModal
        open={accountModalOpen}
        user={authUser}
        currentPreferences={preferences}
        onClose={() => setAccountModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        onLogout={() => void handleLogout()}
      />

      <AiAssistantDrawer
        open={assistantOpen}
        pendingPrompt={pendingPrompt}
        activeLocation={activeLocation}
        telemetry={telemetry}
        sensitivityProfile={preferences.sensitivityProfile}
        onToggleOpen={setAssistantOpen}
        onConsumePendingPrompt={() => setPendingPrompt(null)}
      />
    </div>
  );
}
