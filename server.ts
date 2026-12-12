import 'dotenv/config';
import crypto from 'crypto';
import path from 'path';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { trainAndForecastAqi, type HourlyObservation } from './server/mlForecast.ts';
import {
  createRateLimiter,
  fetchTrustedUpstream,
  hashPassword,
  readUserStore,
  requireAuth,
  revokeSessionToken,
  sanitizeCityQuery,
  securityHeadersMiddleware,
  signSessionToken,
  validateCoordinates,
  validatePreferencesInput,
  verifyPassword,
  verifySessionToken,
  writeUserStore,
  type AuthenticatedRequest,
  type UserPreferences,
} from './server/security.ts';

const PORT = Number(process.env.PORT) || 3000;

const aiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function determineDominantPollutant(metrics: {
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  co: number;
}): string {
  // Normalize against WHO 24-hour / 8-hour guideline thresholds to find dominant contributor
  const ratios = [
    { label: 'PM2.5', ratio: metrics.pm25 / 15 },
    { label: 'PM10', ratio: metrics.pm10 / 45 },
    { label: 'NO2', ratio: metrics.no2 / 25 },
    { label: 'O3', ratio: metrics.o3 / 100 },
    { label: 'CO', ratio: metrics.co / 4000 },
  ];
  ratios.sort((a, b) => b.ratio - a.ratio);
  return ratios[0].label;
}

function getAqiCategory(aqi: number): string {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

const DEFAULT_PREFERENCES: UserPreferences = {
  sensitivityProfile: 'general',
  alertThreshold: 100,
  savedLocations: [
    { id: '28.6139,77.209', name: 'New Delhi', country: 'India', lat: 28.6139, lon: 77.209 },
    { id: '51.5074,-0.1278', name: 'London', country: 'United Kingdom', lat: 51.5074, lon: -0.1278 },
  ],
};

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '64kb' }));

  const aqiLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 90, bucketName: 'telemetry' });
  const chatLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, maxRequests: 25, bucketName: 'assistant' });
  const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 25, bucketName: 'auth' });

  // 1. Live Geocoding Search (Open-Meteo Geocoding API)
  app.get('/api/geocode', aqiLimiter, async (req, res) => {
    const query = sanitizeCityQuery(req.query.q);
    if (!query) {
      res.status(400).json({ error: 'Enter a valid city name (2-80 characters).' });
      return;
    }

    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=en&format=json`;
      const upstream = await fetchTrustedUpstream(url);
      if (!upstream.ok) {
        res.status(502).json({ error: `Geocoding upstream error (${upstream.status}).` });
        return;
      }

      const data = (await upstream.json()) as {
        results?: Array<{
          id: number;
          name: string;
          country?: string;
          admin1?: string;
          latitude: number;
          longitude: number;
        }>;
      };

      const locations = (data.results ?? []).map((item) => ({
        id: `${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`,
        name: item.name,
        region: item.admin1 ?? '',
        country: item.country ?? 'Unknown',
        lat: Math.round(item.latitude * 10000) / 10000,
        lon: Math.round(item.longitude * 10000) / 10000,
      }));

      res.json({ locations });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to reach geocoding service.',
      });
    }
  });

  // 2. Live AQI + 168h Real Historical Window + Ridge ML 24h Forecast
  app.get('/api/aqi', aqiLimiter, async (req, res) => {
    const coords = validateCoordinates(req.query.lat, req.query.lon);
    if (!coords) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    try {
      const url =
        `https://air-quality-api.open-meteo.com/v1/air-quality` +
        `?latitude=${coords.lat}&longitude=${coords.lon}` +
        `&current=us_aqi,european_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,ozone` +
        `&hourly=us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,ozone` +
        `&past_days=7&forecast_days=1&timezone=auto`;

      const upstream = await fetchTrustedUpstream(url);
      if (!upstream.ok) {
        res.status(502).json({ error: `Air quality API returned HTTP ${upstream.status}.` });
        return;
      }

      const payload = (await upstream.json()) as {
        latitude: number;
        longitude: number;
        timezone: string;
        timezone_abbreviation: string;
        current?: {
          time: string;
          us_aqi: number | null;
          european_aqi: number | null;
          pm2_5: number | null;
          pm10: number | null;
          carbon_monoxide: number | null;
          nitrogen_dioxide: number | null;
          ozone: number | null;
        };
        hourly?: {
          time: string[];
          us_aqi: Array<number | null>;
          pm2_5: Array<number | null>;
          pm10: Array<number | null>;
          carbon_monoxide: Array<number | null>;
          nitrogen_dioxide: Array<number | null>;
          ozone: Array<number | null>;
        };
      };

      if (!payload.current || !payload.hourly || !Array.isArray(payload.hourly.time)) {
        res.status(502).json({ error: 'Upstream air quality response is missing hourly telemetry.' });
        return;
      }

      const currentTime = payload.current.time;
      const observations: HourlyObservation[] = [];

      for (let i = 0; i < payload.hourly.time.length; i++) {
        const obsTime = payload.hourly.time[i];
        // Strictly restrict ML training data to observations at or before current observation timestamp
        if (obsTime > currentTime) continue;

        const usAqi = payload.hourly.us_aqi[i];
        if (typeof usAqi !== 'number' || !Number.isFinite(usAqi)) continue;

        observations.push({
          time: obsTime,
          usAqi,
          pm25: payload.hourly.pm2_5[i] ?? 0,
          pm10: payload.hourly.pm10[i] ?? 0,
          co: payload.hourly.carbon_monoxide[i] ?? 0,
          no2: payload.hourly.nitrogen_dioxide[i] ?? 0,
          o3: payload.hourly.ozone[i] ?? 0,
        });
      }

      const currentUsAqi = Math.round(
        payload.current.us_aqi ?? observations[observations.length - 1]?.usAqi ?? 0
      );
      const pm25 = Math.round((payload.current.pm2_5 ?? 0) * 10) / 10;
      const pm10 = Math.round((payload.current.pm10 ?? 0) * 10) / 10;
      const co = Math.round((payload.current.carbon_monoxide ?? 0) * 10) / 10;
      const no2 = Math.round((payload.current.nitrogen_dioxide ?? 0) * 10) / 10;
      const o3 = Math.round((payload.current.ozone ?? 0) * 10) / 10;

      const mlForecast = trainAndForecastAqi(observations, currentUsAqi);

      res.json({
        source: 'Open-Meteo CAMS Global Air Quality',
        coordinates: {
          lat: payload.latitude,
          lon: payload.longitude,
        },
        timezone: payload.timezone,
        timezoneAbbr: payload.timezone_abbreviation,
        observedAt: currentTime,
        current: {
          usAqi: currentUsAqi,
          europeanAqi: Math.round(payload.current.european_aqi ?? 0),
          category: getAqiCategory(currentUsAqi),
          dominantPollutant: determineDominantPollutant({ pm25, pm10, no2, o3, co }),
          pollutants: {
            pm25,
            pm10,
            co,
            no2,
            o3,
          },
        },
        forecast: mlForecast,
      });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to load live air quality telemetry.',
      });
    }
  });

  // 3. Regional Live Pollution Grid for Interactive Leaflet Map
  app.get('/api/aqi/regional', aqiLimiter, async (req, res) => {
    const coords = validateCoordinates(req.query.lat, req.query.lon);
    if (!coords) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    const offsets = [
      { label: 'Selected Center', dLat: 0, dLon: 0 },
      { label: 'North Sector', dLat: 0.28, dLon: 0.04 },
      { label: 'North-East Corridor', dLat: 0.24, dLon: 0.34 },
      { label: 'East Basin', dLat: -0.02, dLon: 0.36 },
      { label: 'South-East Zone', dLat: -0.26, dLon: 0.28 },
      { label: 'South District', dLat: -0.30, dLon: -0.05 },
      { label: 'South-West Ridge', dLat: -0.22, dLon: -0.34 },
      { label: 'West Valley', dLat: 0.03, dLon: -0.36 },
      { label: 'North-West Perimeter', dLat: 0.26, dLon: -0.28 },
    ];

    const points = offsets.map((o) => ({
      label: o.label,
      lat: Math.max(-85, Math.min(85, Math.round((coords.lat + o.dLat) * 10000) / 10000)),
      lon: ((((coords.lon + o.dLon) + 180) % 360) + 360) % 360 - 180,
    }));

    const lats = points.map((p) => p.lat.toFixed(4)).join(',');
    const lons = points.map((p) => p.lon.toFixed(4)).join(',');

    try {
      const url =
        `https://air-quality-api.open-meteo.com/v1/air-quality` +
        `?latitude=${lats}&longitude=${lons}` +
        `&current=us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide`;

      const upstream = await fetchTrustedUpstream(url);
      if (!upstream.ok) {
        res.status(502).json({ error: `Regional telemetry API returned HTTP ${upstream.status}.` });
        return;
      }

      const rawJson = await upstream.json();
      const entries = Array.isArray(rawJson) ? rawJson : [rawJson];

      const stations = entries.map((entry, idx) => {
        const cur = entry?.current ?? {};
        const usAqi = Math.round(cur.us_aqi ?? 0);
        const pm25 = Math.round((cur.pm2_5 ?? 0) * 10) / 10;
        const pm10 = Math.round((cur.pm10 ?? 0) * 10) / 10;
        const no2 = Math.round((cur.nitrogen_dioxide ?? 0) * 10) / 10;
        const o3 = Math.round((cur.ozone ?? 0) * 10) / 10;
        const co = Math.round((cur.carbon_monoxide ?? 0) * 10) / 10;

        return {
          id: `grid-${idx}`,
          label: points[idx]?.label ?? `Sector ${idx + 1}`,
          lat: Math.round((entry?.latitude ?? points[idx]?.lat ?? coords.lat) * 10000) / 10000,
          lon: Math.round((entry?.longitude ?? points[idx]?.lon ?? coords.lon) * 10000) / 10000,
          usAqi,
          category: getAqiCategory(usAqi),
          dominantPollutant: determineDominantPollutant({ pm25, pm10, no2, o3, co }),
          pm25,
          pm10,
          no2,
          o3,
          observedAt: cur.time ?? null,
        };
      });

      res.json({ stations });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to fetch regional pollution map data.',
      });
    }
  });

  // 4. Server-Side Gemini AI Assistant
  app.post('/api/chat', chatLimiter, async (req, res) => {
    if (!aiClient) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      message?: unknown;
      history?: unknown;
      context?: {
        locationName?: string;
        usAqi?: number;
        category?: string;
        dominantPollutant?: string;
        pm25?: number;
        pm10?: number;
        co?: number;
        no2?: number;
        o3?: number;
        trendDirection?: string;
        peakAqi?: number;
        sensitivityProfile?: string;
      };
    };

    const userMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!userMessage || userMessage.length > 1000) {
      res.status(400).json({ error: 'Please provide a question between 1 and 1000 characters.' });
      return;
    }

    const safeHistory = Array.isArray(body?.history)
      ? body.history
          .slice(-8)
          .filter(
            (m): m is { role: 'user' | 'assistant'; text: string } =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.text === 'string' &&
              m.text.length <= 1500
          )
      : [];

    const ctx = body?.context;
    const contextSummary = ctx
      ? `Active Monitoring Context:
- Location: ${String(ctx.locationName ?? 'Selected Region').slice(0, 80)}
- Live US AQI: ${Number(ctx.usAqi ?? 0)} (${String(ctx.category ?? 'Unknown').slice(0, 40)})
- Dominant Pollutant: ${String(ctx.dominantPollutant ?? 'PM2.5').slice(0, 20)}
- Concentrations: PM2.5=${Number(ctx.pm25 ?? 0)} ug/m3, PM10=${Number(ctx.pm10 ?? 0)} ug/m3, NO2=${Number(ctx.no2 ?? 0)} ug/m3, O3=${Number(ctx.o3 ?? 0)} ug/m3, CO=${Number(ctx.co ?? 0)} ug/m3
- 24h ML Forecast Trend: ${String(ctx.trendDirection ?? 'Stable')} (Peak predicted AQI: ${Number(ctx.peakAqi ?? 0)})
- User Sensitivity Profile: ${String(ctx.sensitivityProfile ?? 'general').slice(0, 30)}`
      : 'No active city telemetry selected yet.';

    const conversationTranscript = safeHistory
      .map((m) => `${m.role === 'user' ? 'User' : 'AirAware Assistant'}: ${m.text}`)
      .join('\n');

    const prompt = `${contextSummary}

${conversationTranscript ? `Recent conversation:\n${conversationTranscript}\n\n` : ''}User question: ${userMessage}`;

    try {
      const response = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are AirAware Assistant, an environmental health and air quality specialist. Explain pollution metrics (AQI, PM2.5, PM10, CO, NO2, O3), forecast trends, and practical precautions in clear, calm, plain language. Always ground your advice in the provided live readings without inventing sensor numbers. Keep answers concise (3-5 short sentences or clean bullet points) and avoid medical diagnosis claims.',
        },
      });

      const reply = (response.text ?? '').trim();
      if (!reply) {
        res.status(502).json({ error: 'The AI assistant returned an empty response.' });
        return;
      }

      res.json({ reply });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'AI assistant request failed.';
      const status = msg.includes('429') ? 429 : msg.includes('403') ? 403 : 502;
      res.status(status).json({ error: msg });
    }
  });

  // 5. Security & Account Auth Routes (scrypt + HMAC Bearer Tokens)
  app.post('/api/auth/register', authLimiter, async (req, res) => {
    const body = req.body as { email?: unknown; password?: unknown; name?: unknown };
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Display name must be 2 to 60 characters.' });
      return;
    }

    const store = readUserStore();
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const nowIso = new Date().toISOString();
    const newUser = {
      id: crypto.randomUUID(),
      email,
      name,
      passwordHash,
      createdAt: nowIso,
      lastLoginAt: nowIso,
      preferences: DEFAULT_PREFERENCES,
    };

    store.users.push(newUser);
    writeUserStore(store);

    const session = signSessionToken(newUser);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: newUser.id,
        email: newUser.email,
        name: newUser.name,
        createdAt: newUser.createdAt,
        lastLoginAt: newUser.lastLoginAt,
      },
      preferences: newUser.preferences,
    });
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const body = req.body as { email?: unknown; password?: unknown };
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const store = readUserStore();
    const user = store.users.find((u) => u.email === email);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    writeUserStore(store);

    const session = signSessionToken(user);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
      },
      preferences: user.preferences,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.userClaims?.jti) {
      revokeSessionToken(req.userClaims.jti);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = readUserStore();
    const user = store.users.find((u) => u.id === req.userClaims?.sub);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
      },
      preferences: user.preferences,
    });
  });

  app.put('/api/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const validated = validatePreferencesInput(req.body);
    if (!validated) {
      res.status(400).json({ error: 'Invalid preferences payload.' });
      return;
    }

    const store = readUserStore();
    const user = store.users.find((u) => u.id === req.userClaims?.sub);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    user.preferences = validated;
    writeUserStore(store);
    res.json({ preferences: user.preferences });
  });

  // 6. Live Security Posture Endpoint (reports real server protections, zero secrets)
  app.get('/api/security/status', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
    const claims = token ? verifySessionToken(token) : null;

    res.json({
      geminiProxyActive: Boolean(process.env.GEMINI_API_KEY),
      apiKeyExposedToClient: false,
      passwordHashing: 'Node scrypt (16-byte random salt, timingSafeEqual)',
      sessionSigning: 'HMAC-SHA256 Bearer (memory-only client state)',
      ssrfAllowlistHosts: ['air-quality-api.open-meteo.com', 'geocoding-api.open-meteo.com'],
      rateLimiting: {
        telemetryPer5Min: 90,
        assistantPer5Min: 25,
        authPer15Min: 25,
      },
      securityHeadersEnabled: true,
      sessionAuthenticated: Boolean(claims),
      sessionExpiresAt: claims ? new Date(claims.exp * 1000).toISOString() : null,
    });
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AirAware server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AirAware server:', err);
  process.exit(1);
});
