import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, LocateFixed, Search, Loader2 } from 'lucide-react';
import type { CityLocation } from '../types/airaware';

interface HeroSectionProps {
  activeLocation: CityLocation;
  onSelectLocation: (loc: CityLocation) => void;
  onUseGeolocation: () => void;
  geoLoading: boolean;
}

export function HeroSection({
  activeLocation,
  onSelectLocation,
  onUseGeolocation,
  geoLoading,
}: HeroSectionProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CityLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
        const data = (await res.json()) as { locations?: CityLocation[]; error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'City lookup failed.');
        }
        setResults(data.locations ?? []);
        setDropdownOpen(true);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Unable to search cities.');
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [query]);

  return (
    <section id="overview" className="relative overflow-hidden border-b border-emerald-950/70">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Content Column */}
          <div className="flex flex-col justify-between gap-8 lg:col-span-6">
            <div>
              <p className="text-xs font-medium tracking-wide text-emerald-400">
                Smart Air Pollution Monitoring · 24h ML Forecasting
              </p>

              <h1 className="mt-4 font-display text-[clamp(2.35rem,4.2vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-white [text-wrap:balance]">
                Breathe Smarter, Live Better.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#A7BDB1] sm:text-lg">
                Track real-time atmospheric pollutants, forecast air quality spikes 24 hours ahead
                with Ridge time-series regression, and receive tailored respiratory guidance for any
                city worldwide.
              </p>
            </div>

            {/* Interactive City Search + Primary CTA */}
            <div className="space-y-4">
              <div ref={containerRef} className="relative">
                <label htmlFor="city-search-input" className="sr-only">
                  Search city for live air quality
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#739080]" />
                    <input
                      id="city-search-input"
                      type="text"
                      value={query}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        if (e.target.value.trim().length >= 2) setDropdownOpen(true);
                      }}
                      onFocus={() => {
                        if (results.length > 0) setDropdownOpen(true);
                      }}
                      placeholder="Search any city (e.g. Tokyo, Bengaluru, London)..."
                      className="min-h-[44px] w-full rounded-lg border border-emerald-900/80 bg-[#0B1410] pl-10 pr-10 text-sm text-white placeholder-[#6D897A] transition-colors focus:border-emerald-400 focus:outline-none"
                    />
                    {searching && (
                      <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-emerald-400" />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={onUseGeolocation}
                    disabled={geoLoading}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-emerald-900/80 bg-[#0B1410] px-4 py-2.5 text-sm font-medium text-[#D1E3D9] transition-colors hover:border-emerald-500/60 hover:text-white disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    {geoLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                    ) : (
                      <LocateFixed className="h-4 w-4 text-emerald-400" />
                    )}
                    <span>Use My Location</span>
                  </button>
                </div>

                {dropdownOpen && (results.length > 0 || searchError || (query.trim().length >= 2 && !searching)) && (
                  <div className="absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-lg border border-emerald-900/90 bg-[#0A130F] shadow-2xl">
                    {searchError ? (
                      <p className="px-4 py-3 text-xs text-red-400">{searchError}</p>
                    ) : results.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-[#8AA597]">
                        No matching locations found for "{query.trim()}".
                      </p>
                    ) : (
                      <ul role="listbox" className="divide-y divide-emerald-950/80">
                        {results.map((city) => (
                          <li key={city.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectLocation(city);
                                setQuery('');
                                setDropdownOpen(false);
                              }}
                              className="flex w-full items-center justify-between px-4 py-2.5 text-left transition-colors hover:bg-emerald-950/60 cursor-pointer"
                            >
                              <span className="text-sm font-medium text-white">
                                {city.name}
                                {city.region ? `, ${city.region}` : ''}
                              </span>
                              <span className="font-mono text-xs text-[#8AA597] tabular-nums">
                                {city.country} · {city.lat.toFixed(2)}, {city.lon.toFixed(2)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <a
                  href="#dashboard"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-[#04100A] transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <span>Explore Air Quality</span>
                  <ArrowDownRight className="h-4 w-4" />
                </a>

                <p className="text-xs text-[#8AA597]">
                  Active station: <span className="font-medium text-white">{activeLocation.name}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums">
                    {activeLocation.lat.toFixed(2)}, {activeLocation.lon.toFixed(2)}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Right Visual Carrier (16:9 atmospheric photography with measured scrim) */}
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] overflow-hidden rounded-xl border border-emerald-900/70 bg-[#0A1410]">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/hero_airaware_canopy_1797066727121.jpg"
                  alt="Misty forest canopy and atmospheric monitoring station overlooking a mountain valley at twilight"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover lg:min-h-[360px]"
                />
              ) : (
                <div className="flex h-full min-h-[320px] items-center justify-center bg-gradient-to-br from-[#0B1F17] via-[#060A08] to-[#0D281D] p-8">
                  <p className="text-sm text-[#9AB3A6]">AirAware Atmospheric Telemetry Network</p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060A08]/85 via-[#060A08]/25 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#C8DBD0]">
                <span>Open-Meteo CAMS Telemetry · Ridge Regression ML</span>
                <span className="font-mono tabular-nums text-emerald-300">24h Horizon</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
