export interface HourlyObservation {
  time: string;
  usAqi: number;
  pm25: number;
  pm10: number;
  co: number;
  no2: number;
  o3: number;
}

export interface ForecastPoint {
  time: string;
  predictedAqi: number;
  lowerBound: number;
  upperBound: number;
}

export interface MlForecastResult {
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
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const A = matrix.map((row) => [...row]);
  const b = [...rhs];

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }

    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [b[col], b[pivotRow]] = [b[pivotRow], b[col]];
    }

    const pivot = Math.abs(A[col][col]) < 1e-9 ? 1e-9 : A[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = A[r][col] / pivot;
      for (let c = col; c < n; c++) {
        A[r][c] -= factor * A[col][c];
      }
      b[r] -= factor * b[col];
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) {
      sum -= A[i][j] * x[j];
    }
    const diag = Math.abs(A[i][i]) < 1e-9 ? 1e-9 : A[i][i];
    x[i] = sum / diag;
  }
  return x;
}

function buildFeatureVector(
  series: number[],
  index: number,
  totalLength: number,
  hourOfDay: number,
  pm25BiasRatio: number
): number[] {
  const tNorm = index / Math.max(1, totalLength);
  const angle24 = (2 * Math.PI * hourOfDay) / 24;
  const angle12 = (4 * Math.PI * hourOfDay) / 24;

  const lag1 = series[index - 1] ?? series[index] ?? 30;
  const lag3 = series[index - 3] ?? lag1;
  const lag24 = series[index - 24] ?? lag1;

  let sum6 = 0;
  let count6 = 0;
  for (let k = 1; k <= 6; k++) {
    const idx = index - k;
    if (idx >= 0) {
      sum6 += series[idx];
      count6++;
    }
  }
  const rolling6 = count6 > 0 ? sum6 / count6 : lag1;

  return [
    1,
    tNorm,
    Math.sin(angle24),
    Math.cos(angle24),
    Math.sin(angle12),
    Math.cos(angle12),
    lag1 / 100,
    lag3 / 100,
    lag24 / 100,
    rolling6 / 100,
    pm25BiasRatio,
  ];
}

function parseHourFromIso(iso: string): number {
  const match = iso.match(/T(\d{2}):/);
  if (match) {
    return Number(match[1]) % 24;
  }
  return new Date(iso).getHours();
}

export function trainAndForecastAqi(
  observations: HourlyObservation[],
  currentAqi: number
): MlForecastResult {
  const cleanObs = observations.filter((obs) => Number.isFinite(obs.usAqi) && obs.usAqi >= 0);
  if (cleanObs.length < 30) {
    throw new Error('Insufficient historical air quality observations to train the prediction model.');
  }

  const ySeries = cleanObs.map((o) => o.usAqi);
  const startIdx = 24; // Need 24h lag lookback
  const X: number[][] = [];
  const y: number[] = [];

  for (let i = startIdx; i < cleanObs.length; i++) {
    const hour = parseHourFromIso(cleanObs[i].time);
    const pmRatio = cleanObs[i - 1].pm25 > 0 ? Math.min(3, cleanObs[i - 1].pm25 / 35) : 0.5;
    X.push(buildFeatureVector(ySeries, i, cleanObs.length, hour, pmRatio));
    y.push(ySeries[i]);
  }

  const featureCount = X[0].length;
  const lambda = 0.35; // L2 Ridge regularization to prevent overfitting
  const XtX: number[][] = Array.from({ length: featureCount }, () => new Array<number>(featureCount).fill(0));
  const Xty: number[] = new Array<number>(featureCount).fill(0);

  for (let r = 0; r < X.length; r++) {
    const row = X[r];
    const target = y[r];
    for (let i = 0; i < featureCount; i++) {
      Xty[i] += row[i] * target;
      for (let j = 0; j < featureCount; j++) {
        XtX[i][j] += row[i] * row[j];
      }
    }
  }

  // Regularize non-bias features
  for (let i = 1; i < featureCount; i++) {
    XtX[i][i] += lambda;
  }

  const weights = solveLinearSystem(XtX, Xty);

  // Evaluate model fit on historical training window
  const preds = X.map((row) => {
    let dot = 0;
    for (let i = 0; i < featureCount; i++) dot += row[i] * weights[i];
    return Math.max(5, Math.min(500, dot));
  });

  const meanY = y.reduce((acc, v) => acc + v, 0) / y.length;
  let ssRes = 0;
  let ssTot = 0;
  let absErr = 0;
  for (let i = 0; i < y.length; i++) {
    const err = y[i] - preds[i];
    ssRes += err * err;
    ssTot += (y[i] - meanY) * (y[i] - meanY);
    absErr += Math.abs(err);
  }

  const rmse = Math.round(Math.sqrt(ssRes / y.length) * 10) / 10;
  const mae = Math.round((absErr / y.length) * 10) / 10;
  const r2Score = ssTot > 1e-6 ? Math.max(0, Math.min(0.99, Math.round((1 - ssRes / ssTot) * 100) / 100)) : 0.75;

  // Recursive 24-hour forecast anchored to latest observation time
  const workingSeries = [...ySeries];
  const lastObs = cleanObs[cleanObs.length - 1];
  const lastPmRatio = lastObs.pm25 > 0 ? Math.min(3, lastObs.pm25 / 35) : 0.5;
  const lastHour = parseHourFromIso(lastObs.time);
  const lastTimestampMs = new Date(lastObs.time).getTime();

  const forecastSeries: ForecastPoint[] = [];
  for (let step = 1; step <= 24; step++) {
    const idx = workingSeries.length;
    const hour = (lastHour + step) % 24;
    const vec = buildFeatureVector(workingSeries, idx, cleanObs.length + 24, hour, lastPmRatio);
    let rawPred = 0;
    for (let i = 0; i < featureCount; i++) {
      rawPred += vec[i] * weights[i];
    }

    // Damped anchor blend at early steps for physical continuity with current sensor reading
    if (step === 1) {
      rawPred = 0.45 * currentAqi + 0.55 * rawPred;
    }

    const predictedAqi = Math.round(Math.max(5, Math.min(500, rawPred)));
    workingSeries.push(predictedAqi);

    const spread = Math.max(4, Math.round(rmse * (0.75 + step * 0.04)));
    const forecastIso = Number.isFinite(lastTimestampMs)
      ? new Date(lastTimestampMs + step * 3600 * 1000).toISOString()
      : new Date(Date.now() + step * 3600 * 1000).toISOString();

    forecastSeries.push({
      time: forecastIso,
      predictedAqi,
      lowerBound: Math.max(5, predictedAqi - spread),
      upperBound: Math.min(500, predictedAqi + spread),
    });
  }

  let peakPoint = forecastSeries[0];
  for (const pt of forecastSeries) {
    if (pt.predictedAqi > peakPoint.predictedAqi) {
      peakPoint = pt;
    }
  }

  const avgForecast = forecastSeries.reduce((acc, p) => acc + p.predictedAqi, 0) / forecastSeries.length;
  const trendDelta = Math.round(avgForecast - currentAqi);

  let trendDirection: 'Rising' | 'Improving' | 'Stable' = 'Stable';
  if (trendDelta >= 6 || peakPoint.predictedAqi - currentAqi >= 15) {
    trendDirection = 'Rising';
  } else if (trendDelta <= -6) {
    trendDirection = 'Improving';
  }

  const surgeAlert = peakPoint.predictedAqi - currentAqi >= 15 || (currentAqi < 101 && peakPoint.predictedAqi >= 101);

  return {
    modelName: 'Ridge Autoregressive Time-Series (L2 + 24h Diurnal Harmonics)',
    trainingHours: cleanObs.length,
    r2Score,
    rmse,
    mae,
    trendDirection,
    trendDelta,
    surgeAlert,
    peakAqi: peakPoint.predictedAqi,
    peakTime: peakPoint.time,
    historicalSeries: cleanObs.slice(-24).map((o) => ({
      time: o.time,
      usAqi: Math.round(o.usAqi),
    })),
    forecastSeries,
  };
}
