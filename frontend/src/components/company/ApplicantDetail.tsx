import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { AiBox, AiBusy } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { designStyles, EvidenceQuote, InitialsAvatar, ScoreRing, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, RefreshIcon } from '@/components/common/icons';
import { ApplicationStatusTag, CategoryTag } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import { applicantExperience, GateDetail, hasGate } from '@/components/common/RequiredGate';
import { ErrorPanel, InlineError, Loading, Notice } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import { CandidateCv, CriterionEvidence } from './CandidateEvidence';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { ApplicantRow, ApplicationStatus } from '@/types/application';
import type { VerificationOut } from '@/types/verification';
import { CATEGORIES, type Category } from '@/types/criteria';
import s from './company.module.css';

const asCategory = (c: string): Category => (CATEGORIES.includes(c as Category) ? (c as Category) : 'other');

const PROGRESS: ApplicationStatus[] = ['submitted', 'reviewing', 'interview'];
const OUTCOME: ApplicationStatus[] = ['on_hold', 'passed', 'rejected'];
type Confirmable = 'passed' | 'rejected';
const needsConfirm = (x: ApplicationStatus): x is Confirmable => x === 'passed' || x === 'rejected';

type DetailTab = 'evaluation' | 'resume' | 'comparison' | 'questions';

const STATUS_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: 'blue',
  reviewing: 'amber',
  interview: 'emerald',
  on_hold: 'neutral',
  passed: 'emerald',
  rejected: 'red',
};

function useOutOfView(ref: RefObject<HTMLElement | null>) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setOut(!entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return out;
}

export interface DetailFocus {
  target: 'heading' | 'prev' | 'next';
  n: number;
}

/**
 * M6 Candidate evaluation detail matching ui-design/Recruiter · Candidate evaluation.png.
 * Preserves D50 gate display (`applicantExperience` & `GateDetail`), direct skill evidence quotes,
 * AI verification questions, and recruiter-only status controls with confirm + undo.
 */
export default function ApplicantDetail({
  row,
  jobId,
  criteriaCount,
  position,
  total,
  onPrev,
  onNext,
  focusRequest,
  onEscape,
  onStatusChanged,
  onEvaluationChanged,
}: {
  row: ApplicantRow;
  jobId: number;
  criteriaCount: number;
  position: number;
  total: number;
  onPrev?: () => void;
  onNext?: () => void;
  focusRequest: DetailFocus | null;
  onEscape: () => void;
  onStatusChanged: (status: ApplicationStatus) => void;
  onEvaluationChanged: () => void;
}) {
  const evaluation = useApi(() => api.evaluation(row.application_id), [row.application_id, row.evaluation_status]);
  const headingId = useId();
  const statusTitleId = useId();
  const gateTitleId = useId();
  const gate = (evaluation.state.status === 'ok' ? evaluation.state.data.required_gate : undefined) ?? row.required_gate;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingAway = useOutOfView(headingRef);
  const prevRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const [tab, setTab] = useState<DetailTab>('evaluation');
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<unknown>(null);
  const [confirm, setConfirm] = useState<Confirmable | null>(null);
  const [trigger, setTrigger] = useState<ApplicationStatus | null>(null);
  const [result, setResult] = useState<{ kind: 'changed' | 'undone'; status: ApplicationStatus } | null>(null);
  const [undoTo, setUndoTo] = useState<ApplicationStatus | null>(null);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLDivElement>(confirm !== null);

  const [retryBusy, setRetryBusy] = useState(false);
  const [retryNote, setRetryNote] = useState<unknown>(null);
  const [retried, setRetried] = useState(false);
  const [verification, setVerification] = useState<VerificationOut | null>(null);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationError, setVerificationError] = useState<unknown>(null);

  const requestVerification = async () => {
    setVerificationBusy(true);
    setVerificationError(null);
    try {
      setVerification(await api.verificationQuestions(row.application_id));
    } catch (e) {
      setVerificationError(e);
    } finally {
      setVerificationBusy(false);
    }
  };

  useEffect(() => {
    if (!focusRequest) return;
    const wanted = focusRequest.target === 'prev' ? prevRef.current : focusRequest.target === 'next' ? nextRef.current : null;
    const target = wanted && !wanted.disabled ? wanted : headingRef.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [focusRequest]);

  const apply = async (status: ApplicationStatus, mode: 'change' | 'undo') => {
    const previous = row.status;
    setBusy(true);
    setStatusError(null);
    try {
      const updated = await api.setApplicationStatus(row.application_id, status);
      onStatusChanged(updated.status);
      if (mode === 'undo') {
        setUndoTo(null);
        setResult({ kind: 'undone', status: updated.status });
        focus.fallbackRef.current?.focus();
      } else {
        setUndoTo(previous);
        setResult({ kind: 'changed', status: updated.status });
      }
      if (confirm) {
        setTrigger(null);
        setConfirm(null);
      }
    } catch (e) {
      setStatusError(e);
    } finally {
      setBusy(false);
    }
  };

  const choose = (status: ApplicationStatus) => {
    if (status === row.status || busy) return;
    if (needsConfirm(status)) {
      setStatusError(null);
      setTrigger(status);
      setConfirm(status);
    } else {
      void apply(status, 'change');
    }
  };

  const cancel = () => (setConfirm(null), setStatusError(null));

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (confirm) cancel();
    else onEscape();
  };

  const retry = async () => {
    setRetryBusy(true);
    setRetryNote(null);
    try {
      await api.retryEvaluation(row.application_id);
      setRetried(true);
      onEvaluationChanged();
    } catch (e) {
      setRetryNote(e);
      if (errorCode(e) === 'EVALUATION_DONE') onEvaluationChanged();
    } finally {
      setRetryBusy(false);
    }
  };

  const openQuestionsTab = () => {
    setTab('questions');
    if (!verification && !verificationBusy) {
      void requestVerification();
    }
  };

  const options = (labelKey: 'apl.detail.progress' | 'apl.detail.outcome', statuses: ApplicationStatus[]) => {
    const labelId = `${statusTitleId}-${labelKey}`;
    return (
      <div className={s.statusRow} role="group" aria-labelledby={labelId}>
        <span id={labelId} className={s.statusRowLabel}>
          {t(labelKey)}
        </span>
        {statuses.map((x) => (
          <button
            key={x}
            ref={x === trigger ? focus.triggerRef : undefined}
            type="button"
            className={s.statusOption}
            aria-pressed={row.status === x}
            disabled={busy}
            onClick={() => choose(x)}
          >
            {t(`appStatus.${x}`)}
          </button>
        ))}
      </div>
    );
  };

  return (
    <aside className={w.card} style={{ padding: 0, overflow: 'hidden' }} aria-labelledby={headingId} onKeyDown={onKeyDown}>
      {/* Shortlist navigation banner */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '14px 20px',
          background: '#141819',
          color: '#ffffff',
        }}
        role="group"
        aria-label={t('apl.nav.label')}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: '#a8b8b2' }}>
            Shortlist {position} of {total}
          </span>
          {headingAway && (
            <span style={{ fontSize: 13.5, fontWeight: 600 }} aria-hidden="true">
              · {row.name}
            </span>
          )}
          <div style={{ display: 'inline-flex', gap: 4 }}>
            <button
              ref={prevRef}
              type="button"
              className={w.btnOutline}
              style={{ height: 28, width: 28, padding: 0, background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
              aria-label={t('apl.nav.prev')}
              disabled={!onPrev}
              onClick={onPrev}
            >
              <ChevronUpIcon width={15} height={15} />
            </button>
            <button
              ref={nextRef}
              type="button"
              className={w.btnOutline}
              style={{ height: 28, width: 28, padding: 0, background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
              aria-label={t('apl.nav.next')}
              disabled={!onNext}
              onClick={onNext}
            >
              <ChevronDownIcon width={15} height={15} />
            </button>
          </div>
        </div>

        <button type="button" className={w.btnEmerald} style={{ height: 32, padding: '0 14px', fontSize: 12.5 }} onClick={openQuestionsTab}>
          Open AI interview questions
        </button>
      </div>

      {/* Candidate header + 4 tabs */}
      <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--ds-line)', display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <InitialsAvatar name={row.name} size={46} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 id={headingId} ref={headingRef} tabIndex={-1} style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                  {row.name}
                </h2>
                <StatusPill tone={STATUS_TONE[row.status]}>{t(`appStatus.${row.status}`)}</StatusPill>
              </div>
              <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                {row.email} · {t('apl.applied', { date: formatDate(row.applied_at) })}
                {row.evaluation_status === 'done' && ` · ${applicantExperience(row.experience_months, gate)}`}
              </p>
            </div>
          </div>
        </div>

        <div className={designStyles.tabs} role="tablist" aria-label="Candidate inspection tabs">
          {(
            [
              ['evaluation', 'Evaluation'],
              ['resume', 'Resume'],
              ['comparison', 'Comparison'],
              ['questions', 'Interview questions'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? designStyles.tabActive : designStyles.tab}
              onClick={() => (id === 'questions' ? openQuestionsTab() : setTab(id))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div style={{ padding: 20, display: 'grid', gap: 18 }}>
        {tab === 'evaluation' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18, alignItems: 'start' }}>
            {/* Left Deep Forest summary + Required Gate */}
            <div style={{ display: 'grid', gap: 14 }}>
              <div className={w.forestPanel} style={{ textAlign: 'left', justifyItems: 'stretch', padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  {row.fit !== null ? (
                    <ScoreRing score={row.fit} size={74} stroke={6} colorMode="emerald" surface="dark" />
                  ) : (
                    <span style={{ fontSize: 13, color: '#cde8dd' }}>Pending</span>
                  )}
                  <div>
                    <div style={{ fontSize: 11.5, color: '#9ed2be', fontWeight: 600 }}>Overall AI Fit</div>
                    <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                      {t('apl.detail.met', { total: criteriaCount, n: row.strong_count })}
                    </div>
                  </div>
                </div>
                {evaluation.state.status === 'ok' && evaluation.state.data.summary && (
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.14)', paddingTop: 12, fontSize: 13, lineHeight: 1.55, color: '#e6f6ef' }}>
                    <strong style={{ display: 'block', fontSize: 12, color: '#9ed2be', marginBottom: 4 }}>Why this score</strong>
                    {evaluation.state.data.summary}
                  </div>
                )}
              </div>

              {hasGate(gate) && (
                <section className={w.card} style={{ padding: 16, display: 'grid', gap: 8 }} aria-labelledby={gateTitleId}>
                  <h3 id={gateTitleId} style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>
                    {t('gate.title')}
                  </h3>
                  <GateDetail gate={gate} audience="company" />
                </section>
              )}
            </div>

            {/* Right criterion evidence cards */}
            <div style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>{t('apl.detail.criteria')}</h3>

              {row.evaluation_status !== 'done' ? (
                <div className={ui.stack} style={{ gap: 10 }}>
                  {row.evaluation_status === 'pending' ? <AiBusy>{t('apl.detail.pending')}</AiBusy> : <Notice>{t('apl.detail.failed')}</Notice>}
                  {retried && !retryNote ? (
                    <span className={ui.done} role="status">
                      <CheckIcon width={14} height={14} />
                      {t('apl.retrying')}
                    </span>
                  ) : (
                    <button type="button" className={w.btnOutline} style={{ justifySelf: 'start' }} disabled={retryBusy} onClick={retry}>
                      <RefreshIcon width={15} height={15} />
                      {t('apl.retry')}
                    </button>
                  )}
                  {retryNote != null && <InlineError>{errorText(retryNote)}</InlineError>}
                </div>
              ) : evaluation.state.status === 'loading' ? (
                <Loading rows={5} panel={false} />
              ) : evaluation.state.status === 'error' ? (
                <ErrorPanel error={evaluation.state.error} onRetry={evaluation.reload} panel={false} />
              ) : (
                <AiBox>
                  <AiNotice notice={evaluation.state.data.notice} method={evaluation.state.data.items[0]?.method} inBox />
                  {evaluation.state.data.excluded_criteria.length > 0 && (
                    <p className={ui.caption}>{t('apl.detail.excluded', { names: evaluation.state.data.excluded_criteria.map((c) => c.name).join(', ') })}</p>
                  )}
                  <div style={{ display: 'grid', gap: 10 }}>
                    {evaluation.state.data.items.map((item) => {
                      const isOpen = expanded[item.criterion_id] ?? true;
                      const needsReview = item.score < 60;
                      return (
                        <div key={item.criterion_id} className={w.card} style={{ padding: 14, display: 'grid', gap: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                              <ScoreRing score={item.score} size={40} stroke={3.5} colorMode={needsReview ? 'auto' : 'emerald'} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 14.5, fontWeight: 700 }}>{item.name}</div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                                  <CategoryTag category={asCategory(item.category)} quiet />
                                  <span className={ui.categoryText}>· {t('apl.detail.weight', { n: Math.round(item.weight) })}</span>
                                  {needsReview && <StatusPill tone="amber">Needs verification</StatusPill>}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              className={w.btnOutline}
                              style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                              aria-expanded={isOpen}
                              onClick={() => setExpanded((prev) => ({ ...prev, [item.criterion_id]: !isOpen }))}
                            >
                              {isOpen ? 'Collapse' : 'Evidence'}
                            </button>
                          </div>

                          {isOpen && (
                            <div style={{ display: 'grid', gap: 8, paddingTop: 6, borderTop: '1px solid var(--ds-line-soft)' }}>
                              {item.evidence.some(Boolean) && (
                                <div style={{ display: 'grid', gap: 6 }}>
                                  {item.evidence.filter(Boolean).map((q, idx) => (
                                    <EvidenceQuote key={idx} quote={q} />
                                  ))}
                                </div>
                              )}
                              <CriterionEvidence item={item} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </AiBox>
              )}
            </div>
          </div>
        )}

        {tab === 'resume' && (
          <div style={{ display: 'grid', gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Masked candidate CV</h3>
            <CandidateCv
              applicationId={row.application_id}
              jobId={jobId}
              name={row.name}
              quotes={evaluation.state.data?.items.flatMap((item) => item.evidence) ?? []}
            />
          </div>
        )}

        {tab === 'comparison' && (
          <div className={w.card} style={{ display: 'grid', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>{t('compare.title')}</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ds-muted)' }}>
              Inspect side-by-side CV evidence, criterion weights, and score formulas between the top two ranked applicants for this role.
            </p>
            <div>
              <Link to={generatePath(paths.company.applicantComparison, { jobId: String(jobId) })} className={w.btnInk}>
                Open side-by-side comparison
              </Link>
            </div>
          </div>
        )}

        {tab === 'questions' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('verify.title')}</h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>{t('verify.lead')}</p>
              </div>
              <button
                type="button"
                className={w.btnEmerald}
                disabled={verificationBusy}
                onClick={() => void requestVerification()}
              >
                {verificationBusy ? t('verify.running') : verification ? 'Regenerate questions' : t('verify.run')}
              </button>
            </div>

            {verificationError != null && <InlineError>{errorText(verificationError)}</InlineError>}

            {verification && (
              <div style={{ display: 'grid', gap: 12 }}>
                <AiNotice notice={verification.notice} method={verification.method} />
                {verification.questions.length === 0 ? (
                  <p className={ui.caption}>{t('verify.none')}</p>
                ) : (
                  verification.questions.map((item, index) => (
                    <article key={`${item.criterion_id}-${index}`} className={w.card} style={{ padding: 16, display: 'grid', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14.5 }}>{t('verify.question', { n: index + 1, criterion: item.criterion_name })}</strong>
                        <StatusPill tone="amber">Verify quote</StatusPill>
                      </div>
                      <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600, color: 'var(--ds-ink)' }}>{item.question}</p>
                      <EvidenceQuote quote={item.cv_quote} source={item.reason} />
                      {item.check_points.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--ds-ink-2)', display: 'grid', gap: 4 }}>
                          {item.check_points.map((point) => (
                            <li key={point}>{point}</li>
                          ))}
                        </ul>
                      )}
                    </article>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recruiter Status Decision Footer */}
      <section className={s.statusFoot} style={{ borderTop: '1px solid var(--ds-line)', background: '#f8fafc', padding: '16px 20px' }} aria-labelledby={statusTitleId}>
        <div className={s.statusHead}>
          <h3 id={statusTitleId} className={s.statusTitle}>
            {t('apl.detail.status')}
          </h3>
          <ApplicationStatusTag status={row.status} />
        </div>
        {confirm ? (
          <div ref={focus.regionRef} tabIndex={-1} role="group" aria-label={t(`apl.detail.confirm.${confirm}`)} className={ui.inlineConfirm} style={{ marginTop: 12 }}>
            <strong>{t(`apl.detail.confirm.${confirm}`)}</strong>
            <p className={ui.caption}>{t('apl.detail.confirmBody')}</p>
            {statusError != null && <InlineError>{errorText(statusError)}</InlineError>}
            <div className={ui.actions} style={{ justifyContent: 'flex-start' }}>
              <button type="button" className={w.btnInk} disabled={busy} onClick={() => apply(confirm, 'change')}>
                {t(`apl.detail.confirmDo.${confirm}`)}
              </button>
              <button type="button" className={w.btnOutline} disabled={busy} onClick={cancel}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <div className={s.statusGroups}>
            {options('apl.detail.progress', PROGRESS)}
            {options('apl.detail.outcome', OUTCOME)}
          </div>
        )}
        <p ref={focus.fallbackRef} tabIndex={-1} className={s.statusResult} role="status">
          {result && (
            <>
              <span className={ui.done}>
                <CheckIcon width={15} height={15} />
                {t(result.kind === 'undone' ? 'apl.detail.undone' : 'apl.detail.statusChanged', { status: t(`appStatus.${result.status}`) })}
              </span>
              {undoTo && (
                <button type="button" className={cx(ui.btn, ui.quiet, ui.small)} disabled={busy} onClick={() => apply(undoTo, 'undo')}>
                  {t('apl.detail.undo')}
                </button>
              )}
            </>
          )}
        </p>
        {!confirm && statusError != null && <InlineError>{errorText(statusError)}</InlineError>}
      </section>
    </aside>
  );
}
