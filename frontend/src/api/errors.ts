import { t, type MessageKey } from '@/i18n';
import { ApiError } from './client';

/** Backend `AppError` codes the UI explains in its own words; anything else gets the generic message. */
const CODE_TEXT: Partial<Record<string, MessageKey>> = {
  NETWORK: 'error.network',
  VALIDATION: 'error.validation',
  SEEKER_ONLY: 'error.seekerOnly',
  INVALID_PASSWORD: 'error.invalidPassword',
  ORIGIN_NOT_ALLOWED: 'error.originNotAllowed',
  GOOGLE_TOKEN_INVALID: 'error.googleTokenInvalid',
  GOOGLE_EMAIL_UNVERIFIED: 'error.googleEmailUnverified',
  GOOGLE_UNAVAILABLE: 'error.googleUnavailable',
  GOOGLE_LOGIN_DISABLED: 'error.googleLoginDisabled',
  EMAIL_TAKEN: 'error.emailTaken',
  PASSWORD_UNCHANGED: 'error.passwordUnchanged',
  JOB_NOT_FOUND: 'error.jobNotFound',
  JOB_EXPIRED: 'error.jobExpired',
  COMPANY_NOT_FOUND: 'error.companyNotFound',
  ALREADY_APPLIED: 'error.alreadyApplied',
  AI_CONSENT_REQUIRED: 'error.aiConsentRequired',
  CV_NOT_CONFIRMED: 'error.cvNotConfirmed',
  CV_NOT_FOUND: 'error.cvNotFound',
  CV_IN_USE: 'error.cvInUse',
  DELETE_CONFIRM_MISMATCH: 'error.deleteConfirmMismatch',
  CV_TOO_LARGE: 'error.cvTooLarge',
  CV_NOT_PDF: 'error.cvNotPdf',
  CV_UNREADABLE: 'error.cvUnreadable',
  CV_ENCRYPTED: 'error.cvEncrypted',
  CV_TOO_MANY_PAGES: 'error.cvTooManyPages',
  CV_NO_TEXT: 'error.cvNoText',
  // Frontend only (like NETWORK): more than one file dropped on the CV drop area
  CV_ONE_FILE: 'cv.upload.oneFile',
  OFFER_NOT_FOUND: 'error.offerNotFound',
  OFFER_NOT_PENDING: 'error.offerNotPending',
  OFFER_EXPIRED: 'error.offerExpired',
  // Company pages
  DEADLINE_IN_PAST: 'error.deadlineInPast',
  FIELD_REQUIRED: 'error.fieldRequired',
  JOB_CLOSED: 'error.jobClosed',
  JOB_FIELD_LOCKED: 'error.jobFieldLocked',
  JOB_NOT_DRAFT: 'error.jobNotDraft',
  JOB_NOT_PUBLISHED: 'error.jobNotPublished',
  JOB_INCOMPLETE: 'error.jobIncomplete',
  CRITERIA_COUNT_INVALID: 'error.criteriaCount',
  CRITERIA_DUPLICATE_NAME: 'error.criteriaDuplicate',
  WEIGHT_SUM_INVALID: 'error.weightSum',
  CRITERIA_MAJOR_REQUIRED: 'error.criteriaMajor',
  CRITERIA_BLOCKED: 'error.criteriaBlocked',
  CRITERIA_LOCKED: 'error.criteriaLocked',
  APPLICATION_NOT_FOUND: 'error.applicationNotFound',
  EVALUATION_DONE: 'error.evaluationDone',
  EVALUATION_IN_PROGRESS: 'error.evaluationInProgress',
  AI_CONSENT_WITHDRAWN: 'error.aiConsentWithdrawn',
  TALENT_NOT_FOUND: 'error.talentNotFound',
  OFFER_EXISTS: 'error.offerExists',
  OFFER_REJECTED: 'error.offerRejected',
  OFFER_DAILY_LIMIT: 'error.offerDailyLimit',
  PROJECT_NOT_FOUND: 'error.projectNotFound',
  PROJECT_LIMIT: 'error.projectLimit',
  POSTER_SIZE: 'error.posterSize',
  POSTER_FORMAT: 'error.posterFormat',
  POSTER_OCR_UNAVAILABLE: 'error.posterOcrUnavailable',
  POSTER_OCR_FAILED: 'error.posterOcrFailed',
  POSTER_OCR_EMPTY: 'error.posterOcrEmpty',
  POSTER_OCR_TOO_LONG: 'error.posterOcrTooLong',
  // Practice interview
  INTERVIEW_CONSENT_REQUIRED: 'error.interviewConsentRequired',
  INTERVIEW_CONSENT_OUTDATED: 'error.interviewConsentOutdated',
  INTERVIEW_SESSION_ACTIVE: 'error.interviewSessionActive',
  INTERVIEW_DAILY_LIMIT: 'error.interviewDailyLimit',
  INTERVIEW_NOT_FOUND: 'error.interviewNotFound',
  INTERVIEW_NOT_JOINABLE: 'error.interviewNotJoinable',
  INTERVIEW_NOT_ACTIVE: 'error.interviewNotActive',
  INTERVIEW_NOT_ENDED: 'error.interviewNotEnded',
  INTERVIEW_ALREADY_ENDED: 'error.interviewAlreadyEnded',
  INTERVIEW_VOICE_UNAVAILABLE: 'error.interviewVoiceUnavailable',
  INTERVIEW_PLAN_INVALID: 'error.interviewPlanInvalid',
  INTERVIEW_NOT_AVAILABLE: 'error.interviewNotAvailable',
  INTERVIEW_FEEDBACK_BUSY: 'error.interviewFeedbackBusy',
  INTERVIEW_PLANNING: 'error.interviewPlanning',
  INTERVIEW_PLANNING_EXPIRED: 'error.interviewPlanningExpired',
  INTERVIEW_TURN_LIMIT: 'error.interviewTurnLimit',
  INTERVIEW_TURN_TOO_LONG: 'error.interviewTurnTooLong',
};

/** The `code` of a failed request, or null for anything that is not an ApiError. */
export function errorCode(error: unknown): string | null {
  return error instanceof ApiError ? error.code : null;
}

/** One Korean sentence for a failed request. */
export function errorText(error: unknown): string {
  const key = error instanceof ApiError ? CODE_TEXT[error.code] : undefined;
  return t(key ?? 'error.server');
}
