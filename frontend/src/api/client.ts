import type { ResearchState, ResearchResult } from '@/types/research';
// The only place that makes HTTP calls (PROJECT_DOCUMENTATION.md §7). Requests go to /api on the same
// origin; the Vite dev server forwards them to VITE_API_TARGET.
import { clearApiCache } from '@/api/cache';
import { hasSession } from '@/auth/session';
import type { ApplicantFilters, ApplicantList, ApplicationOut, ApplicationStatus, EvaluationOut } from '@/types/application';
import type {
  AccountUpdateIn,
  AuthProvidersOut,
  ConsentIn,
  GoogleRegisterIn,
  LoginIn,
  PasswordChangeIn,
  RegisterIn,
  TokenOut,
  UserOut,
} from '@/types/auth';
import type { InterviewOut, RoadmapOut } from '@/types/career';
import type { AppErrorBody, ValidationIssue } from '@/types/common';
import type { VerificationOut } from '@/types/verification';
import type {
  ConsentTextOut,
  CreatedSessionOut,
  FeedbackOut,
  HistoryPageOut,
  InterviewCreateIn,
  JoinOut,
  SessionOut,
} from '@/types/interview';
import type { CompanyOut, CompanyOverviewOut, CompanyProjectIn, CompanyProjectOut, CompanyPublicOut, CompanyUpdate } from '@/types/company';
import type { CheckResult, CriteriaSetOut, CriteriaView, CriterionIn } from '@/types/criteria';
import type { CvOut, CvReviewOut, CvUpdate } from '@/types/cv';
import type {
  CriteriaPreviewIn,
  CriteriaPreviewOut,
  JdAnalysisOut,
  JdDraftIn,
  JdDraftOut,
  EmploymentType,
  JobCreate,
  JobListItem,
  JobOut,
  JobPage,
  JobUpdate,
  PosterTextOut,
} from '@/types/job';
import type { PreferenceIn, PreferenceOut } from '@/types/preference';
import type { JobMatch, JobScoreList, RecommendationList } from '@/types/recommendation';
import type { OfferCreate, SeekerOffer, SentOffer, TalentList } from '@/types/talent';

export const API_BASE = '/api';

/** Fired when a signed-in request comes back 401 and the session could not be renewed. */
export const SESSION_EXPIRED_EVENT = 'careersync:session-expired';

/**
 * A failed request. `status` 0 = the server could not be reached.
 * `code` is the backend `AppError` code, `VALIDATION` for a 422, `NETWORK` or `SERVER` otherwise.
 * For a 422, `fields` maps a body field to the first issue for it; `form` holds issues for the whole body.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, ValidationIssue>;
  readonly form: ValidationIssue[];
  readonly body: AppErrorBody | null;

  constructor(status: number, code: string, message: string, opts: Partial<Pick<ApiError, 'fields' | 'form' | 'body'>> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = opts.fields ?? {};
    this.form = opts.form ?? [];
    this.body = opts.body ?? null;
  }
}

/** Pydantic prefixes custom validator messages with "Value error, "; the rest is the backend's Korean text. */
export const issueText = (issue: ValidationIssue) => issue.msg.replace(/^Value error,\s*/, '');

async function toError(res: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON (proxy error page, empty body)
  }
  if (res.status === 422 && body && Array.isArray((body as { detail?: unknown }).detail)) {
    const fields: Record<string, ValidationIssue> = {};
    const form: ValidationIssue[] = [];
    for (const issue of (body as { detail: ValidationIssue[] }).detail) {
      const field = issue.loc[0] === 'body' && issue.loc.length > 1 ? String(issue.loc[1]) : null;
      if (field) fields[field] ??= issue;
      else form.push(issue);
    }
    return new ApiError(422, 'VALIDATION', 'validation', { fields, form });
  }
  if (body && typeof (body as AppErrorBody).code === 'string') {
    const app = body as AppErrorBody;
    return new ApiError(res.status, app.code, app.message, { body: app });
  }
  return new ApiError(res.status, 'SERVER', res.statusText);
}

// The abort signal of the useApi load that is running right now (see withSignal)
let ambientSignal: AbortSignal | undefined;

/**
 * Runs `run` so that every request it starts before its first `await` can be aborted with `signal`.
 * shortcut: a request started after an `await` inside `run` is not aborted (its answer is still dropped); pass a signal
 * through the api functions if that ever matters.
 */
export function withSignal<T>(signal: AbortSignal, run: () => T): T {
  const previous = ambientSignal;
  ambientSignal = signal;
  try {
    return run();
  } finally {
    ambientSignal = previous;
  }
}

// Routes that never need the session: their 401 is an answer (wrong password), not an expired session
const SESSIONLESS = ['/auth/login', '/auth/register', '/auth/logout', '/auth/providers', '/auth/google', '/auth/google/register'];
let refreshing: Promise<boolean> | null = null;

/**
 * Renews the session cookies once for every request that is waiting on it. A 409 means another tab renewed them a moment
 * ago; the browser already has its new cookies, so the request is worth retrying.
 */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${API_BASE}/auth/refresh`, { method: 'POST', headers: { Accept: 'application/json' } })
    .then((res) => res.ok || res.status === 409)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * `body` is sent as JSON, or as multipart when it is a FormData (file upload). The session cookies go with it (same origin);
 * a 401 on a signed-in request renews the session and tries once more.
 */
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const signal = ambientSignal; // read before the first await
  const multipart = body instanceof FormData;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  const send = async () => {
    try {
      return await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
        signal,
      });
    } catch {
      throw new ApiError(0, 'NETWORK', 'network');
    }
  };

  const session = !SESSIONLESS.includes(path) && hasSession();
  let res = await send();
  if (res.status === 401 && session && (await refreshSession())) res = await send();
  if (!res.ok) {
    const error = await toError(res);
    if (res.status === 401 && session) {
      clearApiCache();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw error;
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  researchLlm: (jobId: number) => request<ResearchState>('GET', `/jobs/${jobId}/research-llm`),
  runResearchLlm: (jobId: number, candidateId: string) =>
    request<ResearchResult>('POST', `/jobs/${jobId}/research-llm/${encodeURIComponent(candidateId)}`, { confirmed: true }),
  register: (body: RegisterIn) => request<UserOut>('POST', '/auth/register', body),
  login: (body: LoginIn) => request<TokenOut>('POST', '/auth/login', body),
  logout: () => request<void>('POST', '/auth/logout'),
  authProviders: () => request<AuthProvidersOut>('GET', '/auth/providers'),
  googleLogin: (credential: string) => request<TokenOut>('POST', '/auth/google', { credential }),
  googleRegister: (body: GoogleRegisterIn) => request<TokenOut>('POST', '/auth/google/register', body),
  logoutAll: () => request<void>('POST', '/auth/logout-all'),
  me: () => request<UserOut>('GET', '/users/me'),
  consent: (body: ConsentIn) => request<UserOut>('POST', '/users/me/consent', body),
  withdrawAiConsent: () => request<UserOut>('DELETE', '/users/me/consent/ai'),
  updateMe: (body: AccountUpdateIn) => request<UserOut>('PATCH', '/users/me', body),
  changePassword: (body: PasswordChangeIn) => request<void>('POST', '/users/me/password', body),
  /** Deletes the account and its data (D122); the session cookies end with the response. */
  deleteAccount: (confirmEmail: string) => request<void>('DELETE', '/users/me', { confirm_email: confirmEmail }),

  // Jobs (public; the session is used when there is one)
  jobs: (
    params: {
      q?: string;
      limit?: number;
      offset?: number;
      location?: string;
      employment_type?: EmploymentType;
      experience?: 'entry' | 'experienced';
    } = {},
  ) => request<JobPage>('GET', `/jobs${query(params)}`),
  job: (jobId: number) => request<JobOut>('GET', `/jobs/${jobId}`),
  jobCriteria: (jobId: number) => request<CriteriaView>('GET', `/jobs/${jobId}/criteria`),

  // Companies
  company: (companyId: number) => request<CompanyPublicOut>('GET', `/companies/${companyId}`),
  myCompany: () => request<CompanyOut>('GET', '/companies/me'),
  myCompanyOverview: () => request<CompanyOverviewOut>('GET', '/companies/me/overview'),

  // Seeker: CV
  myCv: () => request<CvOut>('GET', '/cv/me'),
  /** Deletes the CV this version belongs to, every version included; `CV_IN_USE` while an application uses it (D122). */
  deleteCv: (profileId: number) => request<void>('DELETE', `/cv/${profileId}`),
  uploadCv: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<CvOut>('POST', '/cv', form);
  },
  updateCv: (profileId: number, body: CvUpdate) => request<CvOut>('PUT', `/cv/${profileId}`, body),
  reviewCv: (profileId: number) => request<CvReviewOut>('POST', `/cv/${profileId}/review`),

  // Seeker: applications, recommendations, preparation, preferences, offers
  apply: (jobId: number) => request<ApplicationOut>('POST', `/jobs/${jobId}/applications`),
  myApplications: () => request<ApplicationOut[]>('GET', '/applications/mine'),
  recommendations: (limit = 20) => request<RecommendationList>('GET', `/recommendations/jobs${query({ limit })}`),
  // Read-only scores from existing evaluations (D43): the job list asks for the jobs it shows, job detail for one
  recommendationMatches: (jobIds: number[]) =>
    request<JobScoreList>('GET', `/recommendations/matches${query({ job_ids: jobIds.join(',') })}`),
  jobMatch: (jobId: number) => request<JobMatch>('GET', `/jobs/${jobId}/match`),
  // Seeker: saved jobs (D108)
  savedJobs: () => request<{ job_ids: number[] }>('GET', '/users/me/saved-jobs'),
  saveJob: (jobId: number) => request<void>('PUT', `/users/me/saved-jobs/${jobId}`),
  unsaveJob: (jobId: number) => request<void>('DELETE', `/users/me/saved-jobs/${jobId}`),
  roadmap: (jobId: number) => request<RoadmapOut>('POST', `/jobs/${jobId}/roadmap`),
  interviewQuestions: (jobId: number) => request<InterviewOut>('POST', `/jobs/${jobId}/interview-questions`),
  myPreferences: () => request<PreferenceOut>('GET', '/preferences/me'),
  savePreferences: (body: PreferenceIn) => request<PreferenceOut>('PUT', '/preferences/me', body),
  myOffers: () => request<SeekerOffer[]>('GET', '/talent-offers/mine'),
  acceptOffer: (offerId: number) => request<SeekerOffer>('POST', `/talent-offers/${offerId}/accept`),
  rejectOffer: (offerId: number) => request<SeekerOffer>('POST', `/talent-offers/${offerId}/reject`),

  // Company: jobs and criteria
  myJobs: () => request<JobListItem[]>('GET', '/jobs/mine'),
  createJob: (body: JobCreate) => request<JobOut>('POST', '/jobs', body),
  updateJob: (jobId: number, body: JobUpdate) => request<JobOut>('PATCH', `/jobs/${jobId}`, body),
  deleteJob: (jobId: number) => request<void>('DELETE', `/jobs/${jobId}`),
  publishJob: (jobId: number) => request<JobOut>('POST', `/jobs/${jobId}/publish`),
  closeJob: (jobId: number) => request<JobOut>('POST', `/jobs/${jobId}/close`),
  /** The owner's full rows (weights included); the company view of GET /jobs/{id}/criteria. */
  ownCriteria: (jobId: number) => request<CriteriaSetOut>('GET', `/jobs/${jobId}/criteria`),
  saveCriteria: (jobId: number, items: CriterionIn[]) => request<CriteriaSetOut>('PUT', `/jobs/${jobId}/criteria`, { items }),
  checkCriterion: (name: string, description: string) => request<CheckResult>('POST', '/criteria/check', { name, description }),
  analyzeJob: (jobId: number) => request<JdAnalysisOut>('POST', `/jobs/${jobId}/analyze`),
  previewCriteria: (body: CriteriaPreviewIn) => request<CriteriaPreviewOut>('POST', '/jobs/criteria-preview', body),
  extractPosterText: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<PosterTextOut>('POST', '/jobs/poster-text', form);
  },
  draftJd: (jobId: number, body: JdDraftIn) => request<JdDraftOut>('POST', `/jobs/${jobId}/jd-draft`, body),

  // Company: applicants and evaluation (status changes only from a recruiter's click, AI rule 5)
  applicants: (jobId: number, filters: ApplicantFilters = {}) => {
    const search = new URLSearchParams();
    for (const st of filters.status ?? []) search.append('status', st);
    if (filters.min_fit !== undefined) search.append('min_fit', String(filters.min_fit));
    if (filters.evaluation_status) search.append('evaluation_status', filters.evaluation_status);
    if (filters.required_gate) search.append('required_gate', filters.required_gate);
    if (filters.limit !== undefined) search.append('limit', String(filters.limit));
    if (filters.offset) search.append('offset', String(filters.offset));
    const text = search.toString();
    return request<ApplicantList>('GET', `/jobs/${jobId}/applications${text ? `?${text}` : ''}`);
  },
  applicationCvSource: (id: number) =>
    request<{ application_id: number; job_id: number; text: string }>('GET', `/applications/${id}/cv-source`),
  evaluation: (applicationId: number) => request<EvaluationOut>('GET', `/applications/${applicationId}/evaluation`),
  verificationQuestions: (applicationId: number) =>
    request<VerificationOut>('POST', `/applications/${applicationId}/verification-questions`),
  retryEvaluation: (applicationId: number) => request<EvaluationOut>('POST', `/applications/${applicationId}/evaluation/retry`),
  setApplicationStatus: (applicationId: number, status: ApplicationStatus) =>
    request<ApplicationOut>('PUT', `/applications/${applicationId}/status`, { status }),

  // Company: talent and sent offers (anonymous until accepted, D3, D19, D20)
  talent: (jobId: number, limit = 20) => request<TalentList>('GET', `/jobs/${jobId}/talent${query({ limit })}`),
  sendOffer: (body: OfferCreate) => request<SentOffer>('POST', '/talent-offers', body),
  sentOffers: () => request<SentOffer[]>('GET', '/talent-offers/sent'),
  cancelOffer: (offerId: number) => request<SentOffer>('POST', `/talent-offers/${offerId}/cancel`),

  // Company: profile and running projects (D23)
  updateMyCompany: (body: CompanyUpdate) => request<CompanyOut>('PUT', '/companies/me', body),
  myProjects: () => request<CompanyProjectOut[]>('GET', '/companies/me/projects'),
  createProject: (body: CompanyProjectIn) => request<CompanyProjectOut>('POST', '/companies/me/projects', body),
  updateProject: (projectId: number, body: CompanyProjectIn) =>
    request<CompanyProjectOut>('PUT', `/companies/me/projects/${projectId}`, body),
  deleteProject: (projectId: number) => request<void>('DELETE', `/companies/me/projects/${projectId}`),

  // AI interviews (seeker voice + Simli avatar, D63, D90, D93, D120)
  interviewConsent: () => request<ConsentTextOut>('GET', '/interview-consent'),
  createInterviewSession: (jobId: number, body: InterviewCreateIn) =>
    request<CreatedSessionOut>('POST', `/jobs/${jobId}/interview-sessions`, body),
  interviewSessions: (params?: { job_id?: number; limit?: number; before_id?: number }) =>
    request<HistoryPageOut>(
      'GET',
      `/interview-sessions${query({ job_id: params?.job_id, limit: params?.limit, before_id: params?.before_id })}`,
    ),
  interviewSession: (sessionId: number) => request<SessionOut>('GET', `/interview-sessions/${sessionId}`),
  endInterviewSession: (sessionId: number) => request<SessionOut>('POST', `/interview-sessions/${sessionId}/end`),
  deleteInterviewSession: (sessionId: number) => request<void>('DELETE', `/interview-sessions/${sessionId}`),
  joinInterviewSession: (sessionId: number) => request<JoinOut>('POST', `/interview-sessions/${sessionId}/join`),
  interviewFeedback: (sessionId: number) => request<FeedbackOut>('POST', `/interview-sessions/${sessionId}/feedback`),
};

/** `?a=1&b=x` from the defined, non-empty values. */
function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.append(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
