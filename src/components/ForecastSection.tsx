import { useState } from 'react';
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { AlertCircle, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { formatHourLabel, type AqiTelemetryResponse } from '../types/airaware';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Filler,
  Legend
);

interface ForecastSectionProps {
  telemetry: AqiTelemetryResponse | null;
  loading: boolean;
}

export function ForecastSection({ telemetry, loading }: ForecastSectionProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const forecast = telemetry?.forecast;

  const labels = forecast
    ? [
        ...forecast.historicalSeries.map((pt) => formatHourLabel(pt.time)),
        ...forecast.forecastSeries.map((pt) => `+${formatHourLabel(pt.time)}`),
      ]
    : [];

  const historicalValues = forecast
    ? [
        ...forecast.historicalSeries.map((pt) => pt.usAqi),
        ...new Array<number | null>(forecast.forecastSeries.length).fill(null),
      ]
    : [];

  const anchorIndex = forecast ? forecast.historicalSeries.length - 1 : 0;
  const forecastValues = forecast
    ? forecast.historicalSeries
        .map((pt, idx) => (idx === anchorIndex ? pt.usAqi : null))
        .concat(forecast.forecastSeries.map((pt) => pt.predictedAqi))
    : [];

  const upperBandValues = forecast
    ? forecast.historicalSeries
        .map((pt, idx) => (idx === anchorIndex ? pt.usAqi : null))
        .concat(forecast.forecastSeries.map((pt) => pt.upperBound))
    : [];

  const chartData: ChartData<'line'> = {
    labels,
    datasets: [
      {
        label: 'Observed (Past 24h)',
        data: historicalValues,
        borderColor: '#94A3B8',
        backgroundColor: 'rgba(148, 163, 184, 0.08)',
        borderWidth: 2,
        pointRadius: 2,
        pointHoverRadius: 4,
        tension: 0.3,
        fill: false,
      },
      {
        label: 'ML Predicted AQI (Next 24h)',
        data: forecastValues,
        borderColor: '#10B981',
        backgroundColor: 'rgba(16, 185, 129, 0.16)',
        borderWidth: 2.5,
        pointRadius: 2.5,
        pointHoverRadius: 5,
        tension: 0.32,
        fill: true,
      },
      {
        label: 'Upper Uncertainty Bound',
        data: upperBandValues,
        borderColor: 'rgba(52, 211, 153, 0.35)',
        borderDash: [5, 5],
        borderWidth: 1.25,
        pointRadius: 0,
        tension: 0.32,
        fill: false,
      },
    ],
  };

  const chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        display: true,
        labels: {
          color: '#A7BDB1',
          usePointStyle: true,
          boxWidth: 8,
          font: {
            family: 'DM Sans, sans-serif',
            size: 12,
          },
        },
      },
      tooltip: {
        backgroundColor: '#0B1611',
        titleColor: '#FFFFFF',
        bodyColor: '#D1E3D9',
        borderColor: 'rgba(52, 211, 153, 0.35)',
        borderWidth: 1,
        padding: 10,
      },
    },
    scales: {
      x: {
        grid: {
          color: 'rgba(16, 185, 129, 0.07)',
        },
        ticks: {
          color: '#7B9688',
          maxTicksLimit: 10,
          font: {
            family: 'JetBrains Mono, monospace',
            size: 11,
          },
        },
      },
      y: {
        beginAtZero: true,
        grid: {
          color: 'rgba(16, 185, 129, 0.08)',
        },
        ticks: {
          color: '#8AA597',
          font: {
            family: 'JetBrains Mono, monospace',
            size: 11,
          },
        },
        title: {
          display: true,
          text: 'US AQI',
          color: '#7B9688',
          font: {
            size: 11,
          },
        },
      },
    },
  };

  const TrendIcon =
    forecast?.trendDirection === 'Rising'
      ? TrendingUp
      : forecast?.trendDirection === 'Improving'
        ? TrendingDown
        : Minus;

  return (
    <section id="forecast" className="border-b border-emerald-950/70 py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-400">
              Machine Learning Time-Series Forecast
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              24-Hour Air Quality Prediction
            </h2>
          </div>
          {forecast && (
            <p className="font-mono text-xs text-[#8AA597] tabular-nums">
              Trained on {forecast.trainingHours}h real history · {forecast.modelName}
            </p>
          )}
        </div>

        {loading && !forecast ? (
          <div className="mt-6 h-[380px] animate-pulse rounded-xl border border-emerald-950 bg-[#0B1410]" />
        ) : forecast ? (
          <div className="mt-6 space-y-5">
            {forecast.surgeAlert && (
              <div
                role="status"
                className="flex items-start gap-3 rounded-xl border border-orange-500/35 bg-orange-500/10 px-4 py-3 text-sm text-orange-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-400" />
                <div>
                  <span className="font-semibold">Increasing pollution trend detected:</span> Model
                  projects AQI reaching{' '}
                  <span className="font-mono font-semibold tabular-nums">{forecast.peakAqi}</span>{' '}
                  around{' '}
                  <span className="font-mono tabular-nums">
                    {formatHourLabel(forecast.peakTime)}
                  </span>
                  . Consider scheduling outdoor exercise before the peak window.
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Interactive Chart.js Canvas */}
              <div className="rounded-xl border border-emerald-950 bg-[#0B1410] p-5 lg:col-span-8">
                <div className="h-[340px] sm:h-[380px]">
                  <Line data={chartData} options={chartOptions} />
                </div>
              </div>

              {/* Model Diagnostics & Topographical Flow Graphic */}
              <div className="flex flex-col justify-between overflow-hidden rounded-xl border border-emerald-950 bg-[#0B1410] lg:col-span-4">
                <div className="relative h-36 w-full overflow-hidden border-b border-emerald-950 bg-[#060A08]">
                  {!imgFailed ? (
                    <img
                      src="/src/assets/images/graphic_ml_forecast_1797067041262.jpg"
                      alt="Emerald atmospheric wind stream vectors flowing across topographical contour terrain"
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#0B1F17] to-[#060A08]" />
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1410] via-[#0B1410]/35 to-transparent" />
                  <span className="absolute bottom-2.5 left-4 text-xs font-medium text-emerald-300">
                    Atmospheric Dispersion Model
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div>
                    <p className="text-xs font-medium text-[#8AA597]">Predicted 24h Trajectory</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <TrendIcon
                        className={`h-5 w-5 ${
                          forecast.trendDirection === 'Rising'
                            ? 'text-orange-400'
                            : forecast.trendDirection === 'Improving'
                              ? 'text-emerald-400'
                              : 'text-[#A7BDB1]'
                        }`}
                      />
                      <span className="font-display text-xl font-bold text-white">
                        {forecast.trendDirection}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#8AA597] tabular-nums">
                      Avg delta vs current:{' '}
                      {forecast.trendDelta >= 0 ? `+${forecast.trendDelta}` : forecast.trendDelta} AQI
                    </p>
                  </div>

                  <dl className="space-y-2.5 border-t border-emerald-950/90 pt-4 text-xs">
                    <div className="flex items-center justify-between">
                      <dt className="text-[#8AA597]">Peak Predicted AQI</dt>
                      <dd className="font-mono font-semibold text-white tabular-nums">
                        {forecast.peakAqi} ({formatHourLabel(forecast.peakTime)})
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#8AA597]">Historical Fit (R²)</dt>
                      <dd className="font-mono font-semibold text-emerald-400 tabular-nums">
                        {forecast.r2Score.toFixed(2)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#8AA597]">Validation RMSE</dt>
                      <dd className="font-mono font-semibold text-white tabular-nums">
                        {forecast.rmse} AQI
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#8AA597]">Validation MAE</dt>
                      <dd className="font-mono font-semibold text-white tabular-nums">
                        {forecast.mae} AQI
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-emerald-950 bg-[#0B1410] p-6 text-sm text-[#8AA597]">
            Select or search for a city above to run the 24-hour machine learning forecast.
          </div>
        )}
      </div>
    </section>
  );
}
