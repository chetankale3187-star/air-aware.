import { useState } from 'react';

export function AboutSection() {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <>
      <section id="about" className="py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[260px] overflow-hidden rounded-xl border border-emerald-950 bg-[#0B1410]">
                {!imgFailed ? (
                  <img
                    src="/src/assets/images/about_air_sensors_1797066727427.jpg"
                    alt="Dark anodized aluminum air quality monitoring station on an urban green rooftop"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[260px] items-center justify-center bg-gradient-to-br from-[#0B1F17] to-[#060A08] p-8 text-xs text-[#8AA597]">
                    AirAware Environmental Sensor Architecture
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 lg:col-span-7">
              <div>
                <p className="text-xs font-medium text-emerald-400">About AirAware</p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Turning Atmospheric Data Into Preventive Action
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#B0C6BA] sm:text-base">
                  AirAware combines open atmospheric satellite/ground assimilation, real-time
                  machine learning forecasting, and privacy-first architecture to help communities,
                  commuters, and sensitive populations anticipate air pollution before peak exposure
                  hits.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-emerald-950/90 pt-6 sm:grid-cols-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    01. Live Telemetry
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#8AA597]">
                    Streams live US AQI, PM2.5, PM10, CO, NO₂, and O₃ concentrations with zero
                    synthetic sample readings.
                  </p>
                </div>

                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    02. Time-Series ML
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#8AA597]">
                    Trains an L2 Ridge autoregressive model on 168 hours of local history to predict
                    24-hour pollution surges.
                  </p>
                </div>

                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    03. Environmental Impact
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#8AA597]">
                    Empowers cleaner urban mobility planning, respiratory protection, and transparent
                    neighborhood air accountability.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-emerald-950/80 bg-[#050806] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 text-xs text-[#7B9688] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold text-white">
              Air<span className="text-emerald-400">Aware</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Smart Air Pollution Monitoring &amp; Prediction System</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <a href="#dashboard" className="hover:text-white">
              Live AQI
            </a>
            <a href="#forecast" className="hover:text-white">
              24h Forecast
            </a>
            <a href="#map" className="hover:text-white">
              Pollution Map
            </a>
            <a href="#security" className="hover:text-white">
              Security
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
