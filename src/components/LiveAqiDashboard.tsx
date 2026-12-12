import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  LinearScale,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { Bookmark, BookmarkCheck, RefreshCw, AlertTriangle } from 'lucide-react';
import {
  getAqiBandMeta,
  type AqiTelemetryResponse,
  type CityLocation,
} from '../types/airaware';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

interface LiveAqiDashboardProps {
  activeLocation: CityLocation;
  savedLocations: CityLocation[];
  telemetry: AqiTelemetryResponse | null;
  loading: boolean;
  error: string | null;
  alertThreshold: number;
  onRetry: () => void;
  onSelectLocation: (loc: CityLocation) => void;
  onToggleSaveLocation: (loc: CityLocation) => void;
}

interface PollutantSpec {
  key: keyof AqiTelemetryResponse['current']['pollutants'];
  label: string;
  formula: string;
  unit: string;
  whoGuideline: number;
  scaleMax: number;
  note: string;
}

const POLLUTANT_SPECS: PollutantSpec[] = [
  {
    key: 'pm25',
    label: 'Fine Particulate Matter',
    formula: 'PM2.5',
    unit: 'µg/m³',
    whoGuideline: 15,
    scaleMax: 150,
    note: '24h WHO guideline: 15 µg/m³',
  },
  {
    key: 'pm10',
    label: 'Coarse Particulate Matter',
    formula: 'PM10',
    unit: 'µg/m³',
    whoGuideline: 45,
    scaleMax: 250,
    note: '24h WHO guideline: 45 µg/m³',
  },
  {
    key: 'no2',
    label: 'Nitrogen Dioxide',
    formula: 'NO₂',
    unit: 'µg/m³',
    whoGuideline: 25,
    scaleMax: 200,
    note: '24h WHO guideline: 25 µg/m³',
  },
  {
    key: 'o3',
    label: 'Ground-Level Ozone',
    formula: 'O₃',
    unit: 'µg/m³',
    whoGuideline: 100,
    scaleMax: 240,
    note: '8h WHO guideline: 100 µg/m³',
  },
  {
    key: 'co',
    label: 'Carbon Monoxide',
    formula: 'CO',
    unit: 'µg/m³',
    whoGuideline: 4000,
    scaleMax: 10000,
    note: '24h WHO guideline: 4,000 µg/m³',
  },
];

function AqiArcGauge({ aqi, hexColor }: { aqi: number; hexColor: string }) {
  const size = 210;
  const stroke = 14;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const arcLength = circumference * arcFraction;
  const clampedRatio = Math.min(1, Math.max(0.02, aqi / 300));
  const filledLength = arcLength * clampedRatio;

  return (
    <div className="relative mx-auto flex w-[210px] items-center justify-center">
      <svg
        width={size}
        height={size * 0.82}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible"
        aria-hidden="true"
      >
        <g transform={`rotate(150 ${size / 2} ${size / 2})`}>
          {/* Background track arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#060A08"
            strokeWidth={stroke}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          {/* Subtle emerald guide ring */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(16, 185, 129, 0.14)"
            strokeWidth={stroke}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          {/* Active value arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={hexColor}
            strokeWidth={stroke}
            strokeDasharray={`${filledLength} ${circumference}`}
            strokeLinecap="round"
            style={{ transition: 'stroke-dasharray 300ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        </g>
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center pt-3">
        <span className="text-[11px] font-medium text-[#8AA597]">US AQI</span>
        <span className="font-mono text-5xl font-bold tracking-tight text-white tabular-nums">
          {aqi}
        </span>
      </div>
    </div>
  );
}

export function LiveAqiDashboard({
  activeLocation,
  savedLocations,
  telemetry,
  loading,
  error,
  alertThreshold,
  onRetry,
  onSelectLocation,
  onToggleSaveLocation,
}: LiveAqiDashboardProps) {
  const isSaved = savedLocations.some(
    (item) => Math.abs(item.lat - activeLocation.lat) < 0.01 && Math.abs(item.lon - activeLocation.lon) < 0.01
  );

  const aqiValue = telemetry?.current.usAqi ?? 0;
  const band = getAqiBandMeta(aqiValue);
  const thresholdExceeded = Boolean(telemetry && aqiValue >= alertThreshold);

  const whoPercentages = telemetry
    ? POLLUTANT_SPECS.map((spec) =>
        Math.round((telemetry.current.pollutants[spec.key] / spec.whoGuideline) * 100)
      )
    : [];

  const barData: ChartData<'bar'> = {
    labels: POLLUTANT_SPECS.map((s) => s.formula),
    datasets: [
      {
        label: '% of WHO 24h Guideline',
        data: whoPercentages,
        backgroundColor: whoPercentages.map((pct) =>
          pct > 100 ? 'rgba(245, 158, 11, 0.78)' : 'rgba(16, 185, 129, 0.78)'
        ),
        borderColor: whoPercentages.map((pct) => (pct > 100 ? '#FBBF24' : '#34D399')),
        borderWidth: 1,
        borderRadius: 6,
        barThickness: 18,
      },
    ],
  };

  const barOptions: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0B1611',
        titleColor: '#FFFFFF',
        bodyColor: '#D1E3D9',
        borderColor: 'rgba(52, 211, 153, 0.35)',
        borderWidth: 1,
        callbacks: {
          label: (ctx) => `${ctx.parsed.x}% of WHO guideline`,
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        grid: { color: 'rgba(16, 185, 129, 0.08)' },
        ticks: {
          color: '#8AA597',
          font: { family: 'JetBrains Mono, monospace', size: 11 },
          callback: (val) => `${val}%`,
        },
      },
      y: {
        grid: { display: false },
        ticks: {
          color: '#D1E3D9',
          font: { family: 'JetBrains Mono, monospace', size: 11 },
        },
      },
    },
  };

  return (
    <section id="dashboard" className="border-b border-emerald-950/70 py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header + Saved City Switcher */}
        <div className="flex flex-col gap-5 border-b border-emerald-950/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-400">Live Atmospheric Telemetry</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {activeLocation.name}
              {activeLocation.country ? `, ${activeLocation.country}` : ''}
            </h2>
            <p className="mt-1.5 text-xs text-[#8AA597] font-mono tabular-nums">
              Coordinates: {activeLocation.lat.toFixed(4)}, {activeLocation.lon.toFixed(4)}
              {telemetry ? (
                <>
                  {' '}
                  · Observed {telemetry.observedAt.replace('T', ' ')} ({telemetry.timezoneAbbr})
                </>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {savedLocations.map((loc) => {
              const active =
                Math.abs(loc.lat - activeLocation.lat) < 0.01 &&
                Math.abs(loc.lon - activeLocation.lon) < 0.01;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => onSelectLocation(loc)}
                  className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-300'
                      : 'border-emerald-950 bg-[#0B1410] text-[#A7BDB1] hover:border-emerald-800 hover:text-white'
                  }`}
                >
                  {loc.name}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => onToggleSaveLocation(activeLocation)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-900/80 bg-[#0B1410] px-3.5 py-1.5 text-xs font-medium text-[#D1E3D9] transition-colors hover:border-emerald-500/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSaved ? (
                <>
                  <BookmarkCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Bookmark className="h-3.5 w-3.5 text-[#8AA597]" />
                  <span>Save City</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRetry}
              disabled={loading}
              aria-label="Refresh air quality readings"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-900/80 bg-[#0B1410] px-3.5 py-1.5 text-xs font-medium text-[#D1E3D9] transition-colors hover:border-emerald-500/60 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Threshold Alert Banner */}
        {thresholdExceeded && telemetry && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-200"
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Alert threshold triggered: live US AQI (<span className="font-mono font-semibold tabular-nums">{aqiValue}</span>) meets or exceeds your configured limit of{' '}
                <span className="font-mono font-semibold tabular-nums">{alertThreshold}</span>.
              </span>
            </div>
            <a
              href="#health"
              className="text-xs font-semibold text-amber-300 underline underline-offset-4 hover:text-white whitespace-nowrap"
            >
              View Health Guidance
            </a>
          </div>
        )}

        {/* Loading State */}
        {loading && !telemetry && (
          <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12" aria-busy="true">
            <div className="h-72 animate-pulse rounded-xl border border-emerald-950 bg-[#0B1410] lg:col-span-4" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8 lg:grid-cols-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-xl border border-emerald-950 bg-[#0B1410]"
                />
              ))}
            </div>
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div
            role="alert"
            className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-red-500/30 bg-red-500/10 p-6 sm:flex-row sm:items-center"
          >
            <div>
              <h3 className="font-display text-base font-semibold text-red-200">
                Unable to load live telemetry
              </h3>
              <p className="mt-1 text-sm text-red-300/90">{error}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[40px] rounded-lg bg-red-500/20 border border-red-400/40 px-4 py-2 text-xs font-semibold text-red-100 hover:bg-red-500/30 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        )}

        {/* Populated Live Dashboard */}
        {telemetry && (
          <div className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Primary US AQI Precision SVG Dial Gauge Card */}
              <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-6 lg:col-span-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#8AA597]">
                    EU AQI{' '}
                    <span className="font-mono font-semibold text-[#C8DBD0] tabular-nums">
                      {telemetry.current.europeanAqi}
                    </span>
                  </span>
                  <span
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${band.surfaceClass} ${band.borderClass} ${band.textClass}`}
                  >
                    {band.shortLabel}
                  </span>
                </div>

                <div className="my-4">
                  <AqiArcGauge aqi={telemetry.current.usAqi} hexColor={band.hex} />
                  <div className="mt-1 flex justify-between px-4 font-mono text-[11px] text-[#7B9688] tabular-nums">
                    <span>0</span>
                    <span>150</span>
                    <span>300+</span>
                  </div>
                </div>

                <p className="text-center text-sm leading-relaxed text-[#C2D6CB]">{band.summary}</p>

                <div className="mt-5 flex items-center justify-between border-t border-emerald-950/90 pt-4 text-xs text-[#8AA597]">
                  <span>Dominant Pollutant</span>
                  <span className="font-mono font-semibold text-white">
                    {telemetry.current.dominantPollutant}
                  </span>
                </div>
              </div>

              {/* 5 Pollutant Cards + Source Metadata */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8 lg:grid-cols-3">
                {POLLUTANT_SPECS.map((spec) => {
                  const value = telemetry.current.pollutants[spec.key];
                  const pct = Math.min(100, Math.max(3, (value / spec.scaleMax) * 100));
                  const aboveWho = value > spec.whoGuideline;

                  return (
                    <div
                      key={spec.key}
                      className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-sm font-semibold text-emerald-400">
                            {spec.formula}
                          </span>
                          <h3 className="mt-0.5 text-xs font-medium text-[#8AA597]">{spec.label}</h3>
                        </div>
                        <span
                          className={`text-xs font-medium ${
                            aboveWho ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {aboveWho ? 'Above WHO' : 'Within WHO'}
                        </span>
                      </div>

                      <div className="mt-4 flex items-baseline gap-1.5">
                        <span className="font-mono text-2xl font-bold text-white tabular-nums">
                          {value}
                        </span>
                        <span className="text-xs text-[#8AA597]">{spec.unit}</span>
                      </div>

                      <div className="mt-3">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#060A08]">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: aboveWho ? '#F59E0B' : '#10B981',
                            }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-[#7B9688]">{spec.note}</p>
                      </div>
                    </div>
                  );
                })}

                {/* Telemetry Provenance Card */}
                <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#08100C] p-5">
                  <div>
                    <p className="text-xs font-medium text-emerald-400">Telemetry Source</p>
                    <h3 className="mt-1 text-sm font-semibold text-white">{telemetry.source}</h3>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#8AA597]">
                    Live atmospheric readings are proxied over HTTPS via allowlisted telemetry
                    endpoints with zero synthetic placeholders.
                  </p>
                  <p className="mt-4 font-mono text-xs text-[#A7BDB1] tabular-nums">
                    TZ: {telemetry.timezone}
                  </p>
                </div>
              </div>
            </div>

            {/* Pollutant WHO Benchmark Visual Bar Chart */}
            <div className="rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Pollutant Load vs. WHO 24-Hour Guideline (100% Threshold)
                  </h3>
                  <p className="text-xs text-[#8AA597]">
                    Visual comparison showing which atmospheric compounds exceed World Health
                    Organization limits.
                  </p>
                </div>
                <span className="font-mono text-xs text-emerald-400 tabular-nums">
                  Dominant: {telemetry.current.dominantPollutant}
                </span>
              </div>
              <div className="mt-4 h-[190px]">
                <Bar data={barData} options={barOptions} />
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
