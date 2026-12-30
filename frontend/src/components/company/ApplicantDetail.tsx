import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { AiBox, AiBusy } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import {
  designStyles,
  EvidenceQuote,
  InitialsAvatar,
  ScoreRing,
  SegmentedTabPill,
  StatusPill,
  type PillTone,
} from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, RefreshIcon } from '@/components/common/icons';
import { ApplicationStatusTag, CategoryTag } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import { applicantExperience, GateDetail, hasGate } from '@/components/common/RequiredGate';
import { ErrorPanel, InlineError, Loading, Notice } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import { onTabListKey } from '@/components/common/tabKeys';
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

// Where `.applicantsSplit` (workspace.module.css) puts the panel under the list
const STACKED = '(max-width: 1180px)';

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
  const panelRef = useRef<HTMLElement>(null);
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
    // Under the list (narrow screens) the panel is brought to the top; beside it, it is in view already
    if (target === headingRef.current && window.matchMedia(STACKED).matches) panelRef.current?.scrollIntoView({ block: 'start' });
    else target?.scrollIntoView({ block: 'nearest' });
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
    <aside
      ref={panelRef}
      className={cx(w.cardFlush, w.detailPaneEnter, w.applicantPanel)}
      aria-labelledby={headingId}
      onKeyDown={onKeyDown}
    >
      {/* Shortlist navigation banner */}
      <div className={w.shortlistBar} role="group" aria-label={t('apl.nav.label')}>
        <div className={w.flexRow}>
          <span className={w.shortlistLabel}>{t('apl.nav.position', { n: position, total })}</span>
          {headingAway && (
            <span style={{ fontSize: 13.5, fontWeight: 600 }} aria-hidden="true">
              · {row.name}
            </span>
          )}
          <div className={w.flexRowSm}>
            <button
              ref={prevRef}
              type="button"
              className={w.shortlistBtn}
              aria-label={t('apl.nav.prev')}
              disabled={!onPrev}
              onClick={onPrev}
            >
              <ChevronUpIcon width={15} height={15} />
            </button>
            <button
              ref={nextRef}
              type="button"
              className={w.shortlistBtn}
              aria-label={t('apl.nav.next')}
              disabled={!onNext}
              onClick={onNext}
            >
              <ChevronDownIcon width={15} height={15} />
            </button>
          </div>
        </div>

        <button type="button" className={`${w.btnEmerald} ${w.btnSm}`} onClick={openQuestionsTab}>
          {t('m6.aplDetail.openQuestions')}
        </button>
      </div>

      {/* Candidate header + 4 tabs */}
      <div className={w.detailHead}>
        <div className={w.rowBetween}>
          <div className={w.flexRow}>
            <InitialsAvatar name={row.name} size={46} />
            <div className={w.minW0}>
              <div className={w.flexRowSm}>
                <h2 id={headingId} ref={headingRef} tabIndex={-1} className={w.sectionTitleLg}>
                  {row.name}
                </h2>
                <StatusPill tone={STATUS_TONE[row.status]}>{t(`appStatus.${row.status}`)}</StatusPill>
              </div>
              <p className={w.mutedCaption}>
                {row.email} · {t('apl.applied', { date: formatDate(row.applied_at) })}
                {row.evaluation_status === 'done' && ` · ${applicantExperience(row.experience_months, gate)}`}
              </p>
            </div>
          </div>
        </div>

        <div className={cx(designStyles.tabs, w.detailTabs)} role="tablist" onKeyDown={onTabListKey} aria-label={t('m6.aplDetail.tabAria')}>
          {(
            [
              ['evaluation', t('m6.aplDetail.tabEval')],
              ['resume', t('m6.aplDetail.tabResume')],
              ['comparison', t('m6.aplDetail.tabComparison')],
              ['questions', t('m6.aplDetail.tabQuestions')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              tabIndex={tab === id ? 0 : -1}
              className={tab === id ? designStyles.tabActive : designStyles.tab}
              onClick={() => setTab(id)}
            >
              {tab === id && <SegmentedTabPill layoutId="applicant-detail-tabs" />}
              <span className={designStyles.segLabel}>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div key={tab} className={cx(w.detailBody, w.detailTabPane)}>
        {tab === 'evaluation' && (
          <div className={w.stackMd}>
            {/* Top Deep Forest summary + Required Gate */}
            <div className={w.stackMd}>
              <div className={w.forestPanelLeft}>
                <div className={w.flexRow}>
                  {row.fit !== null ? (
                    <ScoreRing score={row.fit} size={74} stroke={6} unit="pts" colorMode="emerald" surface="dark" />
                  ) : (
                    <span style={{ fontSize: 13, color: 'var(--ds-ai-on-dark)' }}>{t('m6.aplDetail.pending')}</span>
                  )}
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--ds-ai-on-dark)', fontWeight: 600 }}>{t('m6.aplDetail.overallFit')}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                      {t('apl.detail.met', { total: criteriaCount, n: row.strong_count })}
                    </div>
                  </div>
                </div>
                {evaluation.state.status === 'ok' && evaluation.state.data.summary && (
                  <div className={w.forestSummary}>
                    <strong className={w.forestSummaryLabel}>{t('m6.aplDetail.whyScore')}</strong>
                    {evaluation.state.data.summary}
                  </div>
                )}
              </div>

              {hasGate(gate) && (
                <section className={w.cardCompact} aria-labelledby={gateTitleId}>
                  <h3 id={gateTitleId} className={w.sectionTitleSm}>
                    {t('gate.title')}
                  </h3>
                  <GateDetail gate={gate} audience="company" />
                </section>
              )}
            </div>

            {/* Criterion evidence cards */}
            <div className={w.stackMd}>
              <div className={w.rowBetween}>
                <h3 className={w.sectionTitleSm}>{t('apl.detail.criteria')}</h3>
                {row.evaluation_status === 'done' &&
                  evaluation.state.status === 'ok' &&
                  evaluation.state.data.items.length > 0 &&
                  (() => {
                    const items = evaluation.state.data.items;
                    const allOpen = items.every((item) => expanded[item.criterion_id] ?? false);
                    return (
                      <button
                        type="button"
                        className={`${w.btnOutline} ${w.btnSm}`}
                        onClick={() => setExpanded(Object.fromEntries(items.map((item) => [item.criterion_id, !allOpen])))}
                      >
                        {t(allOpen ? 'm6.aplDetail.collapseAll' : 'm6.aplDetail.expandAll')}
                      </button>
                    );
                  })()}
              </div>

              {row.evaluation_status !== 'done' ? (
                <div className={ui.stack} style={{ gap: 10 }}>
                  {row.evaluation_status === 'pending' ? (
                    <AiBusy>{t('apl.detail.pending')}</AiBusy>
                  ) : (
                    <Notice>{t('apl.detail.failed')}</Notice>
                  )}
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
                /* A screen tall, like most results: the note under the pane does not move when they arrive */
                <div style={{ minHeight: '100vh' }}>
                  <Loading rows={5} panel={false} />
                </div>
              ) : evaluation.state.status === 'error' ? (
                <ErrorPanel error={evaluation.state.error} onRetry={evaluation.reload} panel={false} />
              ) : (
                <AiBox>
                  <AiNotice notice={evaluation.state.data.notice} method={evaluation.state.data.items[0]?.method} inBox />
                  {evaluation.state.data.excluded_criteria.length > 0 && (
                    <p className={ui.caption}>
                      {t('apl.detail.excluded', { names: evaluation.state.data.excluded_criteria.map((c) => c.name).join(', ') })}
                    </p>
                  )}
                  <div style={{ display: 'grid', gap: 10 }}>
                    {evaluation.state.data.items.map((item) => {
                      const isOpen = expanded[item.criterion_id] ?? false;
                      const needsReview = item.score < 60;
                      return (
                        <div key={item.criterion_id} className={w.card} style={{ padding: 14, display: 'grid', gap: 10 }}>
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: 10,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: '1 1 200px' }}>
                              <ScoreRing score={item.score} size={40} stroke={3.5} unit="" colorMode={needsReview ? 'auto' : 'emerald'} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 'var(--ds-text-body)', fontWeight: 700, overflowWrap: 'break-word' }}>
                                  {item.name}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                                  <CategoryTag category={asCategory(item.category)} quiet />
                                  <span className={ui.categoryText}>· {t('apl.detail.weight', { n: Math.round(item.weight) })}</span>
                                  {needsReview && <StatusPill tone="amber">{t('m6.aplDetail.needsVerify')}</StatusPill>}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              className={`${w.btnOutline} ${w.btnSm}`}
                              style={{ flexShrink: 0 }}
                              aria-expanded={isOpen}
                              onClick={() => setExpanded((prev) => ({ ...prev, [item.criterion_id]: !isOpen }))}
                            >
                              {isOpen ? t('m6.aplDetail.collapse') : t('m6.aplDetail.evidence')}
                            </button>
                          </div>

                          {isOpen && (
                            <div style={{ display: 'grid', gap: 8, paddingTop: 6, borderTop: '1px solid var(--ds-line-soft)' }}>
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
            <h3 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('m6.aplDetail.maskedCv')}</h3>
            <CandidateCv
              applicationId={row.application_id}
              jobId={jobId}
              name={row.name}
              quotes={evaluation.state.data?.items.flatMap((item) => item.evidence) ?? []}
            />
          </div>
        )}

        {tab === 'comparison' && (
          <div className={cx(w.card, w.stackSm)}>
            <h3 className={w.sectionTitleSm}>{t('m6.aplDetail.tabComparison')}</h3>
            <p className={w.mutedText}>{t('m6.aplDetail.compareTop2Desc')}</p>
            <div>
              <Link
                to={`${generatePath(paths.company.applicantComparison, { jobId: String(jobId) })}?a=${row.application_id}`}
                className={w.btnInk}
              >
                {t('m6.aplDetail.compareTop2Btn')}
              </Link>
            </div>
          </div>
        )}

        {tab === 'questions' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className={w.rowBetween}>
              <div>
                <h3 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('verify.title')}</h3>
                <p style={{ margin: '2px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('verify.lead')}</p>
              </div>
              <button type="button" className={w.btnEmerald} disabled={verificationBusy} onClick={() => void requestVerification()}>
                {verificationBusy ? t('verify.running') : verification ? t('m6.aplDetail.regenQuestions') : t('verify.run')}
              </button>
            </div>

            {verificationError != null && <InlineError>{errorText(verificationError)}</InlineError>}

            {verification && (
              <div style={{ display: 'grid', gap: 12 }}>
                <AiNotice notice={verification.notice} method={verification.method} />
                {verification.limited && <p className={ui.caption}>{t('common.limited')}</p>}
                {verification.questions.length === 0 ? (
                  <p className={ui.caption}>{t('verify.none')}</p>
                ) : (
                  verification.questions.map((item, index) => (
                    <article key={`${item.criterion_id}-${index}`} className={w.card} style={{ padding: 16, display: 'grid', gap: 10 }}>
                      <div className={w.rowBetween}>
                        <strong style={{ fontSize: 14.5 }}>{t('verify.question', { n: index + 1, criterion: item.criterion_name })}</strong>
                        <StatusPill tone="amber">{t('m6.aplDetail.verifyQuoteBadge')}</StatusPill>
                      </div>
                      <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', fontWeight: 600, color: 'var(--ds-ink)' }}>{item.question}</p>
                      <EvidenceQuote quote={item.cv_quote} source={item.reason} />
                      {item.check_points.length > 0 && (
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: 18,
                            fontSize: 'var(--ds-text-body)',
                            color: 'var(--ds-ink-2)',
                            display: 'grid',
                            gap: 4,
                          }}
                        >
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
      <section className={cx(s.statusFoot, w.detailStatusFoot)} aria-labelledby={statusTitleId}>
        <div className={s.statusHead}>
          <h3 id={statusTitleId} className={s.statusTitle}>
            {t('apl.detail.status')}
          </h3>
          <ApplicationStatusTag status={row.status} />
        </div>
        {confirm ? (
          <div
            ref={focus.regionRef}
            tabIndex={-1}
            role="group"
            aria-label={t(`apl.detail.confirm.${confirm}`)}
            className={ui.inlineConfirm}
            style={{ marginTop: 12 }}
          >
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
                {t(result.kind === 'undone' ? 'apl.detail.undone' : 'apl.detail.statusChanged', {
                  status: t(`appStatus.${result.status}`),
                })}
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
