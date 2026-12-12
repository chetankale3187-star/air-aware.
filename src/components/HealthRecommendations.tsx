import { useState } from 'react';
import { MessageSquare, HeartPulse, ShieldAlert, Wind } from 'lucide-react';
import {
  buildHealthGuidance,
  type AqiTelemetryResponse,
  type CityLocation,
  type SensitivityProfile,
} from '../types/airaware';

interface HealthRecommendationsProps {
  activeLocation: CityLocation;
  telemetry: AqiTelemetryResponse | null;
  sensitivityProfile: SensitivityProfile;
  alertThreshold: number;
  onChangeProfile: (profile: SensitivityProfile) => void;
  onChangeThreshold: (threshold: number) => void;
  onAskAssistant: (prompt: string) => void;
}

const PROFILES: Array<{ id: SensitivityProfile; label: string }> = [
  { id: 'general', label: 'General Public' },
  { id: 'sensitive', label: 'Children & Elderly' },
  { id: 'respiratory', label: 'Asthma / Respiratory' },
  { id: 'athlete', label: 'Outdoor Athletes' },
];

export function HealthRecommendations({
  activeLocation,
  telemetry,
  sensitivityProfile,
  alertThreshold,
  onChangeProfile,
  onChangeThreshold,
  onAskAssistant,
}: HealthRecommendationsProps) {
  const [parkImgFailed, setParkImgFailed] = useState(false);
  const [filterImgFailed, setFilterImgFailed] = useState(false);

  const currentAqi = telemetry?.current.usAqi ?? 0;
  const peakAqi = telemetry?.forecast.peakAqi ?? currentAqi;
  const guidance = buildHealthGuidance(currentAqi, peakAqi, sensitivityProfile);

  return (
    <section id="health" className="border-b border-emerald-950/70 py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5 border-b border-emerald-950/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-400">Personalized Exposure Guidance</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Health Recommendations
            </h2>
          </div>

          {/* Interactive Sensitivity Profile Segmented Selector */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-950 bg-[#0B1410] p-1">
            {PROFILES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeProfile(item.id)}
                className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sensitivityProfile === item.id
                    ? 'bg-emerald-500 text-[#04100A] font-semibold'
                    : 'text-[#A7BDB1] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Guidance Matrix */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-8">
            <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div>
                <HeartPulse className="h-5 w-5 text-emerald-400" />
                <h3 className="mt-3 font-display text-base font-semibold text-white">
                  Outdoor Activity
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B6CCC0]">
                  {telemetry
                    ? guidance.outdoorActivity
                    : 'Load live city telemetry to receive tailored outdoor activity guidance.'}
                </p>
              </div>
              <p className="mt-4 text-xs font-medium text-emerald-400">{guidance.riskLevel}</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div>
                <ShieldAlert className="h-5 w-5 text-emerald-400" />
                <h3 className="mt-3 font-display text-base font-semibold text-white">
                  Respiratory Protection
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B6CCC0]">
                  {telemetry
                    ? guidance.maskGuidance
                    : 'Mask recommendations adapt automatically to PM2.5 and ozone levels.'}
                </p>
              </div>
              <p className="mt-4 font-mono text-xs text-[#8AA597] tabular-nums">
                Current AQI: {telemetry ? telemetry.current.usAqi : '--'}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-5">
              <div>
                <Wind className="h-5 w-5 text-emerald-400" />
                <h3 className="mt-3 font-display text-base font-semibold text-white">
                  Indoor Ventilation
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#B6CCC0]">
                  {telemetry
                    ? guidance.indoorAction
                    : 'Ventilation advice updates with the 24-hour forecast peak.'}
                </p>
              </div>
              <p className="mt-4 text-xs text-[#8AA597]">{guidance.bestWindowNote}</p>
            </div>
          </div>

          {/* Alert Threshold Config + AI Assistant Prompt */}
          <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-5 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="aqi-threshold-slider" className="text-sm font-semibold text-white">
                  Personal AQI Alert Threshold
                </label>
                <span className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                  {alertThreshold} AQI
                </span>
              </div>
              <input
                id="aqi-threshold-slider"
                type="range"
                min={25}
                max={250}
                step={5}
                value={alertThreshold}
                onChange={(e) => onChangeThreshold(Number(e.target.value))}
                className="mt-3 w-full accent-emerald-500 cursor-pointer"
              />
              <div className="mt-1 flex justify-between font-mono text-[11px] text-[#7B9688] tabular-nums">
                <span>25 (Strict)</span>
                <span>100 (Moderate)</span>
                <span>250 (Severe)</span>
              </div>
            </div>

            <div className="mt-6 border-t border-emerald-950/90 pt-4">
              <p className="text-xs leading-relaxed text-[#A7BDB1]">
                Need specific precautions for commuting, school schedules, or indoor filtration in{' '}
                <span className="font-medium text-white">{activeLocation.name}</span>?
              </p>
              <button
                type="button"
                onClick={() =>
                  onAskAssistant(
                    `Based on the live AQI and 24-hour forecast in ${activeLocation.name}, what precautions should someone in the "${sensitivityProfile}" group take today?`
                  )
                }
                className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-4 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Ask AI Assistant About {activeLocation.name}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Visual Context Strip: Outdoor Trail + Particulate Filtration Layer Diagram */}
        <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="relative h-56 overflow-hidden rounded-xl border border-emerald-950 bg-[#0B1410]">
            {!parkImgFailed ? (
              <img
                src="/src/assets/images/graphic_health_park_1797067040789.jpg"
                alt="Runner exercising along a misty green forest trail in clean morning air"
                referrerPolicy="no-referrer"
                onError={() => setParkImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#0B1F17] to-[#060A08]" />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060A08]/90 via-[#060A08]/35 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4">
              <p className="text-xs font-medium text-emerald-400">Outdoor Exposure Timing</p>
              <p className="mt-0.5 text-sm font-medium text-white">
                Align runs and outdoor errands with low-AQI windows from the 24h forecast.
              </p>
            </div>
          </div>

          <div className="relative h-56 overflow-hidden rounded-xl border border-emerald-950 bg-[#0B1410]">
            {!filterImgFailed ? (
              <img
                src="/src/assets/images/graphic_pm_filtration_1797067041512.jpg"
                alt="Isometric cross-section schematic showing PM10 pre-filter and PM2.5 nanofiber filtration layers"
                referrerPolicy="no-referrer"
                onError={() => setFilterImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-[#0B1F17] to-[#060A08]" />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060A08]/90 via-[#060A08]/30 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4">
              <p className="text-xs font-medium text-emerald-400">Particulate Filtration Science</p>
              <p className="mt-0.5 text-sm font-medium text-white">
                Fine PM2.5 penetrates deep airways — HEPA &amp; N95 nanofiber media capture 95%+.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
