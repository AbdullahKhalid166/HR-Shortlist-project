export interface BootstrapCI {
  mean: number;
  low: number;
  high: number;
}

export interface PairedTestResult {
  baselineMean: number;
  candidateMean: number;
  diff: number;
  gainPct: number;
  pValue: number;
  significant: boolean;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function round4(n: number): number {
  return Number(n.toFixed(4));
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function recallAtK(rankedIds: string[], relevanceMap: Map<string, number>, k = 50): number {
  const totalRelevant = Array.from(relevanceMap.values()).filter((r) => r >= 1).length;
  if (totalRelevant === 0) return 0;
  const top = rankedIds.slice(0, k);
  let hits = 0;
  for (const id of top) {
    if ((relevanceMap.get(id) ?? 0) >= 1) hits += 1;
  }
  return hits / totalRelevant;
}

export function ndcgAtK(rankedIds: string[], relevanceMap: Map<string, number>, k = 10): number {
  const top = rankedIds.slice(0, k);
  let dcg = 0;
  for (let i = 0; i < top.length; i++) {
    const rel = relevanceMap.get(top[i]) ?? 0;
    dcg += (Math.pow(2, rel) - 1) / Math.log2(i + 2);
  }
  const idealRels = Array.from(relevanceMap.values())
    .sort((a, b) => b - a)
    .slice(0, k);
  let idcg = 0;
  for (let i = 0; i < idealRels.length; i++) {
    idcg += (Math.pow(2, idealRels[i]) - 1) / Math.log2(i + 2);
  }
  if (idcg === 0) return 0;
  return dcg / idcg;
}

export function mrr(rankedIds: string[], relevanceMap: Map<string, number>): number {
  for (let i = 0; i < rankedIds.length; i++) {
    if ((relevanceMap.get(rankedIds[i]) ?? 0) >= 1) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

/**
 * Exact Cohen's kappa across ordinal/categorical labels {0, 1, 2}.
 */
export function cohensKappa(pairs: { a: number; b: number }[]): {
  kappa: number;
  agreementPct: number;
  overlapCount: number;
} {
  const n = pairs.length;
  if (n === 0) return { kappa: 0, agreementPct: 0, overlapCount: 0 };
  const classes = [0, 1, 2];
  let agree = 0;
  const countA = new Map<number, number>();
  const countB = new Map<number, number>();

  for (const p of pairs) {
    if (p.a === p.b) agree += 1;
    countA.set(p.a, (countA.get(p.a) ?? 0) + 1);
    countB.set(p.b, (countB.get(p.b) ?? 0) + 1);
  }

  const po = agree / n;
  const pe = classes.reduce((sum, c) => {
    const pa = (countA.get(c) ?? 0) / n;
    const pb = (countB.get(c) ?? 0) / n;
    return sum + pa * pb;
  }, 0);

  const kappa = pe >= 1 ? 1 : (po - pe) / (1 - pe);
  return {
    kappa: round4(kappa),
    agreementPct: Math.round(po * 100),
    overlapCount: n,
  };
}

export function bootstrapCI(
  values: number[],
  iterations = 1000,
  seed = 42
): BootstrapCI {
  if (values.length === 0) return { mean: 0, low: 0, high: 0 };
  const baseMean = mean(values);
  if (values.length === 1) {
    return { mean: round4(baseMean), low: round4(baseMean), high: round4(baseMean) };
  }
  const rng = mulberry32(seed);
  const samples: number[] = [];
  for (let b = 0; b < iterations; b++) {
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[Math.floor(rng() * values.length)];
    }
    samples.push(sum / values.length);
  }
  samples.sort((a, b) => a - b);
  const low = samples[Math.floor(0.025 * (samples.length - 1))];
  const high = samples[Math.floor(0.975 * (samples.length - 1))];
  return {
    mean: round4(baseMean),
    low: round4(low),
    high: round4(high),
  };
}

/**
 * Paired bootstrap significance test comparing candidate vs baseline query-level scores.
 */
export function pairedBootstrapTest(
  baseline: number[],
  candidate: number[],
  iterations = 2000,
  seed = 1337
): PairedTestResult {
  const n = Math.min(baseline.length, candidate.length);
  if (n === 0) {
    return { baselineMean: 0, candidateMean: 0, diff: 0, gainPct: 0, pValue: 1, significant: false };
  }
  const diffs: number[] = [];
  for (let i = 0; i < n; i++) diffs.push(candidate[i] - baseline[i]);
  const bMean = mean(baseline.slice(0, n));
  const cMean = mean(candidate.slice(0, n));
  const obsDiff = cMean - bMean;
  const gainPct = bMean > 0 ? ((cMean - bMean) / bMean) * 100 : cMean > 0 ? 100 : 0;

  // Center diffs under null hypothesis H0: mean(diff) = 0
  const centered = diffs.map((d) => d - obsDiff);
  const rng = mulberry32(seed);
  let extreme = 0;
  for (let b = 0; b < iterations; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      s += centered[Math.floor(rng() * n)];
    }
    if (Math.abs(s / n) >= Math.abs(obsDiff)) {
      extreme += 1;
    }
  }
  const pValue = Math.min(1, (extreme + 1) / (iterations + 1));

  return {
    baselineMean: round4(bMean),
    candidateMean: round4(cMean),
    diff: round4(obsDiff),
    gainPct: Number(gainPct.toFixed(2)),
    pValue: round4(pValue),
    significant: pValue < 0.05 && obsDiff > 0,
  };
}
