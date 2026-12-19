# Shortlist Evaluation Report

- **Eval Run ID:** `eval-a5c514a8`
- **Timestamp:** 2026-12-19T18:45:19.848Z
- **Mode:** `fallback` | **Index Version:** `onnx-bge-small-v1`
- **Dataset:** 5 eval JDs, 50 synthetic resumes
- **Inter-rater reliability (Labeler A vs B):** Cohen's κ = **0.697** (80% exact agreement across 50 pairs)
- **Pass Line (≥10% nDCG@10 gain, p < 0.05):** **NOT MET** (+6.5%, p = 0.012)

## Ablation Metrics (with 95% Bootstrap CI)

| Variant | Recall@50 | nDCG@10 (95% CI) | MRR | p95 Latency | Cost / 1k Rankings | Model | Tier | Fallback |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| BM25 | 1.0000 | 0.9053 [0.8191, 0.9693] | 0.9000 | 430 ms | $0.0000 | `okapi-bm25-local` | `tier-3-fallback` | No |
| Dense | 1.0000 | 0.9597 [0.9416, 0.9781] | 1.0000 | 2864 ms | $0.0000 | `Xenova/bge-small-en-v1.5` | `tier-2-local-onnx` | No |
| Hybrid (RRF) | 1.0000 | 0.9382 [0.9096, 0.9640] | 1.0000 | 2867 ms | $0.0000 | `rrf-k60 + Xenova/bge-small-en-v1.5` | `tier-2-local-onnx` | No |
| Hybrid + Rerank | 1.0000 | 0.9641 [0.9304, 0.9915] | 1.0000 | 2869 ms | $0.0000 | `local-overlap-rerank-fallback` | `tier-3-fallback` | Yes |

## Paired Significance Test

- **Comparison:** `Hybrid + Rerank` vs `BM25`
- **Delta nDCG@10:** +0.0588 (+6.5%)
- **Paired Bootstrap p-value:** 0.012 (significant at α=0.05)

## Fairness Slices (Experience Band — Hybrid + Rerank Top-5 Rate)

| Group | Sample Size | Mean Rank | Top-5 Rate | Parity | Flagged |
| --- | ---: | ---: | ---: | ---: | --- |
| 0–4 yrs | 9 | 6.89 | 22% | 0.44 | Yes |
| 5–7 yrs | 25 | 6.44 | 40% | 0.8 | No |
| 8+ yrs | 16 | 3.25 | 81% | 1.63 | Yes |

## Failure Analysis (Rerank vs BM25)

No queries regressed under Hybrid + Rerank compared to BM25.

## Fallback Notices

- Reranker fallback on "Staff ML Retrieval Engineer" (10 call(s): ENABLE_LOCAL_RERANKER is false; using Tier 3 local overlap reranker (set true to enable bge-reranker-base ONNX).)
- Reranker fallback on "Senior Frontend Architecture Engineer" (10 call(s): ENABLE_LOCAL_RERANKER is false; using Tier 3 local overlap reranker (set true to enable bge-reranker-base ONNX).)
- Reranker fallback on "Principal Security & AppSec Engineer" (10 call(s): ENABLE_LOCAL_RERANKER is false; using Tier 3 local overlap reranker (set true to enable bge-reranker-base ONNX).)
- Reranker fallback on "Senior Data Platform Engineer" (10 call(s): ENABLE_LOCAL_RERANKER is false; using Tier 3 local overlap reranker (set true to enable bge-reranker-base ONNX).)
- Reranker fallback on "Lead Product Systems Designer" (10 call(s): ENABLE_LOCAL_RERANKER is false; using Tier 3 local overlap reranker (set true to enable bge-reranker-base ONNX).)
