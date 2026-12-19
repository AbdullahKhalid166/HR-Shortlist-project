import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FlaskConical,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { EASE_IO } from '@/src/theme/tokens';
import type { AppPage, AuthUser, NotificationItem } from '@/src/types/ats';
import { AvatarWell, NeuButton } from '@/src/components/ui/NeuPrimitives';
import { ThemeToggleButton } from '@/src/components/ui/MotionPrimitives';

export const ShortlistMark: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
    <rect x="3" y="3" width="26" height="26" rx="9" fill="#1B1F24" />
    <rect x="9" y="10" width="14" height="2.8" rx="1.4" fill="#F5C518" />
    <rect x="9" y="15.2" width="10" height="2.8" rx="1.4" fill="#E4E7EB" />
    <rect x="9" y="20.4" width="6.5" height="2.8" rx="1.4" fill="#AEB4BD" />
    <circle cx="22" cy="21.5" r="2.2" fill="#F5C518" />
  </svg>
);

/* ---------------- Landing Sticky Glass Nav (shrinks on scroll!) ---------------- */
export const LandingNav: React.FC<{
  dark: boolean;
  onToggleDark: () => void;
  onNavigate: (page: AppPage) => void;
  onJumpSection: (id: string) => void;
}> = ({ dark, onToggleDark, onNavigate, onJumpSection }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navLinks = [
    { label: 'Features', action: () => onJumpSection('features') },
    { label: 'Pipeline', action: () => onJumpSection('pipeline') },
    { label: 'Agents', action: () => onJumpSection('agents') },
    { label: 'Models', action: () => onNavigate('models') },
  ];

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.42, ease: EASE_IO }}
      className={`page-container fixed left-0 right-0 z-40 flex justify-center pointer-events-none transition-all duration-300 ${
        scrolled ? 'top-2.5' : 'top-4'
      }`}
    >
      <div
        className={`pointer-events-auto w-full glass-strong rounded-full flex items-center justify-between gap-4 transition-all duration-300 ${
          scrolled ? 'px-3.5 py-2' : 'px-4 sm:px-5 py-2.5'
        }`}
      >
        <button
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShortlistMark size={scrolled ? 25 : 28} />
          <span className="font-display font-extrabold text-[17px] tracking-tight text-[var(--text-primary)]">
            Shortlist
          </span>
        </button>

        <nav className="hidden md:flex items-center gap-6" aria-label="Primary">
          {navLinks.map((item) => (
            <button
              key={item.label}
              onClick={item.action}
              className="nav-underline-link text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <ThemeToggleButton dark={dark} onToggle={onToggleDark} />
          <button
            onClick={() => onNavigate('auth')}
            className="text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            Sign in
          </button>
          <NeuButton
            variant="primary"
            size="sm"
            magnetic
            onClick={() => onNavigate('dashboard')}
            className="rounded-full px-5"
          >
            Start free
          </NeuButton>
        </div>

        <div className="flex md:hidden items-center gap-2 shrink-0">
          <ThemeToggleButton dark={dark} onToggle={onToggleDark} />
          <button
            className="w-9 h-9 rounded-full glass-chip flex items-center justify-center shrink-0 cursor-pointer text-[var(--text-primary)]"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((v) => !v)}
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: EASE_IO }}
            className="pointer-events-auto md:hidden fixed top-[74px] left-4 right-4 glass-strong rounded-[24px] p-4 space-y-1.5"
          >
            {navLinks.map((item) => (
              <button
                key={item.label}
                onClick={() => {
                  setMobileOpen(false);
                  item.action();
                }}
                className="w-full text-left px-4 py-2.5 rounded-[14px] text-sm font-medium text-[var(--text-primary)] hover:bg-white/15 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
            <div className="neu-divider my-2" />
            <div className="flex gap-2.5 pt-1">
              <NeuButton size="sm" className="flex-1" onClick={() => { setMobileOpen(false); onNavigate('auth'); }}>
                Sign in
              </NeuButton>
              <NeuButton variant="primary" size="sm" className="flex-1" onClick={() => { setMobileOpen(false); onNavigate('dashboard'); }}>
                Start free
              </NeuButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
};

/* ---------------- Workspace Glass Shell ---------------- */
const WORKSPACE_ITEMS: {
  id: AppPage;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'shortlist', label: 'Shortlist', shortLabel: 'Rank', icon: ListChecks },
  { id: 'new-job', label: 'New job', shortLabel: 'Upload', icon: PlusCircle },
  { id: 'agent-run', label: 'Agent run', shortLabel: 'Run', icon: Activity },
  { id: 'models', label: 'Models', shortLabel: 'Models', icon: Cpu },
  { id: 'evaluation', label: 'Evaluation', shortLabel: 'Eval', icon: FlaskConical },
  { id: 'audit', label: 'Audit & privacy', shortLabel: 'Audit', icon: ShieldCheck },
];

const PAGE_TITLES: Record<AppPage, string> = {
  landing: 'Overview',
  dashboard: 'Dashboard',
  shortlist: 'Ranked Shortlist',
  'new-job': 'New Job',
  'agent-run': 'Agent Run',
  models: 'Model Registry',
  evaluation: 'Evaluation',
  audit: 'Audit & Privacy',
  auth: 'Sign in',
  settings: 'Settings',
  'not-found': '404 Not Found',
};

export const WorkspaceShell: React.FC<{
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  activeRoleTitle: string;
  pendingCount: number;
  complianceStatus?: string;
  currentUser: AuthUser | null;
  onSignOut: () => void;
  dark: boolean;
  onToggleDark: () => void;
  onOpenCommand: () => void;
  onOpenShortcuts: () => void;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  children: React.ReactNode;
}> = ({
  activePage,
  onNavigate,
  activeRoleTitle,
  pendingCount,
  complianceStatus = 'All clear',
  currentUser,
  onSignOut,
  dark,
  onToggleDark,
  onOpenCommand,
  onOpenShortcuts,
  notifications,
  onMarkAllRead,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainContentRef = useRef<HTMLElement>(null);

  const unreadCount = notifications.filter((n) => n.unread).length;
  const displayName = currentUser?.name || 'Reviewer';
  const displayTitle = currentUser?.title || 'Hiring Reviewer';
  const displayInitials = currentUser?.initials || 'HR';

  useEffect(() => {
    mainContentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setMobileNavOpen(false);
  }, [activePage]);

  return (
    <div className="workspace-shell flex text-[var(--text-primary)]">
      <AnimatePresence>
        {mobileNavOpen && (
          <motion.button
            type="button"
            aria-label="Close workspace navigation"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_IO }}
            className="fixed inset-0 z-50 bg-[#0F1216]/45 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileNavOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Collapsible Glass Sidebar */}
      <aside
        id="workspace-sidebar"
        className={`workspace-sidebar shrink-0 p-4 fixed top-0 bottom-0 left-0 z-[60] w-[280px] transition-[width,transform] duration-300 ease-[cubic-bezier(0.65,0,0.35,1)] ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:sticky lg:top-0 lg:translate-x-0 ${
          collapsed ? 'lg:w-[96px]' : 'lg:w-[272px]'
        }`}
      >
        <div className="workspace-sidebar-panel glass-surface rounded-[28px] h-full p-4 flex flex-col">
          <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-between'} mb-6`}>
            <button
              onClick={() => onNavigate('landing')}
              className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap shrink-0"
              title="Back to landing page"
            >
              <ShortlistMark size={30} />
              {!collapsed && (
                <span className="font-display font-extrabold text-lg tracking-tight text-[var(--text-primary)]">
                  Shortlist
                </span>
              )}
            </button>
            {!collapsed && (
              <button
                onClick={() => setCollapsed(true)}
                aria-label="Collapse sidebar"
                className="w-8 h-8 rounded-[11px] neu-btn flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {collapsed && (
            <button
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="w-10 h-10 mx-auto mb-4 rounded-[12px] neu-btn flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}

          {/* Nav items with yellow icon-well bounce + 4px label shift */}
          <nav className="workspace-nav-scroll space-y-1.5" aria-label="Workspace navigation">
            {WORKSPACE_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setMobileNavOpen(false);
                    onNavigate(item.id);
                  }}
                  title={collapsed ? item.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`nav-item-motion w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-3.5'
                  } py-2.5 rounded-[17px] text-sm font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'neu-inset text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`nav-icon-well w-8 h-8 rounded-[11px] flex items-center justify-center shrink-0 transition-all ${
                        active
                          ? 'bg-[#F5C518] text-[#1B1F24] shadow-[0_0_16px_rgba(245,197,24,0.38)]'
                          : 'neu-silver-well text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    {!collapsed && <span className="nav-label">{item.label}</span>}
                  </span>
                  {!collapsed && item.id === 'shortlist' && pendingCount > 0 && (
                    <span className="font-mono-metric text-[11px] font-bold text-[#F5C518] bg-[#1B1F24] dark:bg-[#F5C518]/18 px-2 py-0.5 rounded-full">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Bottom Widgets */}
          {!collapsed && (
            <div className="shrink-0 space-y-3 pt-4">
              <button
                onClick={() => {
                  setMobileNavOpen(false);
                  onNavigate('shortlist');
                }}
                className="neu-btn-yellow w-full text-left rounded-[18px] p-3.5 block cursor-pointer"
              >
                <p className="font-mono-metric text-[10px] font-semibold text-[#1B1F24]/80">
                  Human review required
                </p>
                <p className="font-display font-extrabold text-base mt-0.5 text-[#1B1F24]">
                  Approval queue: {pendingCount}
                </p>
                <p className="text-[11px] mt-1 font-semibold text-[#1B1F24]/85">
                  Review evidence →
                </p>
              </button>

              <button
                onClick={() => {
                  setMobileNavOpen(false);
                  onNavigate('audit');
                }}
                className="w-full text-left neu-inset-sm rounded-[16px] px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer hover:border-[#0F6A4A]/40 transition-all"
              >
                <span className="w-7 h-7 rounded-[9px] bg-[#0F6A4A]/15 text-[#0F6A4A] dark:text-[#34D399] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                    Compliance: {complianceStatus.toLowerCase()}
                  </p>
                  <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">
                    Audit log live · PII mask
                  </p>
                </div>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="workspace-main-column flex-1 min-w-0 flex flex-col">
        <header className="page-container sticky top-0 z-30 shrink-0 pt-4 pb-3">
          <div className="glass-surface rounded-[22px] px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <button onClick={() => onNavigate('landing')} className="lg:hidden shrink-0" aria-label="Shortlist home">
                <ShortlistMark size={26} />
              </button>
              <button
                type="button"
                aria-label={mobileNavOpen ? 'Close workspace navigation' : 'Open workspace navigation'}
                aria-expanded={mobileNavOpen}
                aria-controls="workspace-sidebar"
                onClick={() => {
                  setCollapsed(false);
                  setMobileNavOpen((open) => !open);
                }}
                className="lg:hidden w-9 h-9 rounded-[13px] neu-btn flex items-center justify-center shrink-0 cursor-pointer"
              >
                {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
              <span className="text-[var(--text-secondary)] whitespace-nowrap shrink-0 hidden sm:inline">
                {PAGE_TITLES[activePage]}
              </span>
              <span className="text-[var(--text-muted)] hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-display font-bold text-[var(--text-primary)] truncate text-xs sm:text-sm">
                {activeRoleTitle}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <button
                onClick={onOpenCommand}
                className="glass-chip rounded-[14px] px-3 py-2 flex items-center gap-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Search or run command"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden md:inline whitespace-nowrap">Search...</span>
                <kbd className="hidden sm:inline font-mono-metric text-[10px] px-1.5 py-0.5 rounded-[6px] neu-raised-sm text-[var(--text-primary)]">
                  ⌘K
                </kbd>
              </button>

              <ThemeToggleButton dark={dark} onToggle={onToggleDark} />

              <button
                onClick={onOpenShortcuts}
                aria-label="Keyboard shortcuts"
                className="hidden sm:flex w-9 h-9 rounded-[13px] neu-btn items-center justify-center cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  onClick={() => { setNotifOpen((v) => !v); setAvatarOpen(false); }}
                  aria-label="Notifications"
                  className="relative w-9 h-9 rounded-[13px] neu-btn flex items-center justify-center cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#F5C518] ring-2 ring-[var(--surface)]" />
                  )}
                </button>

                <AnimatePresence>
                  {notifOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.18, ease: EASE_IO }}
                      className="absolute right-0 mt-2.5 w-80 max-w-[85vw] glass-strong rounded-[22px] p-4 space-y-3 z-50"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display font-bold text-sm">Notifications</span>
                        <button onClick={onMarkAllRead} className="text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                          Mark all read
                        </button>
                      </div>
                      <div className="space-y-2">
                        {notifications.length === 0 ? (
                          <p className="text-xs text-[var(--text-secondary)] py-3 text-center">
                            No notifications yet.
                          </p>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id}
                              onClick={() => { setNotifOpen(false); onNavigate(n.targetPage); }}
                              className="w-full text-left neu-inset-sm rounded-[14px] p-3 cursor-pointer hover:border-[#F5C518]/60"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold flex items-center gap-1.5">
                                  {n.unread && <span className="w-1.5 h-1.5 rounded-full bg-[#F5C518]" />}
                                  {n.title}
                                </span>
                                <span className="font-mono-metric text-[10px] text-[var(--text-secondary)]">{n.time}</span>
                              </div>
                              <p className="text-[11px] text-[var(--text-secondary)] mt-1">{n.detail}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="relative">
                <button
                  onClick={() => { setAvatarOpen((v) => !v); setNotifOpen(false); }}
                  aria-label="Account menu"
                  className="cursor-pointer rounded-[14px]"
                >
                  <AvatarWell
                    name={displayName}
                    initials={displayInitials}
                    avatarUrl={currentUser?.avatar_url ?? undefined}
                    size="sm"
                  />
                </button>

                <AnimatePresence>
                  {avatarOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.18, ease: EASE_IO }}
                      className="absolute right-0 mt-2.5 w-52 glass-strong rounded-[20px] p-2 space-y-1 z-50"
                    >
                      <div className="px-3 py-2 border-b border-[var(--border)]">
                        <p className="font-display font-bold text-xs">{displayName}</p>
                        <p className="font-mono-metric text-[10px] text-[var(--text-secondary)]">{displayTitle}</p>
                      </div>
                      <button onClick={() => { setAvatarOpen(false); onNavigate('settings'); }} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[12px] text-xs font-semibold hover:bg-white/15 cursor-pointer">
                        <Settings className="w-3.5 h-3.5" /> Settings
                      </button>
                      <button onClick={() => { setAvatarOpen(false); onNavigate('landing'); }} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[12px] text-xs font-semibold hover:bg-white/15 cursor-pointer">
                        <User className="w-3.5 h-3.5" /> Landing page
                      </button>
                      <button onClick={() => { setAvatarOpen(false); onSignOut(); }} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[12px] text-xs font-semibold text-[#B42318] dark:text-[#F87171] hover:bg-white/15 cursor-pointer">
                        <LogOut className="w-3.5 h-3.5" /> Sign out
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </header>

        <main ref={mainContentRef} className="workspace-main-scroll page-container flex-1 min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
};
