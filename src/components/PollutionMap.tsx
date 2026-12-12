import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { getAqiBandMeta, type CityLocation, type RegionalStation } from '../types/airaware';

interface PollutionMapProps {
  activeLocation: CityLocation;
  stations: RegionalStation[];
  loading: boolean;
  error: string | null;
  onSelectCoordinates: (lat: number, lon: number, label: string) => void;
}

export function PollutionMap({
  activeLocation,
  stations,
  loading,
  error,
  onSelectCoordinates,
}: PollutionMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [activeLocation.lat, activeLocation.lon],
      zoom: 9,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    map.setView([activeLocation.lat, activeLocation.lon], 9, { animate: true });
    group.clearLayers();

    stations.forEach((station) => {
      const band = getAqiBandMeta(station.usAqi);
      const isCenter = station.id === 'grid-0';

      const marker = L.circleMarker([station.lat, station.lon], {
        radius: isCenter ? 14 : 10,
        color: isCenter ? '#FFFFFF' : band.hex,
        weight: isCenter ? 2.5 : 1.5,
        fillColor: band.hex,
        fillOpacity: isCenter ? 0.85 : 0.7,
      });

      const popupContainer = document.createElement('div');
      popupContainer.className = 'min-w-[180px] space-y-1.5 text-xs';

      const title = document.createElement('div');
      title.className = 'font-semibold text-white';
      title.textContent = isCenter ? activeLocation.name : `${activeLocation.name} · ${station.label}`;

      const aqiRow = document.createElement('div');
      aqiRow.className = 'font-mono text-sm font-bold';
      aqiRow.style.color = band.hex;
      aqiRow.textContent = `US AQI ${station.usAqi} (${band.shortLabel})`;

      const details = document.createElement('div');
      details.className = 'text-[#A7BDB1]';
      details.textContent = `Dominant: ${station.dominantPollutant} · PM2.5 ${station.pm25} µg/m³`;

      popupContainer.appendChild(title);
      popupContainer.appendChild(aqiRow);
      popupContainer.appendChild(details);

      if (!isCenter) {
        const switchBtn = document.createElement('button');
        switchBtn.type = 'button';
        switchBtn.className =
          'mt-1.5 w-full rounded bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-[#04100A] hover:bg-emerald-400 cursor-pointer';
        switchBtn.textContent = 'Inspect This Sector';
        switchBtn.onclick = () => {
          onSelectCoordinates(station.lat, station.lon, `${activeLocation.name} (${station.label})`);
        };
        popupContainer.appendChild(switchBtn);
      }

      marker.bindPopup(popupContainer);
      marker.addTo(group);
    });
  }, [activeLocation, stations, onSelectCoordinates]);

  return (
    <section id="map" className="border-b border-emerald-950/70 py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-400">Spatial Hotspot Telemetry</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Regional Pollution Map
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#A7BDB1]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Good (0–50)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Moderate (51–100)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Sensitive (101–150)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Unhealthy (151+)
            </span>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            {error}
          </p>
        )}

        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="relative overflow-hidden rounded-xl border border-emerald-950 bg-[#0B1410] lg:col-span-8">
            <div ref={mapContainerRef} className="h-[380px] w-full sm:h-[430px]" />
            {loading && (
              <div className="pointer-events-none absolute right-3 top-3 z-[400] rounded-md border border-emerald-900 bg-[#060A08]/90 px-3 py-1.5 text-xs text-emerald-300">
                Updating regional grid...
              </div>
            )}
          </div>

          {/* Regional Sector Readings Table */}
          <div className="flex flex-col justify-between rounded-xl border border-emerald-950 bg-[#0B1410] p-5 lg:col-span-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Nearby Sector Readings
              </h3>
              <p className="mt-1 text-xs text-[#8AA597]">
                Click any surrounding monitoring point to switch active telemetry.
              </p>

              <div className="mt-4 max-h-[320px] divide-y divide-emerald-950/90 overflow-y-auto pr-1">
                {stations.length === 0 ? (
                  <p className="py-6 text-xs text-[#8AA597]">
                    {loading ? 'Loading regional stations...' : 'No regional stations available.'}
                  </p>
                ) : (
                  stations.map((station) => {
                    const band = getAqiBandMeta(station.usAqi);
                    return (
                      <button
                        key={station.id}
                        type="button"
                        onClick={() =>
                          onSelectCoordinates(
                            station.lat,
                            station.lon,
                            station.id === 'grid-0'
                              ? activeLocation.name
                              : `${activeLocation.name} (${station.label})`
                          )
                        }
                        className="flex w-full items-center justify-between py-2.5 text-left transition-colors hover:bg-emerald-950/40 px-2 rounded-md cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-medium text-white">{station.label}</div>
                          <div className="font-mono text-[11px] text-[#7B9688] tabular-nums">
                            {station.dominantPollutant} · PM2.5 {station.pm25}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className={`font-mono text-sm font-bold tabular-nums ${band.textClass}`}>
                            {station.usAqi}
                          </div>
                          <div className="text-[11px] text-[#8AA597]">{band.shortLabel}</div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
