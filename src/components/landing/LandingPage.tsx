import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Cpu,
  FileSearch,
  Quote,
  Scale,
  SearchCheck,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AGENT_TEAM,
  ASSETS,
  PIPELINE_STAGES,
  TESTIMONIALS,
  TRUST_LOGOS,
} from '@/src/constants/ui';
import { EASE_IO, SPRING_SETTLE } from '@/src/theme/tokens';
import type { AppPage, Candidate } from '@/src/types/ats';
import {
  AnimatedNumber,
  AvatarWell,
  NeuButton,
  NeuCard,
  ScoreRing,
} from '@/src/components/ui/NeuPrimitives';
import {
  ConfettiBurst,
  ScrollProgressBar,
  TiltCard,
} from '@/src/components/ui/MotionPrimitives';
import { LandingNav, ShortlistMark } from '@/src/components/layout/Navigation';

const HERO_WORDS: { text: string; serif?: boolean }[] = [
  { text: 'Find' },
  { text: 'the' },
  { text: 'right' },
  { text: 'candidates,', serif: true },
  { text: 'before' },
  { text: 'your' },
  { text: 'inbox', serif: true },
  { text: 'does.' },
];

const AGENT_ICONS = [
  SlidersHorizontal,
  FileSearch,
  SearchCheck,
  Cpu,
  CheckCircle2,
  ShieldCheck,
];

export const LandingPage: React.FC<{
  topCandidates: Candidate[];
  dark: boolean;
  onToggleDark: () => void;
  onNavigate: (page: AppPage) => void;
  onSelectCandidate: (candidateId: string) => void;
  onOpenBookDemo: () => void;
}> = ({
  topCandidates,
  dark,
  onToggleDark,
  onNavigate,
  onSelectCandidate,
  onOpenBookDemo,
}) => {
  const [selectedStageIdx, setSelectedStageIdx] = useState(0);
  const [deskFailed, setDeskFailed] = useState(false);
  const [demoSigned, setDemoSigned] = useState(false);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 30, active: false });

  const activeStage = PIPELINE_STAGES[selectedStageIdx];

  const handleJumpSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen text-[var(--text-primary)] overflow-x-hidden">
      <ScrollProgressBar />
      <LandingNav
        dark={dark}
        onToggleDark={onToggleDark}
        onNavigate={onNavigate}
        onJumpSection={handleJumpSection}
      />

      {/* ==================== HERO (with dark cursor-follow spotlight) ==================== */}
      <section
        id="features"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setSpotlight({
            x: ((e.clientX - rect.left) / rect.width) * 100,
            y: ((e.clientY - rect.top) / rect.height) * 100,
            active: true,
          });
        }}
        onMouseLeave={() => setSpotlight((s) => ({ ...s, active: false }))}
        className="page-container landing-hero relative"
      >
        {/* Cursor-follow soft yellow spotlight in dark mode */}
        {dark && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: spotlight.active ? 1 : 0.45,
              background: `radial-gradient(circle 420px at ${spotlight.x}% ${spotlight.y}%, rgba(245,197,24,0.11), transparent 70%)`,
            }}
          />
        )}

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Stats */}
          <motion.div
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.42, delay: 0.35, ease: EASE_IO }}
            className="hidden lg:flex lg:col-span-2 flex-col gap-4 staging-group"
          >
            <NeuCard variant="hover" radius="md" className="p-5 staging-item">
              <div className="font-display font-extrabold text-3xl tracking-tight">
                <AnimatedNumber value={3} suffix="x" />
              </div>
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                faster screening per role
              </p>
            </NeuCard>
            <NeuCard variant="inset" radius="md" className="p-5 staging-item">
              <div className="font-display font-extrabold text-2xl tracking-tight">
                <AnimatedNumber value={100} suffix="%" />
              </div>
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                human-signed decisions
              </p>
            </NeuCard>
          </motion.div>

          {/* Center Star Headline */}
          <div className="lg:col-span-8 text-center">
            <h1
              className="font-display font-extrabold tracking-[-0.03em] leading-[1.06] mx-auto"
              style={{ fontSize: 'clamp(2.4rem, 5.2vw, 6rem)', textWrap: 'balance' }}
            >
              {HERO_WORDS.map((word, idx) => (
                <motion.span
                  key={word.text + idx}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.42,
                    delay: word.serif ? 0.48 + (idx > 4 ? 0.08 : 0) : 0.08 + idx * 0.04,
                    ease: EASE_IO,
                  }}
                  className={`inline-block mr-[0.26em] ${
                    word.serif
                      ? 'font-serif-editorial serif-gradient text-[1.18em] tracking-normal underline decoration-[#F5C518] decoration-[3px] underline-offset-[6px]'
                      : ''
                  }`}
                >
                  {word.text}
                </motion.span>
              ))}
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.56, ease: EASE_IO }}
              className="mt-6 text-base sm:text-lg text-[var(--text-secondary)] max-w-xl mx-auto leading-relaxed"
            >
              Upload a job description and a stack of resumes. Six specialized agents rank every
              applicant with verbatim evidence spans — while a human signs every call.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, delay: 0.65, ease: EASE_IO }}
              className="mt-9 flex flex-wrap items-center justify-center gap-4"
            >
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-3 rounded-[28px] bg-[#F5C518] blur-2xl animate-hero-glow"
                />
                <NeuButton
                  variant="primary"
                  size="lg"
                  magnetic
                  onClick={() => onNavigate('dashboard')}
                  className="relative"
                >
                  Try it free
                  <ArrowRight className="w-4 h-4 arrow-shoot" />
                </NeuButton>
              </div>
              <NeuButton variant="default" size="lg" magnetic onClick={onOpenBookDemo}>
                <Calendar className="w-4 h-4 text-[var(--text-secondary)]" />
                Book a demo
              </NeuButton>
            </motion.div>

            {/* Mobile stat strip */}
            <div className="mt-10 grid grid-cols-3 gap-3 lg:hidden">
              {[
                { v: 3, s: 'x', l: 'faster' },
                { v: 87, s: '%', l: 'must-haves' },
                { v: 300, s: '', l: 'ranked / s' },
              ].map((st) => (
                <NeuCard key={st.l} variant="raised-sm" radius="sm" className="p-3.5 text-center">
                  <div className="font-display font-extrabold text-xl">
                    <AnimatedNumber value={st.v} suffix={st.s} />
                  </div>
                  <p className="font-mono-metric text-[10px] text-[var(--text-secondary)] mt-1">
                    {st.l}
                  </p>
                </NeuCard>
              ))}
            </div>
          </div>

          {/* Right Stats */}
          <motion.div
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.42, delay: 0.4, ease: EASE_IO }}
            className="hidden lg:flex lg:col-span-2 flex-col gap-4 staging-group"
          >
            <NeuCard variant="hover" radius="md" className="p-5 staging-item">
              <div className="font-display font-extrabold text-3xl tracking-tight">
                <AnimatedNumber value={87} suffix="%" />
              </div>
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                must-haves caught pass one
              </p>
            </NeuCard>
            <NeuCard variant="inset" radius="md" className="p-5 staging-item">
              <div className="font-display font-extrabold text-2xl tracking-tight">
                <AnimatedNumber value={300} />
              </div>
              <p className="font-mono-metric text-[11px] text-[var(--text-secondary)] mt-1 leading-snug">
                resumes ranked in seconds
              </p>
            </NeuCard>
          </motion.div>
        </div>

        {/* 3 Floating Hero Preview Cards (with TiltCard + yellow center glow + Staging) */}
        <div className="relative mt-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[56%] h-[78%] rounded-full"
            style={{
              background: dark
                ? 'radial-gradient(circle, rgba(245,197,24,0.16) 0%, transparent 70%)'
                : 'radial-gradient(circle, rgba(245,197,24,0.20) 0%, transparent 70%)',
              filter: 'blur(68px)',
            }}
          />

          <div className="landing-preview-grid relative gap-6 items-stretch staging-group">
            {/* Left Card */}
            <motion.div
              initial={{ opacity: 0, y: 26 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SETTLE, delay: 0.7 }}
              className="flex staging-item rounded-[28px]"
            >
              <TiltCard className="w-full flex rounded-[28px]">
                <NeuCard
                  variant="raised-lg"
                  radius="lg"
                  className="p-6 flex flex-col justify-between w-full cursor-pointer"
                  onClick={() => onNavigate('shortlist')}
                >
                  <div>
                    <div className="flex items-center justify-between mb-4 font-mono-metric text-[11px] text-[var(--text-secondary)]">
                      <span>Ranked shortlist</span>
                      <span>{topCandidates.length > 0 ? `${topCandidates.length} top matches` : 'Live workspace'}</span>
                    </div>
                    <div className="space-y-3">
                      {topCandidates.length === 0 ? (
                        <div className="neu-inset-sm rounded-[18px] p-5 text-center space-y-2">
                          <p className="font-display font-bold text-sm text-[var(--text-primary)]">
                            Evidence-ranked shortlist
                          </p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Sign in to run the 6-agent pipeline on the seeded sample role or upload resumes.
                          </p>
                        </div>
                      ) : (
                        topCandidates.slice(0, 3).map((cand, idx) => (
                          <button
                            key={cand.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectCandidate(cand.id);
                            }}
                            className="w-full neu-raised-sm rounded-[18px] p-3 flex items-center justify-between gap-3 hover:translate-y-[-2px] transition-transform cursor-pointer text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono-metric text-xs font-semibold text-[var(--text-secondary)] w-4">
                                {idx + 1}
                              </span>
                              <AvatarWell name={cand.name} initials={cand.initials} avatarUrl={cand.avatarUrl} size="sm" />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate">{cand.name}</p>
                                <p className="text-[11px] text-[var(--text-secondary)] truncate">
                                  {cand.sources.join(' · ')}
                                </p>
                              </div>
                            </div>
                            <ScoreRing score={cand.score} size={42} stroke={4} delay={0.78 + idx * 0.08} highlightYellow={idx === 0} />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="group mt-5 flex items-center justify-between text-xs font-semibold">
                    <span>Inspect evidence drawer</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)] arrow-shoot" />
                  </div>
                </NeuCard>
              </TiltCard>
            </motion.div>

            {/* Center Featured Glass Card */}
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SETTLE, delay: 0.78 }}
              className="flex lg:-mt-4 lg:mb-4 staging-item rounded-[28px]"
            >
              <TiltCard className="w-full flex rounded-[28px]">
                <NeuCard
                  variant="glass"
                  radius="lg"
                  className="p-6 flex flex-col justify-between w-full cursor-pointer border-[#F5C518]/25"
                  onClick={() => topCandidates[0] && onSelectCandidate(topCandidates[0].id)}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                          Match calibration
                        </span>
                        <div className="flex items-baseline gap-2.5 mt-1">
                          <span className="font-display font-extrabold text-5xl tracking-tight tabular-nums">
                            94
                          </span>
                          <span className="text-xs font-semibold text-[#0F6A4A] dark:text-[#34D399]">
                            +16 vs keyword
                          </span>
                        </div>
                      </div>
                      <ScoreRing score={94} size={58} stroke={5} delay={0.82} highlightYellow />
                    </div>

                    <div className="neu-inset rounded-[20px] p-3 mt-5 h-[168px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={
                            topCandidates.length > 0
                              ? topCandidates.slice(0, 5).map((c, idx) => ({
                                  batch: `#${idx + 1}`,
                                  score: c.score,
                                  baseline: Math.max(40, c.score - 14),
                                }))
                              : [
                                  { batch: 'S1', score: 62, baseline: 48 },
                                  { batch: 'S2', score: 71, baseline: 51 },
                                  { batch: 'S3', score: 80, baseline: 54 },
                                  { batch: 'S4', score: 88, baseline: 56 },
                                  { batch: 'S5', score: 94, baseline: 58 },
                                ]
                          }
                          margin={{ top: 10, right: 8, left: -24, bottom: 0 }}
                        >
                          <XAxis dataKey="batch" tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                          <YAxis domain={[40, 100]} tick={{ fontSize: 10, fill: 'var(--text-secondary)', fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} />
                          <Tooltip cursor={{ stroke: '#F5C518', strokeDasharray: '4 4' }} />
                          <Line type="monotone" dataKey="baseline" name="Baseline" stroke="var(--text-muted)" strokeWidth={2} strokeDasharray="4 4" dot={false} />
                          <Line type="monotone" dataKey="score" name="Shortlist" stroke="#F5C518" strokeWidth={3.5} dot={{ r: 3.5, fill: 'var(--surface)', stroke: '#F5C518', strokeWidth: 2 }} activeDot={{ r: 6.5, fill: '#F5C518', stroke: '#1B1F24', strokeWidth: 2 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <p className="mt-4 text-xs text-[var(--text-secondary)] leading-relaxed">
                    Hybrid BM25 + dense vector recall with cross-encoder reranking verified against
                    verbatim citations.
                  </p>
                </NeuCard>
              </TiltCard>
            </motion.div>

            {/* Right Card */}
            <motion.div
              initial={{ opacity: 0, y: 26 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SETTLE, delay: 0.86 }}
              className="flex staging-item rounded-[28px]"
            >
              <TiltCard className="w-full flex rounded-[28px]">
                <NeuCard
                  variant="raised-lg"
                  radius="lg"
                  className="p-6 flex flex-col justify-between w-full cursor-pointer"
                  onClick={() => onNavigate('agent-run')}
                >
                  <div>
                    <div className="flex items-center justify-between mb-4 font-mono-metric text-[11px] text-[var(--text-secondary)]">
                      <span>Agent pipeline</span>
                      <span>12.0s total</span>
                    </div>
                    <div className="space-y-2.5">
                      {PIPELINE_STAGES.slice(0, 6).map((step, i) => (
                        <div key={step.id} className="flex items-center justify-between gap-3 py-1">
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 h-6 rounded-[9px] flex items-center justify-center font-mono-metric text-[10px] font-semibold shrink-0 ${
                                i === 4
                                  ? 'bg-[#F5C518] text-[#1B1F24] pulse-yellow'
                                  : 'neu-silver-well'
                              }`}
                            >
                              {step.order}
                            </span>
                            <span className="text-sm font-semibold truncate">{step.agentName}</span>
                          </div>
                          <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                            {step.durationLabel}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="group mt-5 flex items-center justify-between text-xs font-semibold">
                    <span>Open live trace view</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)] arrow-shoot" />
                  </div>
                </NeuCard>
              </TiltCard>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ==================== MARQUEE TRUST STRIP ==================== */}
      <section className="page-container landing-section-tight">
        <div className="marquee-wrap neu-inset rounded-[22px] py-5 overflow-hidden">
          <div className="marquee-track flex items-center gap-14 px-8">
            {[...TRUST_LOGOS, ...TRUST_LOGOS].map((brand, idx) => (
              <span
                key={brand + idx}
                className="font-display font-bold text-sm tracking-tight text-[var(--text-secondary)] whitespace-nowrap"
              >
                {brand}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 6-STEP PIPELINE ==================== */}
      <section id="pipeline" className="page-container landing-section">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.42, ease: EASE_IO }}
          className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10"
        >
          <div className="max-w-xl">
            <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-2">
              Six-step ranking pipeline
            </p>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight leading-tight">
              Every score traces back to a{' '}
              <span className="font-serif-editorial serif-gradient text-[1.15em]">readable</span>{' '}
              pose.
            </h2>
          </div>
          <NeuButton magnetic onClick={() => onNavigate('agent-run')}>
            Simulate full run
            <ArrowRight className="w-4 h-4 arrow-shoot" />
          </NeuButton>
        </motion.div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6 staging-group">
          {PIPELINE_STAGES.slice(0, 6).map((stage, idx) => {
            const active = selectedStageIdx === idx;
            return (
              <button
                key={stage.id}
                onClick={() => setSelectedStageIdx(idx)}
                className={`staging-item p-4 rounded-[20px] text-left cursor-pointer ${
                  active ? 'neu-inset ring-2 ring-[#F5C518]/80' : 'neu-raised-hover'
                }`}
              >
                <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
                  0{stage.order}
                </span>
                <p className="font-display font-bold text-sm mt-1">{stage.label}</p>
                <p className="text-[11px] text-[var(--text-secondary)] truncate">{stage.agentName}</p>
              </button>
            );
          })}
        </div>

        <motion.div key={activeStage.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: EASE_IO }}>
          <NeuCard variant="raised-lg" radius="lg" className="p-6 sm:p-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7">
                <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-2">
                  Step 0{activeStage.order} · {activeStage.modelId} · {activeStage.durationLabel}
                </p>
                <h3 className="font-display font-bold text-2xl">{activeStage.agentName} Agent</h3>
                <p className="text-sm sm:text-base text-[var(--text-secondary)] mt-3 leading-relaxed">
                  {activeStage.detail}
                </p>
              </div>
              <div className="lg:col-span-5 neu-inset rounded-[22px] p-5 space-y-3">
                <p className="font-mono-metric text-[11px] text-[var(--text-secondary)]">Stage outputs</p>
                {activeStage.outputs.map((out) => (
                  <div key={out} className="flex items-center gap-2.5 text-sm">
                    <CheckCircle2 className="w-4 h-4 text-[#0F6A4A] dark:text-[#34D399] shrink-0" />
                    <span>{out}</span>
                  </div>
                ))}
              </div>
            </div>
          </NeuCard>
        </motion.div>
      </section>

      {/* ==================== AGENT TEAM (Staging + 3D Tilt) ==================== */}
      <section id="agents" className="page-container landing-section">
        <div className="max-w-xl mb-12">
          <p className="font-mono-metric text-xs text-[var(--text-secondary)] mb-2">Specialized agent team</p>
          <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight">
            Six focused specialists, zero{' '}
            <span className="font-serif-editorial serif-gradient text-[1.15em]">black boxes.</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 staging-group">
          {AGENT_TEAM.map((agent, idx) => {
            const Icon = AGENT_ICONS[idx % AGENT_ICONS.length];
            return (
              <div key={agent.name} className="staging-item rounded-[28px] transition-all duration-200">
                <TiltCard className="h-full rounded-[28px]">
                  <NeuCard variant="raised" radius="lg" className="p-6 flex flex-col justify-between gap-5 h-full">
                    <div>
                      <div className="flex items-center justify-between mb-5">
                        <div className="w-12 h-12 rounded-[16px] neu-silver-well flex items-center justify-center">
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">0{idx + 1}</span>
                      </div>
                      <h3 className="font-display font-bold text-lg">{agent.name}</h3>
                      <p className="text-xs font-medium text-[var(--text-secondary)] mt-0.5">{agent.role}</p>
                      <p className="text-sm text-[var(--text-secondary)] mt-3 leading-relaxed">{agent.desc}</p>
                    </div>
                    <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between">
                      <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">{agent.model}</span>
                      <button onClick={() => onNavigate('models')} className="text-xs font-semibold hover:text-[#F5C518] cursor-pointer transition-colors">
                        Model card
                      </button>
                    </div>
                  </NeuCard>
                </TiltCard>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==================== HUMAN DECIDES TRUST SECTION ==================== */}
      <section className="page-container landing-section">
        <NeuCard variant="raised-lg" radius="lg" className="p-6 sm:p-10 lg:p-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-mono-metric text-[var(--text-secondary)]">
                <UserCheck className="w-4 h-4 text-[#F5C518]" />
                <span>Human-in-the-loop by architecture</span>
              </div>
              <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight leading-tight">
                Agents shortlist. A{' '}
                <span className="font-serif-editorial serif-gradient text-[1.16em] underline decoration-[#F5C518] decoration-[3px] underline-offset-[6px]">
                  human
                </span>{' '}
                decides.
              </h2>
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                Shortlist never auto-rejects applicants. Every approval, hold, or rejection requires
                a named signature written to an immutable audit trail.
              </p>

              <div className="relative neu-inset rounded-[22px] p-4 space-y-3">
                <ConfettiBurst active={demoSigned} />
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">Decision preview</p>
                    <p className="font-display font-bold text-sm">
                      {topCandidates[0] ? `${topCandidates[0].name} · Score ${topCandidates[0].score}` : 'Candidate approval gate'}
                    </p>
                  </div>
                  <button
                    onClick={() => setDemoSigned((s) => !s)}
                    className={`px-4 py-2 rounded-[14px] text-xs font-bold transition-all cursor-pointer ${
                      demoSigned ? 'bg-[#0F6A4A] text-white' : 'neu-btn-yellow'
                    }`}
                  >
                    {demoSigned ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 stroke-[3]" /> Signed by reviewer
                      </span>
                    ) : (
                      'Tap to sign approval'
                    )}
                  </button>
                </div>
                <div className="neu-divider" />
                <div className="flex items-center justify-between font-mono-metric text-[10px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Scale className="w-3 h-3" /> rerank-cross-2.1 · critic-evidence-4
                  </span>
                  <span>{demoSigned ? 'Logged to audit' : 'Awaiting signature'}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="neu-inset rounded-[26px] p-3 overflow-hidden">
                {!deskFailed ? (
                  <img
                    src={ASSETS.humanReviewDesk}
                    alt="Sunlit modern hiring team review desk with printed resumes and a yellow bookmark"
                    referrerPolicy="no-referrer"
                    onError={() => setDeskFailed(true)}
                    className="w-full h-[300px] sm:h-[360px] object-cover rounded-[20px]"
                  />
                ) : (
                  <div className="w-full h-[300px] sm:h-[360px] rounded-[20px] flex items-center justify-center">
                    <UserCheck className="w-10 h-10" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </NeuCard>
      </section>

      {/* ==================== TESTIMONIALS ==================== */}
      <section className="page-container landing-section">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 staging-group">
          {TESTIMONIALS.map((t) => (
            <NeuCard key={t.author} variant="hover" radius="lg" className="p-6 flex flex-col justify-between gap-6 staging-item">
              <div>
                <Quote className="w-5 h-5 text-[#F5C518] mb-3" />
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">{t.quote}</p>
              </div>
              <div className="flex items-center gap-3">
                <AvatarWell name={t.author} initials={t.initials} size="sm" />
                <div>
                  <p className="font-display font-bold text-xs">{t.author}</p>
                  <p className="text-[11px] text-[var(--text-secondary)]">{t.role}</p>
                </div>
              </div>
            </NeuCard>
          ))}
        </div>
      </section>

      {/* ==================== FINAL CTA BAND ==================== */}
      <section className="page-container landing-section">
        <NeuCard variant="raised-lg" radius="lg" className="p-8 sm:p-12 text-center space-y-5 relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-96 h-48 rounded-full bg-[#F5C518]/20 blur-[68px]" />
          <h2 className="relative font-display font-extrabold text-3xl sm:text-4xl tracking-tight">
            Ready to review evidence, not{' '}
            <span className="font-serif-editorial serif-gradient text-[1.15em]">noise?</span>
          </h2>
          <p className="relative text-sm sm:text-base text-[var(--text-secondary)] max-w-lg mx-auto">
            Step into the interactive Shortlist workspace with 10 realistic candidates, 3 roles,
            and full explainability controls.
          </p>
          <div className="relative flex flex-wrap justify-center gap-4 pt-2">
            <NeuButton variant="primary" size="lg" magnetic onClick={() => onNavigate('dashboard')}>
              Open workspace
              <ArrowRight className="w-4 h-4 arrow-shoot" />
            </NeuButton>
            <NeuButton size="lg" magnetic onClick={onOpenBookDemo}>
              Book a demo
            </NeuButton>
          </div>
        </NeuCard>
      </section>

      {/* ==================== FOOTER ==================== */}
      <footer className="page-container landing-footer">
        <div className="neu-divider mb-10" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-8">
          <div className="col-span-2 md:col-span-1 space-y-3">
            <div className="flex items-center gap-2.5">
              <ShortlistMark size={26} />
              <span className="font-display font-extrabold text-base">Shortlist</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Agentic applicant tracking built on verbatim citations and mandatory human sign-off.
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-display font-bold text-xs mb-2">Workspace</p>
            <button onClick={() => onNavigate('dashboard')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Dashboard</button>
            <button onClick={() => onNavigate('shortlist')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Ranked Shortlist</button>
            <button onClick={() => onNavigate('new-job')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">New Job Upload</button>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-display font-bold text-xs mb-2">Governance</p>
            <button onClick={() => onNavigate('agent-run')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Agent Run Trace</button>
            <button onClick={() => onNavigate('models')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Model Registry</button>
            <button onClick={() => onNavigate('audit')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Audit & Privacy</button>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-display font-bold text-xs mb-2">Account</p>
            <button onClick={() => onNavigate('auth')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Sign in</button>
            <button onClick={() => onNavigate('settings')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">Settings</button>
            <button onClick={() => onNavigate('not-found')} className="block text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">404 preview</button>
          </div>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          © 2026 Shortlist. Evidence-backed applicant tracking with SQLite persistence & server-side pipeline.
        </p>
      </footer>
    </div>
  );
};
