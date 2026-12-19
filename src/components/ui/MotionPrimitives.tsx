import React, { useEffect, useState } from 'react';
import { motion, useScroll, useSpring } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { EASE_IO, EASE_OVERSHOOT, SPRING_OVERSHOOT } from '@/src/theme/tokens';

function useMotionAllowed() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    setAllowed(!reduced && !coarse);
  }, []);
  return allowed;
}

/* ---------------- Desktop Custom Cursor Dot ---------------- */
export const CustomCursorDot: React.FC = () => {
  const allowed = useMotionAllowed();
  const [pos, setPos] = useState({ x: -100, y: -100 });
  const [active, setActive] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    const onMove = (e: MouseEvent) => {
      setPos({ x: e.clientX, y: e.clientY });
      setVisible(true);
      const target = e.target as HTMLElement | null;
      const interactive = target?.closest('button, a, input, select, textarea, [role="button"]');
      setActive(!!interactive);
    };
    const onLeave = () => setVisible(false);
    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, [allowed]);

  if (!allowed || !visible) return null;

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-[90] rounded-full mix-blend-difference"
      animate={{
        x: pos.x - (active ? 14 : 5),
        y: pos.y - (active ? 14 : 5),
        width: active ? 28 : 10,
        height: active ? 28 : 10,
        opacity: active ? 0.55 : 0.72,
      }}
      transition={{ duration: 0.14, ease: EASE_IO }}
      style={{
        backgroundColor: '#F5C518',
      }}
    />
  );
};

/* ---------------- Yellow Scroll Progress Bar ---------------- */
export const ScrollProgressBar: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 280, damping: 32, restDelta: 0.001 });
  return (
    <motion.div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 h-[3px] z-[60] origin-left bg-[#F5C518] shadow-[0_0_12px_rgba(245,197,24,0.65)]"
      style={{ scaleX }}
    />
  );
};

/* ---------------- 3D Tilt Card with Moving Specular Glare ---------------- */
export const TiltCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
}> = ({ children, className = '', maxTilt = 6 }) => {
  const allowed = useMotionAllowed();
  const [state, setState] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false });

  if (!allowed) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={`relative ${className}`}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width;
        const py = (e.clientY - rect.top) / rect.height;
        setState({
          rx: -(py - 0.5) * maxTilt * 2,
          ry: (px - 0.5) * maxTilt * 2,
          gx: px * 100,
          gy: py * 100,
          hovering: true,
        });
      }}
      onMouseLeave={() => setState({ rx: 0, ry: 0, gx: 50, gy: 50, hovering: false })}
      animate={{ rotateX: state.rx, rotateY: state.ry }}
      transition={{ duration: 0.2, ease: state.hovering ? EASE_IO : EASE_OVERSHOOT }}
      style={{ transformPerspective: 950 }}
    >
      {children}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
        style={{
          opacity: state.hovering ? 1 : 0,
          background: `radial-gradient(circle 220px at ${state.gx}% ${state.gy}%, rgba(255,255,255,0.18), transparent 72%)`,
        }}
      />
    </motion.div>
  );
};

/* ---------------- Magnetic Button Wrapper (8px cursor pull) ---------------- */
export const MagneticWrap: React.FC<{
  children: React.ReactNode;
  strength?: number;
  className?: string;
}> = ({ children, strength = 8, className = '' }) => {
  const allowed = useMotionAllowed();
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  if (!allowed) return <div className={`inline-flex ${className}`}>{children}</div>;

  return (
    <motion.div
      className={`inline-flex ${className}`}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width - 0.5) * strength * 2;
        const y = ((e.clientY - rect.top) / rect.height - 0.5) * strength * 2;
        setOffset({ x, y });
      }}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      animate={{ x: offset.x, y: offset.y }}
      transition={{ duration: 0.18, ease: EASE_OVERSHOOT }}
    >
      {children}
    </motion.div>
  );
};

/* ---------------- Animated Theme Toggle Button ---------------- */
export const ThemeToggleButton: React.FC<{
  dark: boolean;
  onToggle: () => void;
  className?: string;
}> = ({ dark, onToggle, className = '' }) => (
  <button
    onClick={onToggle}
    aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    className={`w-9 h-9 rounded-[13px] neu-btn flex items-center justify-center cursor-pointer overflow-hidden relative ${className}`}
  >
    <motion.span
      key={dark ? 'sun' : 'moon'}
      initial={{ rotate: dark ? -90 : 90, scale: 0.4, opacity: 0 }}
      animate={{ rotate: 0, scale: 1, opacity: 1 }}
      transition={SPRING_OVERSHOOT}
      className="flex items-center justify-center"
    >
      {dark ? (
        <Sun className="w-4 h-4 text-[#F5C518]" />
      ) : (
        <Moon className="w-4 h-4 text-[#1B1F24]" />
      )}
    </motion.span>
  </button>
);

/* ---------------- Confetti-lite Particle Burst ---------------- */
const PARTICLES = [
  { x: -34, y: -26, r: -20, color: '#F5C518' },
  { x: 32, y: -28, r: 24, color: '#F5C518' },
  { x: -42, y: 8, r: -45, color: '#FFFFFF' },
  { x: 40, y: 6, r: 35, color: '#FFFFFF' },
  { x: -16, y: -40, r: 15, color: '#FFD43B' },
  { x: 18, y: -38, r: -30, color: '#0F6A4A' },
  { x: -24, y: 26, r: 20, color: '#F5C518' },
  { x: 26, y: 24, r: -18, color: '#F5C518' },
];

export const ConfettiBurst: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
      {PARTICLES.map((p, i) => (
        <motion.span
          key={i}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: p.y, scale: [0, 1.2, 0.7], opacity: [1, 1, 0], rotate: p.r }}
          transition={{ duration: 0.7, delay: i * 0.02, ease: EASE_IO }}
          className="absolute w-2 h-2 rounded-[3px]"
          style={{ backgroundColor: p.color }}
        />
      ))}
    </div>
  );
};
