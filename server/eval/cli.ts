import { runEvaluationHarness } from './runner.ts';

async function main() {
  const forceFallback = process.argv.includes('--fallback');
  const summary = await runEvaluationHarness({ forceFallback });
  console.log(`\n[eval] Run ${summary.id} (${summary.mode}) — ${summary.queryCount} JDs, ${summary.candidateCount} synthetic resumes`);
  console.log(`[eval] Cohen's kappa (A vs B): ${summary.kappa.kappa} (${summary.kappa.agreementPct}% agreement, ${summary.kappa.overlapCount} pairs)`);
  for (const v of summary.variants) {
    console.log(
      `  ${v.name.padEnd(16)} Recall@50=${v.recallAt50.mean.toFixed(4)}  nDCG@10=${v.ndcgAt10.mean.toFixed(4)} [${v.ndcgAt10.low.toFixed(4)}, ${v.ndcgAt10.high.toFixed(4)}]  MRR=${v.mrr.mean.toFixed(4)}  p95=${v.p95LatencyMs}ms  cost/1k=$${v.costPer1kRankings.toFixed(4)}${v.usedFallback ? ' [fallback]' : ''}`
    );
  }
  console.log(
    `[eval] Hybrid+Rerank vs BM25: ${summary.significance.gainPct >= 0 ? '+' : ''}${summary.significance.gainPct}% nDCG@10, p=${summary.significance.pValue} -> ${summary.significance.passed ? 'PASS' : 'NOT MET'}`
  );
  if (summary.fallbackCalls.length > 0) {
    console.log(`[eval] Fallback calls (${summary.fallbackCalls.length}):`);
    for (const fb of summary.fallbackCalls) console.log(`  - ${fb}`);
  }
  console.log(`[eval] Wrote ${summary.artifacts.resultsJson} and ${summary.artifacts.reportMd}\n`);
}

main().catch((err) => {
  console.error('[eval] failed:', err);
  process.exit(1);
});
