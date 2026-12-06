import { Link } from 'react-router';
import { AiMark } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { EvidenceQuote, StatusPill } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { AlertIcon, CheckIcon, ExternalIcon, RefreshIcon } from '@/components/common/icons';
import { ImportanceTag } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import { safeUrl } from '@/components/common/safeUrl';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { FeedbackOut, SessionSummaryOut } from '@/types/interview';
import css from './Interviews.module.css';
import { TOPIC_TONE, topicStatusLabel } from './labels';

/** The D63 rubric feedback of one session: topic coverage counts, strengths with quotes, gaps, practice and resources; no scores. */
export function FeedbackReport({
  data,
  meta,
  onPracticeAgain,
}: {
  data: FeedbackOut;
  meta: SessionSummaryOut | null;
  onPracticeAgain: () => void;
}) {
  const { report } = data;
  const demonstratedCount = report.topics.filter((tp) => tp.status === 'demonstrated').length;
  const partialCount = report.topics.filter((tp) => tp.status === 'partial').length;
  const needsWorkCount = report.topics.filter((tp) => tp.status === 'not_shown' || tp.status === 'skipped').length;

  return (
    <div className={w.stackMd}>
      {(data.limited || !data.final) && (
        <div role="status" className={css.limitedNotice}>
          {!data.final && <strong>{t('m6.sInt.provisionalBanner')}</strong>}
          {data.limited && <span>{t('m6.sInt.limitedBanner')}</span>}
        </div>
      )}

      {/* Summary Header + 3 Factual Topic Coverage Stats (no scores/verdicts per D63) */}
      <section className={w.feedbackHero}>
        <div className={cx(w.rowBetween, css.headRow)}>
          <div>
            <div className={css.reportKicker}>
              <AiMark size="sm" />
              <span className={css.reportKickerText}>{t('m6.sInt.reportTitle')}</span>
            </div>
            <h2 className={css.reportTitle}>{meta?.job_title ?? t('m6.sInt.topicCoverage')}</h2>
            <p className={css.reportMeta}>{meta ? `${formatDate(meta.created_at)} · ${report.rubric_notice}` : report.rubric_notice}</p>
          </div>
          <div className={w.headActions}>
            <button type="button" className={w.btnInk} onClick={onPracticeAgain}>
              <RefreshIcon width={14} height={14} />
              {t('m6.sInt.practiceAgain')}
            </button>
            <Link to={paths.seeker.jobs} className={w.btnOutline}>
              {t('m6.sInt.backToJobs')}
            </Link>
          </div>
        </div>

        <div className={w.feedbackStatGrid}>
          <div className={w.feedbackStat}>
            <span className={cx(w.feedbackStatVal, css.statGood)}>{demonstratedCount}</span>
            <span className={w.feedbackStatLabel}>{t('m6.sInt.statDemonstrated')}</span>
          </div>
          <div className={w.feedbackStat}>
            <span className={cx(w.feedbackStatVal, css.statPartial)}>{partialCount}</span>
            <span className={w.feedbackStatLabel}>{t('m6.sInt.statPartial')}</span>
          </div>
          <div className={w.feedbackStat}>
            <span className={cx(w.feedbackStatVal, needsWorkCount > 0 ? css.statBad : css.statNone)}>{needsWorkCount}</span>
            <span className={w.feedbackStatLabel}>{t('m6.sInt.statNeedsWork')}</span>
          </div>
        </div>

        {report.topics.length > 0 && (
          <div className={css.coverage}>
            <span className={css.coverageLabel}>{t('m6.sInt.topicCoverage')}</span>
            <div className={w.chipRow}>
              {report.topics.map((tp) => (
                <StatusPill key={tp.topic_id} tone={TOPIC_TONE[tp.status] ?? 'neutral'}>
                  {tp.name} · {topicStatusLabel(tp.status)}
                </StatusPill>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className={w.autoGridLg}>
        <section className={cx(w.card, css.reportCard)}>
          <div className={css.cardHead}>
            <span className={cx(css.iconBadge, css.iconGood)}>
              <CheckIcon width={14} height={14} />
            </span>
            <h2 className={css.cardTitle}>{t('m6.sInt.strengths')}</h2>
          </div>
          {report.strengths.length === 0 ? (
            <p className={css.mutedNote}>{t('m6.sInt.noStrengths')}</p>
          ) : (
            <div className={css.stack12}>
              {report.strengths.map((st, idx) => (
                <div key={`${st.topic_id}-${idx}`} className={css.strength}>
                  <p className={css.strengthText}>{st.text}</p>
                  {st.quotes.map((q, qi) => (
                    <EvidenceQuote key={qi} quote={q} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={cx(w.card, css.reportCard)}>
          <div className={css.cardHead}>
            <span className={cx(css.iconBadge, css.iconGap)}>
              <AlertIcon width={14} height={14} />
            </span>
            <h2 className={css.cardTitle}>{t('m6.sInt.gaps')}</h2>
          </div>
          {report.gaps.length === 0 && report.improvements.length === 0 ? (
            <p className={css.mutedNote}>{t('m6.sInt.noGaps')}</p>
          ) : (
            <ul className={css.list}>
              {report.gaps.map((g, idx) => (
                <li key={`${g.topic_id}-${idx}`}>{g.text}</li>
              ))}
              {report.improvements.map((imp, idx) => (
                <li key={`imp-${idx}`} className={css.soft}>
                  {imp}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {(report.practice_questions.length > 0 || report.resources.length > 0) && (
        <div className={w.autoGridLg}>
          {report.practice_questions.length > 0 && (
            <section className={cx(w.card, css.reportCardTight)}>
              <h2 className={css.cardTitle}>{t('m6.sInt.practiceQuestions')}</h2>
              <ul className={css.list}>
                {report.practice_questions.map((pq, idx) => (
                  <li key={`${pq.topic_id}-${idx}`}>{pq.question}</li>
                ))}
              </ul>
            </section>
          )}
          {report.resources.length > 0 && (
            <section className={cx(w.card, css.reportCardTight)}>
              <h2 className={css.cardTitle}>{t('m6.sInt.resources')}</h2>
              <ul className={css.plainList}>
                {report.resources.map((res, idx) => (
                  <li key={`${res.topic_id}-${idx}`}>
                    <a href={safeUrl(res.url)} target="_blank" rel="noreferrer noopener" className={css.resourceLink}>
                      {res.title} ({res.skill}) <ExternalIcon width={13} height={13} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {(report.uncovered.length > 0 || report.notes.length > 0) && (
        <div className={w.autoGridLg}>
          {report.uncovered.length > 0 && (
            <section className={cx(w.card, css.reportCardTight)}>
              <h2 className={css.cardTitle}>{t('m6.sInt.uncoveredTitle')}</h2>
              <ul className={css.listTight}>
                {report.uncovered.map((u) => (
                  <li key={u.topic_id}>
                    <strong>{u.name}</strong>{' '}
                    {(u.importance === 'core' || u.importance === 'important' || u.importance === 'general') && (
                      <ImportanceTag level={u.importance} />
                    )}{' '}
                    — {u.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {report.notes.length > 0 && (
            <section className={cx(w.card, css.reportCardTight)}>
              <h2 className={css.cardTitle}>{t('m6.sInt.notesTitle')}</h2>
              <ul className={cx(css.listTight, css.soft)}>
                {report.notes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <footer className={w.dashFootnote}>
        <AiNotice notice={data.notice} method={report.method} />
      </footer>
    </div>
  );
}
