import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Cpu,
  Inbox,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { EASE_IO, SPRING_OVERSHOOT, SPRING_SETTLE, SPRING_SNAPPY } from '@/src/theme/tokens';
import type { AppPage, Candidate, CandidateDecision } from '@/src/types/ats';
import { ConfettiBurst, MagneticWrap } from '@/src/components/ui/MotionPrimitives';

/* ---------------- Ambient Background (drifting orbs + subtle noise) ---------------- */
export const AmbientBackground: React.FC = () => (
  <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none" aria-hidden="true">
    <div
      className="absolute -top-28 -left-24 w-[480px] h-[480px] rounded-full orb-drift-a"
      style={{
        background: 'radial-gradient(circle, var(--orb-yellow) 0%, transparent 70%)',
        filter: 'blur(78px)',
      }}
    />
    <div
      className="absolute top-[30%] -right-24 w-[520px] h-[520px] rounded-full orb-drift-b"
      style={{
        background: 'radial-gradient(circle, var(--orb-silver) 0%, transparent 70%)',
        filter: 'blur(88px)',
      }}
    />
    <div
      className="absolute -bottom-32 left-[26%] w-[480px] h-[480px] rounded-full orb-drift-c"
      style={{
        background: 'radial-gradient(circle, var(--orb-warm) 0%, transparent 72%)',
        filter: 'blur(82px)',
      }}
    />
    <div className="absolute inset-0 ambient-noise" />
  </div>
);

/* ---------------- Animated Count-Up Number ---------------- */
export const AnimatedNumber: React.FC<{
  value: number;
  suffix?: string;
  prefix?: string;
  duration?: number;
  className?: string;
}> = ({ value, suffix = '', prefix = '', duration = 0.85, className = '' }) => {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / (duration * 1000));
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(eased * value));
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
};

/* ---------------- Neumorphic / Glass Surface Card ---------------- */
interface NeuCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'raised' | 'raised-lg' | 'raised-sm' | 'inset' | 'hover' | 'glass';
  radius?: 'sm' | 'md' | 'lg';
}

export const NeuCard: React.FC<NeuCardProps> = ({
  variant = 'raised',
  radius = 'md',
  className = '',
  children,
  ...rest
}) => {
  const variantClass =
    variant === 'glass'
      ? 'glass-surface'
      : variant === 'raised-lg'
      ? 'neu-raised-lg'
      : variant === 'raised-sm'
      ? 'neu-raised-sm'
      : variant === 'inset'
      ? 'neu-inset'
      : variant === 'hover'
      ? 'neu-raised-hover'
      : 'neu-raised';

  const radiusClass =
    radius === 'sm' ? 'rounded-[20px]' : radius === 'lg' ? 'rounded-[28px]' : 'rounded-[24px]';

  return (
    <div className={`${variantClass} ${radiusClass} ${className}`} {...rest}>
      {children}
    </div>
  );
};

/* ---------------- StatCard ---------------- */
export const StatCard: React.FC<{
  label: string;
  value: number;
  suffix?: string;
  hint: string;
  trend?: string;
  trendUp?: boolean;
  sparkData?: number[];
  ringValue?: number;
  icon?: React.ComponentType<{ className?: string }>;
}> = ({
  label,
  value,
  suffix = '',
  hint,
  trend,
  trendUp = true,
  sparkData,
  ringValue,
  icon: Icon,
}) => {
  const chartData = sparkData?.map((v, i) => ({ i, v })) ?? [];
  return (
    <NeuCard variant="hover" radius="md" className="p-5 flex flex-col justify-between gap-3 h-full staging-item">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        {trend ? (
          <span
            className={`inline-flex items-center gap-1 font-mono-metric text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              trendUp
                ? 'bg-[#0F6A4A]/14 text-[#0F6A4A] dark:bg-[#34D399]/16 dark:text-[#34D399]'
                : 'bg-[#B42318]/14 text-[#B42318] dark:bg-[#F87171]/16 dark:text-[#F87171]'
            }`}
          >
            {trendUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {trend}
          </span>
        ) : Icon ? (
          <span className="w-8 h-8 rounded-[11px] neu-silver-well flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4" />
          </span>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="font-display font-extrabold text-3xl text-[var(--text-primary)] tracking-tight">
            <AnimatedNumber value={value} suffix={suffix} />
          </div>
          <p className="font-mono-metric text-[10px] text-[var(--text-secondary)] mt-1">
            {hint}
          </p>
        </div>

        {ringValue !== undefined ? (
          <ScoreRing score={ringValue} size={46} stroke={4} highlightYellow />
        ) : chartData.length > 0 ? (
          <div className="w-20 h-10 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id={`spark-${label.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F5C518" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="#F5C518" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke="#F5C518"
                  strokeWidth={2}
                  fill={`url(#spark-${label.replace(/\W/g, '')})`}
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : null}
      </div>
    </NeuCard>
  );
};

/* ---------------- Magnetic Neumorphic Button ---------------- */
interface NeuButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger' | 'glass';
  size?: 'sm' | 'md' | 'lg';
  magnetic?: boolean;
}

export const NeuButton: React.FC<NeuButtonProps> = ({
  variant = 'default',
  size = 'md',
  magnetic = false,
  className = '',
  children,
  ...rest
}) => {
  const sizeClass =
    size === 'sm'
      ? 'px-3.5 py-2 text-xs font-semibold rounded-[15px] min-h-[36px]'
      : size === 'lg'
      ? 'px-7 py-3.5 text-sm font-bold rounded-[22px] min-h-[48px]'
      : 'px-5 py-2.5 text-sm font-semibold rounded-[18px] min-h-[42px]';

  const styleClass =
    variant === 'primary'
      ? 'neu-btn-yellow'
      : variant === 'glass'
      ? 'glass-chip text-[var(--text-primary)]'
      : variant === 'danger'
      ? 'neu-btn text-[#B42318] dark:text-[#F87171]'
      : variant === 'ghost'
      ? 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/10 transition-colors'
      : 'neu-btn';

  const btn = (
    <button
      className={`group inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeClass} ${styleClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );

  return magnetic ? <MagneticWrap strength={7}>{btn}</MagneticWrap> : btn;
};

/* ---------------- Score Ring (re-animates on hover!) ---------------- */
export const ScoreRing: React.FC<{
  score: number;
  size?: number;
  stroke?: number;
  delay?: number;
  highlightYellow?: boolean;
}> = ({ score, size = 56, stroke = 5, delay = 0, highlightYellow = false }) => {
  const [pulseKey, setPulseKey] = useState(0);
  const r = (size - stroke * 2) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference * (1 - clamped / 100);
  const strokeColor =
    highlightYellow || clamped >= 85 ? '#F5C518' : clamped >= 70 ? '#7A8391' : '#6B7480';

  return (
    <div
      onMouseEnter={() => setPulseKey((k) => k + 1)}
      className="relative inline-flex items-center justify-center rounded-full neu-inset-sm shrink-0 transition-transform duration-200 hover:scale-105"
      style={{ width: size, height: size }}
      aria-label={`Match score ${clamped} out of 100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--track)"
          strokeOpacity={0.75}
          strokeWidth={stroke}
        />
        <motion.circle
          key={pulseKey}
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: pulseKey > 0 ? circumference * 0.92 : circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: pulseKey > 0 ? 0.55 : 0.72, delay: pulseKey > 0 ? 0 : delay, ease: EASE_IO }}
        />
      </svg>
      <span
        className="absolute font-mono-metric font-semibold text-[var(--text-primary)]"
        style={{ fontSize: size >= 68 ? '1.1rem' : size >= 50 ? '0.84rem' : '0.7rem' }}
      >
        {clamped}
      </span>
    </div>
  );
};

/* ---------------- StatusPill ---------------- */
export const StatusPill: React.FC<{
  label: string;
  tone?: 'neutral' | 'yellow' | 'success' | 'warning' | 'danger';
}> = ({ label, tone = 'neutral' }) => {
  const styles =
    tone === 'yellow'
      ? 'bg-[#F5C518]/22 text-[#1B1F24] dark:text-[#F5C518] border-[#F5C518]/50'
      : tone === 'success'
      ? 'bg-[#0F6A4A]/14 text-[#0F6A4A] dark:bg-[#34D399]/16 dark:text-[#34D399] border-[#0F6A4A]/25'
      : tone === 'warning'
      ? 'bg-[#8A5A00]/14 text-[#8A5A00] dark:bg-[#FBBF24]/16 dark:text-[#FBBF24] border-[#8A5A00]/25'
      : tone === 'danger'
      ? 'bg-[#B42318]/14 text-[#B42318] dark:bg-[#F87171]/16 dark:text-[#F87171] border-[#B42318]/25'
      : 'bg-[#AEB4BD]/20 text-[var(--text-secondary)] border-[var(--border)]';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-transform duration-150 hover:scale-105 ${styles}`}
    >
      {label}
    </span>
  );
};

/* ---------------- ModelChip ---------------- */
export const ModelChip: React.FC<{ id: string; onClick?: () => void }> = ({ id, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className={`inline-flex items-center gap-1.5 font-mono-metric text-[10px] px-2.5 py-1 rounded-[10px] neu-inset-sm text-[var(--text-primary)] whitespace-nowrap transition-all duration-150 ${
      onClick ? 'cursor-pointer hover:scale-105 hover:border-[#F5C518]/60 dark:hover:shadow-[0_0_12px_rgba(245,197,24,0.22)]' : 'cursor-default'
    }`}
  >
    <Cpu className="w-3 h-3 text-[var(--text-secondary)]" />
    {id}
  </button>
);

/* ---------------- Tooltip ---------------- */
export const Tooltip: React.FC<{ text: string; children: React.ReactNode }> = ({
  text,
  children,
}) => (
  <span className="relative group inline-flex">
    {children}
    <span
      role="tooltip"
      className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all duration-150 group-hover:-translate-y-0.5 absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1 rounded-[10px] glass-strong text-[11px] font-medium text-[var(--text-primary)] whitespace-nowrap z-50"
    >
      {text}
    </span>
  </span>
);

/* ---------------- Avatar in Silver/Graphite Well & Fan-Out Stack ---------------- */
export const AvatarWell: React.FC<{
  name: string;
  initials: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ name, initials, avatarUrl, size = 'md' }) => {
  const [failed, setFailed] = useState(false);
  const dim =
    size === 'lg'
      ? 'w-14 h-14 text-base'
      : size === 'sm'
      ? 'w-9 h-9 text-xs'
      : 'w-11 h-11 text-sm';

  return (
    <div
      className={`${dim} rounded-[15px] neu-silver-well p-[2.5px] shrink-0 overflow-hidden flex items-center justify-center transition-all duration-200 hover:scale-110 hover:ring-2 hover:ring-[#F5C518]`}
    >
      {avatarUrl && !failed ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover rounded-[12px]"
        />
      ) : (
        <span className="font-display font-bold text-[var(--text-primary)] tracking-tight">
          {initials}
        </span>
      )}
    </div>
  );
};

export const AvatarStack: React.FC<{
  members: { name: string; initials: string; avatarUrl?: string }[];
}> = ({ members }) => (
  <div className="flex items-center -space-x-2 avatar-stack-fan" aria-label={members.map((m) => m.name).join(', ')}>
    {members.slice(0, 4).map((m) => (
      <Tooltip key={m.name} text={m.name}>
        <div className="w-7 h-7 rounded-full neu-silver-well ring-2 ring-[var(--surface)] overflow-hidden flex items-center justify-center text-[10px] font-display font-bold text-[var(--text-primary)] cursor-pointer hover:ring-[#F5C518]">
          {m.avatarUrl ? (
            <img
              src={m.avatarUrl}
              alt={m.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            m.initials
          )}
        </div>
      </Tooltip>
    ))}
  </div>
);

/* ---------------- DecisionLabel ---------------- */
export const DecisionLabel: React.FC<{ decision: CandidateDecision }> = ({ decision }) => {
  if (decision === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F6A4A] dark:text-[#34D399] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Approved
      </span>
    );
  }
  if (decision === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B42318] dark:text-[#F87171] whitespace-nowrap">
        <X className="w-3.5 h-3.5" aria-hidden="true" />
        Rejected
      </span>
    );
  }
  if (decision === 'hold') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A5A00] dark:text-[#FBBF24] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        On hold
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap">
      Needs review
    </span>
  );
};

/* ---------------- Sample & Synthetic Badges ---------------- */
export const SampleBadge: React.FC = () => (
  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full font-mono-metric text-[9px] font-semibold uppercase tracking-wide border border-[#F5C518]/50 bg-[#F5C518]/15 text-[#8A5A00] dark:text-[#F5C518] shrink-0">
    Sample
  </span>
);

export const SyntheticBadge: React.FC = () => (
  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full font-mono-metric text-[9px] font-semibold uppercase tracking-wide border border-[var(--border)] bg-[#AEB4BD]/20 text-[var(--text-secondary)] shrink-0">
    Synthetic
  </span>
);

/* ---------------- Toast ---------------- */
export const ToastBanner: React.FC<{
  message: string | null;
  onUndo?: () => void;
  undoLabel?: string;
}> = ({ message, onUndo, undoLabel = 'Undo' }) => (
  <AnimatePresence>
    {message && (
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.92 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.95 }}
        transition={SPRING_OVERSHOOT}
        role="status"
        className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[100] glass-strong rounded-full px-5 py-3 flex items-center gap-3 text-sm font-semibold text-[var(--text-primary)]"
      >
        <CheckCircle2 className="w-4 h-4 text-[#0F6A4A] dark:text-[#34D399] shrink-0" />
        <span className="whitespace-nowrap">{message}</span>
        {onUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5C518] text-[#1B1F24] text-xs font-bold cursor-pointer hover:brightness-95 transition-all"
          >
            <RotateCcw className="w-3 h-3" />
            {undoLabel}
          </button>
        )}
      </motion.div>
    )}
  </AnimatePresence>
);

/* ---------------- Glass Modal Shell (Staging: dim + blur) ---------------- */
export const ModalShell: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-lg', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE_IO }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0F1216]/45 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={SPRING_SETTLE}
            className={`relative w-full ${maxWidth} glass-strong rounded-[28px] p-6 sm:p-7 max-h-[88vh] overflow-y-auto`}
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display font-bold text-xl text-[var(--text-primary)] tracking-tight">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-sm text-[var(--text-secondary)] mt-1">{subtitle}</p>
                )}
              </div>
              <button
                onClick={onClose}
                aria-label="Close dialog"
                className="w-10 h-10 rounded-[14px] neu-btn flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

/* ---------------- Interactive Signature Pad Mock ---------------- */
export const SignaturePadMock: React.FC<{
  signed: boolean;
  onSignedChange: (hasInk: boolean) => void;
}> = ({ signed, onSignedChange }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const { x, y } = getPos(e);
    ctx.strokeStyle = document.documentElement.getAttribute('data-theme') === 'dark' ? '#F5C518' : '#1B1F24';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    onSignedChange(true);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => {
    drawingRef.current = false;
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onSignedChange(false);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="font-mono-metric text-[11px] text-[var(--text-secondary)]">
          Draw signature (mock)
        </span>
        {signed && (
          <button
            type="button"
            onClick={clearPad}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>
      <div className="relative resume-paper rounded-[16px] overflow-hidden">
        {!signed && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-serif-editorial text-xl text-[var(--text-muted)]">
            Sign here with pointer or touch
          </span>
        )}
        <canvas
          ref={canvasRef}
          width={420}
          height={96}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerLeave={handleUp}
          className="w-full h-[96px] touch-none cursor-crosshair block"
        />
      </div>
    </div>
  );
};

/* ---------------- Human Sign-Off Confirmation Modal ---------------- */
export const DecisionConfirmModal: React.FC<{
  open: boolean;
  candidate: Candidate | null;
  pendingAction: 'approved' | 'rejected' | 'hold' | null;
  defaultSignerName?: string;
  onCancel: () => void;
  onConfirm: (note: string, signerName: string) => void;
}> = ({ open, candidate, pendingAction, defaultSignerName, onCancel, onConfirm }) => {
  const [note, setNote] = useState('');
  const [signerName, setSignerName] = useState(defaultSignerName || '');
  const [hasSignature, setHasSignature] = useState(false);
  const [errorShake, setErrorShake] = useState(false);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (open) {
      setNote('');
      setSignerName(defaultSignerName || '');
      setHasSignature(false);
      setErrorShake(false);
      setValidationError('');
    }
  }, [open, pendingAction, defaultSignerName]);

  const labelMap = {
    approved: 'Approve candidate',
    rejected: 'Reject candidate',
    hold: 'Place candidate on hold',
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!signerName.trim()) {
      setValidationError('Reviewer full name is required.');
      setErrorShake(true);
      window.setTimeout(() => setErrorShake(false), 450);
      return;
    }
    if (!note.trim()) {
      setValidationError('A brief reason is required for the audit log.');
      setErrorShake(true);
      window.setTimeout(() => setErrorShake(false), 450);
      return;
    }
    setValidationError('');
    onConfirm(note.trim(), signerName.trim());
  };

  return (
    <ModalShell
      open={open && !!candidate && !!pendingAction}
      onClose={onCancel}
      title="A person must sign this decision"
      subtitle={
        candidate && pendingAction
          ? `${labelMap[pendingAction]} — ${candidate.name} (Score ${candidate.score})`
          : undefined
      }
      maxWidth="max-w-md"
    >
      <motion.form
        onSubmit={handleSubmit}
        animate={errorShake ? { x: [0, -9, 9, -5, 5, 0] } : { x: 0 }}
        transition={{ duration: 0.36, ease: EASE_IO }}
        className="space-y-4"
      >
        <div className="neu-inset rounded-[18px] p-3.5 flex items-start gap-3">
          <span className="w-8 h-8 rounded-[11px] neu-silver-well flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Agents only prepare evidence and rankings. Your name, signature, and rationale are
            recorded in the audit trail.
          </p>
        </div>

        <div>
          <label htmlFor="signer-name" className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1.5">
            Reviewer full name
          </label>
          <input
            id="signer-name"
            type="text"
            value={signerName}
            onChange={(e) => setSignerName(e.target.value)}
            className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none"
          />
        </div>

        <SignaturePadMock signed={hasSignature} onSignedChange={setHasSignature} />

        <div>
          <label htmlFor="decision-note" className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1.5">
            Reason / rationale
          </label>
          <textarea
            id="decision-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none resize-none"
            placeholder="Cite the evidence behind your call..."
          />
          {validationError && (
            <p className="text-xs font-medium text-[#B42318] dark:text-[#F87171] mt-1">
              {validationError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <NeuButton type="button" onClick={onCancel}>
            Cancel
          </NeuButton>
          <NeuButton type="submit" variant={pendingAction === 'rejected' ? 'danger' : 'primary'}>
            {pendingAction ? labelMap[pendingAction] : 'Sign decision'}
          </NeuButton>
        </div>
      </motion.form>
    </ModalShell>
  );
};

/* ---------------- Book Demo Modal ---------------- */
export const BookDemoModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setSubmitted(false);
      setError('');
    }
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter your name and a valid work email.');
      return;
    }
    setError('');
    setSubmitted(true);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={submitted ? 'Demo request received' : 'Book a walkthrough'}
      subtitle={submitted ? 'Calendar times will be sent shortly.' : 'See how Shortlist ranks real resumes with highlighted evidence.'}
      maxWidth="max-w-md"
    >
      {submitted ? (
        <div className="text-center py-4 space-y-4 relative">
          <div className="relative w-16 h-16 mx-auto">
            <ConfettiBurst active />
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_SNAPPY}
              className="w-16 h-16 rounded-full bg-[#F5C518] flex items-center justify-center shadow-[0_0_24px_rgba(245,197,24,0.45)]"
            >
              <Check className="w-8 h-8 text-[#1B1F24] stroke-[2.6]" />
            </motion.div>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            Thanks, <strong className="text-[var(--text-primary)]">{name}</strong>. We noted{' '}
            <span className="font-mono-metric">{email}</span>.
          </p>
          <NeuButton variant="primary" onClick={onClose}>
            Done
          </NeuButton>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="demo-name" className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1.5">
              Full name
            </label>
            <input
              id="demo-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none"
              placeholder="Claire Bennett"
            />
          </div>
          <div>
            <label htmlFor="demo-email" className="block font-mono-metric text-[11px] text-[var(--text-secondary)] mb-1.5">
              Work email
            </label>
            <input
              id="demo-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full neu-inset-sm rounded-[14px] px-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none"
              placeholder="claire@company.com"
            />
          </div>
          {error && <p className="text-xs font-medium text-[#B42318] dark:text-[#F87171]">{error}</p>}
          <div className="flex justify-end gap-3">
            <NeuButton type="button" onClick={onClose}>Cancel</NeuButton>
            <NeuButton type="submit" variant="primary">
              <Calendar className="w-4 h-4" /> Request demo
            </NeuButton>
          </div>
        </form>
      )}
    </ModalShell>
  );
};

/* ---------------- Command Palette (Cmd+K) ---------------- */
export const CommandPalette: React.FC<{
  open: boolean;
  onClose: () => void;
  candidates: Candidate[];
  onNavigate: (page: AppPage) => void;
  onOpenCandidate: (id: string) => void;
  onToggleDark: () => void;
}> = ({ open, onClose, candidates, onNavigate, onOpenCandidate, onToggleDark }) => {
  const [query, setQuery] = useState('');
  useEffect(() => { if (open) setQuery(''); }, [open]);

  const pages: { id: AppPage; label: string }[] = [
    { id: 'dashboard', label: 'Dashboard — Pipeline right now' },
    { id: 'shortlist', label: 'Ranked Shortlist' },
    { id: 'new-job', label: 'New Job & Upload' },
    { id: 'agent-run', label: 'Agent Run Trace' },
    { id: 'models', label: 'Model Registry' },
    { id: 'evaluation', label: 'Evaluation Harness & Qrels' },
    { id: 'audit', label: 'Audit & Privacy' },
    { id: 'settings', label: 'Settings & Defaults' },
    { id: 'auth', label: 'Sign in / Sign up' },
    { id: 'landing', label: 'Public Landing Page' },
    { id: 'not-found', label: 'Preview 404 Page' },
  ];

  const q = query.trim().toLowerCase();
  const filteredPages = pages.filter((p) => !q || p.label.toLowerCase().includes(q));
  const filteredCands = candidates
    .filter((c) => !q || `${c.name} ${c.currentRole}`.toLowerCase().includes(q))
    .slice(0, 4);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Command palette"
      subtitle="Jump to any screen, inspect a candidate, or switch theme."
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a page or candidate name..."
            className="w-full neu-inset-sm rounded-[15px] pl-10 pr-4 py-2.5 text-sm text-[var(--text-primary)] bg-transparent outline-none"
          />
        </div>

        <div className="max-h-[320px] overflow-y-auto space-y-4 pr-1">
          {filteredPages.length > 0 && (
            <div className="space-y-1">
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)] px-2">Navigate</p>
              {filteredPages.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { onNavigate(p.id); onClose(); }}
                  className="group w-full flex items-center justify-between px-3 py-2.5 rounded-[14px] text-sm font-medium text-[var(--text-primary)] hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <span>{p.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-secondary)] arrow-shoot" />
                </button>
              ))}
            </div>
          )}

          {filteredCands.length > 0 && (
            <div className="space-y-1">
              <p className="font-mono-metric text-[10px] text-[var(--text-secondary)] px-2">Candidates</p>
              {filteredCands.map((c) => (
                <button
                  key={c.id}
                  onClick={() => { onOpenCandidate(c.id); onClose(); }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[14px] text-sm text-[var(--text-primary)] hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <AvatarWell name={c.name} initials={c.initials} avatarUrl={c.avatarUrl} size="sm" />
                    <span className="font-semibold">{c.name}</span>
                  </span>
                  <span className="font-mono-metric text-xs text-[var(--text-secondary)]">Score {c.score}</span>
                </button>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-[var(--border)]">
            <button
              onClick={() => { onToggleDark(); onClose(); }}
              className="w-full text-left px-3 py-2 rounded-[14px] text-sm font-medium text-[var(--text-primary)] hover:bg-white/15 cursor-pointer"
            >
              Toggle light / dark theme
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* ---------------- Help / Keyboard Shortcuts Modal (?) ---------------- */
export const ShortcutsModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const rows = [
    { keys: 'Cmd / Ctrl + K', action: 'Open global command palette' },
    { keys: '?', action: 'Toggle shortcuts reference' },
    { keys: 'Esc', action: 'Close active drawer or modal' },
    { keys: 'G then D', action: 'Jump to Dashboard' },
    { keys: 'G then S', action: 'Jump to Ranked Shortlist' },
    { keys: 'G then A', action: 'Jump to Agent Run view' },
  ];
  return (
    <ModalShell open={open} onClose={onClose} title="Keyboard shortcuts" subtitle="Move across Shortlist without touching the mouse." maxWidth="max-w-md">
      <div className="space-y-2.5">
        {rows.map((row) => (
          <div key={row.keys} className="neu-inset-sm rounded-[14px] px-4 py-2.5 flex items-center justify-between gap-3">
            <span className="text-sm text-[var(--text-primary)] flex items-center gap-2">
              <Keyboard className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              {row.action}
            </span>
            <kbd className="font-mono-metric text-[11px] font-semibold px-2 py-0.5 rounded-[8px] neu-raised-sm text-[var(--text-primary)]">
              {row.keys}
            </kbd>
          </div>
        ))}
      </div>
    </ModalShell>
  );
};

/* ---------------- Empty, Skeleton & Error States ---------------- */
export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <NeuCard variant="inset" className="p-10 text-center flex flex-col items-center gap-3">
    <div className="w-12 h-12 rounded-[16px] neu-silver-well flex items-center justify-center mb-1">
      <Inbox className="w-5 h-5 text-[var(--text-secondary)]" />
    </div>
    <h3 className="font-display font-bold text-base text-[var(--text-primary)]">{title}</h3>
    <p className="text-sm text-[var(--text-secondary)] max-w-md">{description}</p>
    {actionLabel && onAction && (
      <NeuButton variant="primary" size="sm" onClick={onAction} className="mt-2">
        {actionLabel}
      </NeuButton>
    )}
  </NeuCard>
);

export const SkeletonRows: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="neu-raised rounded-[22px] p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="w-7 h-5 rounded-md neu-skeleton shrink-0" />
          <div className="w-11 h-11 rounded-[16px] neu-skeleton shrink-0" />
          <div className="space-y-2 flex-1 max-w-xs">
            <div className="h-4 w-2/3 rounded-md neu-skeleton" />
            <div className="h-3 w-1/2 rounded-md neu-skeleton" />
          </div>
        </div>
        <div className="hidden md:flex items-center gap-5">
          <div className="w-12 h-12 rounded-full neu-skeleton" />
          <div className="w-28 h-3 rounded-md neu-skeleton" />
          <div className="w-20 h-6 rounded-md neu-skeleton" />
        </div>
      </div>
    ))}
  </div>
);

export const ErrorState: React.FC<{
  title: string;
  description: string;
  onRetry: () => void;
}> = ({ title, description, onRetry }) => (
  <motion.div
    initial={{ x: 0 }}
    animate={{ x: [0, -9, 9, -5, 5, 0] }}
    transition={{ duration: 0.38, ease: EASE_IO }}
  >
    <NeuCard variant="raised" className="p-9 text-center flex flex-col items-center gap-3">
      <div className="w-12 h-12 rounded-[16px] neu-silver-well flex items-center justify-center mb-1">
        <AlertTriangle className="w-5 h-5 text-[#B42318] dark:text-[#F87171]" />
      </div>
      <h3 className="font-display font-bold text-base text-[var(--text-primary)]">{title}</h3>
      <p className="text-sm text-[var(--text-secondary)] max-w-md">{description}</p>
      <NeuButton variant="primary" size="sm" onClick={onRetry} className="mt-2">
        <RefreshCw className="w-3.5 h-3.5" />
        Retry
      </NeuButton>
    </NeuCard>
  </motion.div>
);
