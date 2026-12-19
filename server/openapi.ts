export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'Shortlist ATS API',
    version: '1.0.0',
    description:
      'Agentic Applicant Tracking System API with pluggable retrieval/ranking adapters, SSE pipeline streaming, grounded evidence explanations, and mandatory human sign-off.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'sl_session' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
            },
            required: ['code', 'message'],
          },
        },
        required: ['error'],
      },
    },
  },
  security: [{ cookieAuth: [] }, { bearerAuth: [] }],
  paths: {
    '/auth/login': { post: { summary: 'Sign in with email & password (sets httpOnly JWT cookie)', security: [] } },
    '/auth/register': { post: { summary: 'Register a reviewer account', security: [] } },
    '/auth/logout': { post: { summary: 'Clear session cookie' } },
    '/auth/me': { get: { summary: 'Get authenticated reviewer profile' } },
    '/roles': {
      get: { summary: 'List roles with computed funnel counts and requirements' },
      post: { summary: 'Create a new role' },
    },
    '/roles/{id}': {
      get: { summary: 'Get single role detail' },
      patch: { summary: 'Update role metadata, JD text, weights, or requirements' },
      delete: { summary: 'Delete a role and cascading resumes/runs' },
    },
    '/roles/{id}/extract-requirements': {
      post: { summary: 'Extract must-have and nice-to-have requirements from JD text' },
    },
    '/roles/{id}/resumes': {
      get: { summary: 'List parsed resumes for a role' },
      post: { summary: 'Upload resume file(s) (multipart PDF/DOCX/TXT)' },
    },
    '/resumes/{id}': {
      delete: { summary: 'Hard-delete a resume and log audit event' },
    },
    '/roles/{id}/runs': {
      post: { summary: 'Launch async 7-stage agent run (returns run_id)' },
    },
    '/runs': { get: { summary: 'List recent pipeline runs' } },
    '/runs/{id}': { get: { summary: 'Get run state, traces, and metrics' } },
    '/runs/{id}/events': { get: { summary: 'SSE stream of live run states, traces, and checkpoints' } },
    '/runs/{id}/pause': { post: { summary: 'Pause or resume a running pipeline' } },
    '/runs/{id}/retry-step': { post: { summary: 'Retry pipeline from the current or specified stage' } },
    '/runs/{id}/checkpoints': { get: { summary: 'List saved stage checkpoints for a run' } },
    '/runs/{id}/rankings': {
      get: { summary: 'List ranked candidates with filters, sorting, and pagination' },
    },
    '/rankings/{id}/explanation': {
      get: { summary: 'Get subscores, weights, grounded evidence spans, gaps, and model IDs' },
    },
    '/candidates': { get: { summary: 'List latest ranked candidates across roles with decisions' } },
    '/candidates/{id}/decision': {
      post: { summary: 'Record signed approve/hold/reject human decision with reason' },
      delete: { summary: 'Undo latest decision on a candidate' },
    },
    '/candidates/{id}/data': {
      delete: { summary: 'GDPR erasure of candidate resume, spans, rankings, and decisions' },
    },
    '/models': { get: { summary: 'List registered models and active fallback adapters' } },
    '/models/{id}/card': { get: { summary: 'Get detailed model card JSON' } },
    '/audit': { get: { summary: 'Query immutable audit log with category/search filters' } },
    '/fairness/slices': { get: { summary: 'Compute pass-rate parity slices from real DB decisions' } },
    '/privacy/retention': { get: { summary: 'Get data retention policy and current record counts' } },
    '/dashboard/summary': { get: { summary: 'Compute dashboard KPIs, pipeline status, and compliance health' } },
    '/dashboard/activity': { get: { summary: 'Compute N-day screening & shortlisting activity series' } },
    '/notifications': { get: { summary: 'List workspace notifications derived from pipeline events' } },
    '/notifications/mark-all-read': { post: { summary: 'Mark all notifications read' } },
    '/eval/summary': { get: { summary: 'Get latest evaluation harness report, ablation metrics, kappa, and fairness slices' } },
    '/eval/pool': { get: { summary: 'List eval JDs and candidate pool with dual-labeler A/B qrels' } },
    '/eval/qrels': { post: { summary: 'Upsert relevance label (0/1/2) for Labeler A or B' } },
    '/eval/run': { post: { summary: 'Execute 4-variant evaluation harness and persist results JSON/Markdown' } },
    '/settings': {
      get: { summary: 'Get Free Mode routing setting and active local/free model identifiers' },
      patch: { summary: 'Toggle Free Mode (force Tiers 2–3 local models only, persisted in SQLite)' },
    },
  },
};
