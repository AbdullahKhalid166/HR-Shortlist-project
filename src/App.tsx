/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { DEFAULT_WEIGHTS } from '@/src/constants/ui';
import {
  useBulkDecision,
  useCandidates,
  useDashboardSummary,
  useEraseCandidate,
  useLaunchRun,
  useLogout,
  useMarkAllNotificationsRead,
  useMe,
  useNotifications,
  useRoles,
  useSignDecision,
  useUndoDecision,
} from '@/src/api/client';
import { EASE_IO, durations } from '@/src/theme/tokens';
import type {
  AppPage,
  RequirementChip,
  Role,
  SubscoreKey,
} from '@/src/types/ats';
import { WorkspaceShell } from '@/src/components/layout/Navigation';
import { LandingPage } from '@/src/components/landing/LandingPage';
import { DashboardView } from '@/src/components/dashboard/DashboardView';
import { ShortlistView } from '@/src/components/shortlist/ShortlistView';
import { ExplanationDrawer } from '@/src/components/shortlist/ExplanationDrawer';
import { NewJobView } from '@/src/components/jobs/NewJobView';
import { AgentRunView } from '@/src/components/pipeline/AgentRunView';
import { ModelRegistryView } from '@/src/components/models/ModelRegistryView';
import { EvaluationView } from '@/src/components/eval/EvaluationView';
import { AuditPrivacyView } from '@/src/components/audit/AuditPrivacyView';
import { AuthPage, NotFoundPage, SettingsPage } from '@/src/components/pages/ExtraPages';
import {
  AmbientBackground,
  BookDemoModal,
  CommandPalette,
  ShortcutsModal,
  ToastBanner,
} from '@/src/components/ui/NeuPrimitives';
import { CustomCursorDot } from '@/src/components/ui/MotionPrimitives';

export default function App() {
  const [page, setPage] = useState<AppPage>('landing');
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('shortlist-theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeRunTitle, setActiveRunTitle] = useState('');
  const [weights, setWeights] = useState<Record<SubscoreKey, number>>(() => {
    if (typeof window === 'undefined') return DEFAULT_WEIGHTS;
    try {
      const saved = window.localStorage.getItem('shortlist-weights');
      return saved ? { ...DEFAULT_WEIGHTS, ...JSON.parse(saved) } : DEFAULT_WEIGHTS;
    } catch {
      return DEFAULT_WEIGHTS;
    }
  });
  const [drawerCandidateId, setDrawerCandidateId] = useState<string | null>(null);
  const [bookDemoOpen, setBookDemoOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; undoCandidateId?: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const gPressedRef = useRef(false);

  const meQuery = useMe();
  const isAuthenticated = Boolean(meQuery.data?.user);
  const currentUser = meQuery.data?.user ?? null;
  const geminiEnabled = meQuery.data?.geminiEnabled ?? false;
  const workspaceActive = page !== 'landing' && page !== 'auth' && isAuthenticated;

  const rolesQuery = useRoles(isAuthenticated);
  const candidatesQuery = useCandidates(undefined, isAuthenticated);
  const summaryQuery = useDashboardSummary(isAuthenticated);
  const notificationsQuery = useNotifications(isAuthenticated);

  const logoutMutation = useLogout();
  const launchRunMutation = useLaunchRun();
  const signDecisionMutation = useSignDecision();
  const undoDecisionMutation = useUndoDecision();
  const bulkDecisionMutation = useBulkDecision();
  const eraseCandidateMutation = useEraseCandidate();
  const markAllReadMutation = useMarkAllNotificationsRead();

  const roles: Role[] = rolesQuery.data?.roles ?? [];
  const candidates = candidatesQuery.data?.candidates ?? [];
  const notifications = notificationsQuery.data?.notifications ?? [];

  useEffect(() => {
    if (!selectedRoleId && roles.length > 0) {
      setSelectedRoleId(roles[0].id);
      if (!activeRunTitle) setActiveRunTitle(roles[0].title);
    }
  }, [roles, selectedRoleId, activeRunTitle]);

  useEffect(() => {
    const mode = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    document.documentElement.classList.toggle('dark', dark);
    window.localStorage.setItem('shortlist-theme', mode);
  }, [dark]);

  useEffect(() => {
    document.documentElement.classList.toggle('workspace-scroll-locked', workspaceActive);
    document.body.classList.toggle('workspace-scroll-locked', workspaceActive);
    return () => {
      document.documentElement.classList.remove('workspace-scroll-locked');
      document.body.classList.remove('workspace-scroll-locked');
    };
  }, [workspaceActive]);

  useEffect(() => {
    try {
      window.localStorage.setItem('shortlist-weights', JSON.stringify(weights));
    } catch {
      // ignore storage errors
    }
  }, [weights]);

  /* Global keyboard navigation (Cmd+K, ?, G+D/S/A) */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
        return;
      }
      if (inInput) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (e.key.toLowerCase() === 'g') {
        gPressedRef.current = true;
        window.setTimeout(() => {
          gPressedRef.current = false;
        }, 900);
        return;
      }
      if (gPressedRef.current) {
        gPressedRef.current = false;
        const k = e.key.toLowerCase();
        if (k === 'd') navigate('dashboard');
        if (k === 's') navigate('shortlist');
        if (k === 'a') navigate('agent-run');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = (message: string, undoCandidateId?: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message, undoCandidateId });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, undoCandidateId ? 5500 : 3200);
  };

  const activeRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId]
  );

  const drawerCandidate = useMemo(
    () => candidates.find((c) => c.id === drawerCandidateId) ?? null,
    [candidates, drawerCandidateId]
  );

  const pendingCount = summaryQuery.data?.summary.pendingReviews ??
    candidates.filter((c) => c.decision === 'pending').length;

  const navigate = (next: AppPage) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.querySelector<HTMLElement>('.workspace-main-scroll')?.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  const handleOpenCandidate = (candidateId: string) => {
    if (page === 'landing') setPage('shortlist');
    setDrawerCandidateId(candidateId);
  };

  const handleSignDecision = async (
    candidateId: string,
    decision: 'approved' | 'rejected' | 'hold',
    note: string,
    _signerName: string
  ) => {
    const target = candidates.find((c) => c.id === candidateId);
    if (!target) return;
    const actionMap = {
      approved: 'approve',
      rejected: 'reject',
      hold: 'hold',
    } as const;
    try {
      await signDecisionMutation.mutateAsync({
        candidateId,
        action: actionMap[decision],
        reason: note || `Marked ${decision} during shortlist review.`,
      });
      showToast(
        `${target.name} marked ${decision === 'hold' ? 'on hold' : decision}`,
        candidateId
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sign decision');
    }
  };

  const handleUndoDecision = async () => {
    const candId = toast?.undoCandidateId;
    if (!candId) return;
    setToast(null);
    try {
      await undoDecisionMutation.mutateAsync(candId);
      showToast('Decision reverted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not undo decision');
    }
  };

  const handleBulkDecision = async (ids: string[], decision: 'approved' | 'hold' | 'rejected') => {
    const actionMap = {
      approved: 'approve',
      hold: 'hold',
      rejected: 'reject',
    } as const;
    try {
      await bulkDecisionMutation.mutateAsync({
        ids,
        action: actionMap[decision],
      });
      showToast(`Updated ${ids.length} candidate(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bulk update failed');
    }
  };

  const handleLaunchRun = async (
    roleId: string,
    jobTitle: string,
    _resumeCount: number,
    _requirements: RequirementChip[],
    runWeights: Record<SubscoreKey, number>
  ) => {
    setSelectedRoleId(roleId);
    setActiveRunTitle(jobTitle);
    setWeights(runWeights);
    try {
      const res = await launchRunMutation.mutateAsync({
        roleId,
        weights: runWeights,
      });
      setActiveRunId(res.run_id);
      navigate('agent-run');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to start pipeline run');
    }
  };

  const handleDeleteCandidate = async (candidateId: string) => {
    const target = candidates.find((c) => c.id === candidateId);
    try {
      await eraseCandidateMutation.mutateAsync(candidateId);
      if (drawerCandidateId === candidateId) setDrawerCandidateId(null);
      if (target) showToast(`Permanently erased ${target.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GDPR erasure failed');
    }
  };

  const handleSignOut = async () => {
    await logoutMutation.mutateAsync();
    setDrawerCandidateId(null);
    setActiveRunId(null);
    setSelectedRoleId('');
    navigate('landing');
    showToast('Signed out');
  };

  const renderWorkspacePage = () => {
    switch (page) {
      case 'dashboard':
        return (
          <DashboardView
            currentUser={currentUser}
            roles={roles}
            candidates={candidates}
            onSelectRole={setSelectedRoleId}
            onOpenCandidate={handleOpenCandidate}
            onNavigate={navigate}
          />
        );
      case 'new-job':
        return (
          <NewJobView
            defaultRole={activeRole}
            onSelectRole={setSelectedRoleId}
            onLaunchRun={handleLaunchRun}
            onNotify={(msg) => showToast(msg)}
          />
        );
      case 'agent-run':
        return (
          <AgentRunView
            runId={activeRunId}
            jobTitle={activeRunTitle || activeRole?.title || 'Evaluation run'}
            onSelectRunId={setActiveRunId}
            onNavigate={navigate}
          />
        );
      case 'models':
        return <ModelRegistryView />;
      case 'evaluation':
        return <EvaluationView onNotify={(msg) => showToast(msg)} />;
      case 'audit':
        return (
          <AuditPrivacyView
            candidates={candidates}
            onDeleteCandidate={handleDeleteCandidate}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            weights={weights}
            currentUser={currentUser}
            geminiEnabled={geminiEnabled}
            onChangeWeights={setWeights}
            onNotify={(msg) => showToast(msg)}
          />
        );
      case 'not-found':
        return <NotFoundPage onNavigate={navigate} />;
      case 'shortlist':
      default:
        return (
          <ShortlistView
            roles={roles}
            selectedRoleId={selectedRoleId}
            onSelectRole={setSelectedRoleId}
            candidates={candidates}
            isLoading={candidatesQuery.isLoading || rolesQuery.isLoading}
            isError={candidatesQuery.isError}
            onRetry={() => candidatesQuery.refetch()}
            onOpenCandidate={handleOpenCandidate}
            onBulkDecision={handleBulkDecision}
            onNavigateNewJob={() => navigate('new-job')}
            weights={weights}
          />
        );
    }
  };

  const requiresAuth = page !== 'landing' && page !== 'auth';

  return (
    <MotionConfig reducedMotion="user">
      <div className={`min-h-screen text-[var(--text-primary)] ${workspaceActive ? 'workspace-app-root' : ''}`}>
        <AmbientBackground />
        <CustomCursorDot />

        {page === 'landing' ? (
          <LandingPage
            topCandidates={candidates.slice(0, 3)}
            dark={dark}
            onToggleDark={() => setDark((d) => !d)}
            onNavigate={navigate}
            onSelectCandidate={handleOpenCandidate}
            onOpenBookDemo={() => setBookDemoOpen(true)}
          />
        ) : page === 'auth' || (requiresAuth && !meQuery.isLoading && !isAuthenticated) ? (
          <AuthPage
            onAuthenticated={() => {
              showToast('Signed in to Shortlist workspace');
              if (page === 'auth') navigate('dashboard');
            }}
            onBack={() => navigate('landing')}
          />
        ) : (
          <WorkspaceShell
            activePage={page}
            onNavigate={navigate}
            activeRoleTitle={activeRole?.title || 'Shortlist workspace'}
            pendingCount={pendingCount}
            complianceStatus={summaryQuery.data?.summary.complianceStatus}
            currentUser={currentUser}
            onSignOut={handleSignOut}
            dark={dark}
            onToggleDark={() => setDark((d) => !d)}
            onOpenCommand={() => setCommandOpen(true)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            notifications={notifications}
            onMarkAllRead={() => markAllReadMutation.mutate()}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={page}
                className="min-w-0"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: durations.panel, ease: EASE_IO }}
              >
                {renderWorkspacePage()}
              </motion.div>
            </AnimatePresence>
          </WorkspaceShell>
        )}

        <ExplanationDrawer
          candidate={drawerCandidate}
          activeRole={activeRole}
          defaultSignerName={currentUser?.name}
          onClose={() => setDrawerCandidateId(null)}
          weights={weights}
          onChangeWeights={setWeights}
          onSignDecision={handleSignDecision}
        />

        <BookDemoModal open={bookDemoOpen} onClose={() => setBookDemoOpen(false)} />

        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          candidates={candidates}
          onNavigate={navigate}
          onOpenCandidate={handleOpenCandidate}
          onToggleDark={() => setDark((d) => !d)}
        />

        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        <ToastBanner
          message={toast?.message ?? null}
          onUndo={toast?.undoCandidateId ? handleUndoDecision : undefined}
        />
      </div>
    </MotionConfig>
  );
}
