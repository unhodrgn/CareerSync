import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { errorCode, errorText } from '@/api/errors';
import { consentPath } from '@/auth/AuthContext';
import { AiBusy } from '@/components/common/Ai';
import { EvidenceQuote, StatusPill } from '@/components/common/DesignBlocks';
import { AlertIcon, ArrowRightIcon, ChevronDownIcon, ChevronUpIcon, SparkleIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { InlineError } from '@/components/common/States';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { CvOut, CvReviewItem, CvReviewOut } from '@/types/cv';
import css from './Cv.module.css';
import { maskedKindsLabel } from './OriginalCv';

/**
 * The evaluation tab (D25): factual counts and the CV self-check's strengths and improvements with verified quotes; never a
 * made-up CV score or percentile.
 */
export function Evaluation({
  cv,
  review,
  reviewBusy,
  reviewError,
  onRunReview,
  highMatches,
  onOpenCv,
}: {
  cv: CvOut;
  review: CvReviewOut | null;
  reviewBusy: boolean;
  reviewError: unknown;
  onRunReview: () => void;
  highMatches: number;
  onOpenCv: () => void;
}) {
  const location = useLocation();
  return (
    <div className={w.dashBody}>
      <aside className={w.dashSide}>
        <section className={cx(w.forestPanel, css.readiness)}>
          <div className={css.kicker}>{t('m6.cv.readinessHeading')}</div>
          <strong className={css.readinessTitle}>{cv.confirmed ? t('m6.cv.confirmedLabel') : t('m6.cv.draftLabel')}</strong>
          <span className={css.readinessNote}>{t('m6.cv.factualNote')}</span>
          <div className={css.statGrid}>
            <div className={css.stat}>
              <strong className={css.statVal}>{cv.profile.skills.length}</strong>
              <span className={css.statLabel}>{t('cv.skills')}</span>
            </div>
            <div className={css.stat}>
              <strong className={css.statVal}>{cv.profile.experiences.length}</strong>
              <span className={css.statLabel}>{t('cv.experiences')}</span>
            </div>
            <div className={css.stat}>
              <strong className={css.statVal}>{cv.profile.projects.length}</strong>
              <span className={css.statLabel}>{t('cv.projects')}</span>
            </div>
            <Link to={paths.seeker.jobs} className={css.statLink}>
              <strong className={css.statValRow}>
                {highMatches}
                <ArrowRightIcon width={13} height={13} className={css.arrowIcon} />
              </strong>
              <span className={css.statLabel}>{t('m6.cv.highMatchLabel')}</span>
            </Link>
          </div>
          <button type="button" className={cx(w.btnEmerald, css.fullWidth)} disabled={reviewBusy} onClick={onRunReview}>
            {reviewBusy ? t('cv.check.running') : review ? t('m6.cv.rerunCheck') : t('cv.check.run')}
          </button>
        </section>

        <section className={cx(w.card, css.whyCard)}>
          <h2 className={css.whyTitle}>{t('m6.cv.whySummary')}</h2>
          <p className={css.whyBody}>{t('m6.cv.whySummaryBody')}</p>
        </section>
      </aside>

      <section className={cx(w.card, css.strengthsCard)}>
        <div className={w.rowBetween}>
          <div>
            <h2 className={css.strengthsTitle}>{t('m6.cv.strengthsTitle')}</h2>
            <p className={css.meta}>
              {cv.masked_kinds.length > 0 ? t('m6.cv.maskedPii', { kinds: maskedKindsLabel(cv.masked_kinds) }) : t('m6.cv.maskedReady')}
            </p>
          </div>
          {!cv.confirmed && (
            <button type="button" className={w.btnOutline} onClick={onOpenCv}>
              {t('m6.cv.reviewFirst')}
            </button>
          )}
        </div>

        {reviewBusy && <AiBusy>{t('cv.check.running')}</AiBusy>}
        {reviewError != null && (
          <InlineError>
            {errorText(reviewError)}{' '}
            {errorCode(reviewError) === 'AI_CONSENT_REQUIRED' && (
              <Link to={consentPath(location.pathname)}>{t('shell.withdrawnAction')}</Link>
            )}
          </InlineError>
        )}

        {!review && !reviewBusy && (
          <div className={css.emptyCheck}>
            <span aria-hidden="true" className={css.emptyIcon}>
              <SparkleIcon width={20} height={20} />
            </span>
            <div className={css.emptyText}>
              <strong className={css.emptyTitle}>{t('m6.cv.emptyCheckTitle')}</strong>
              <p className={css.emptyBody}>{t('m6.cv.emptyCheckBody')}</p>
            </div>
            <button type="button" className={cx(w.btnInk, css.runBtn)} disabled={reviewBusy} onClick={onRunReview}>
              <SparkleIcon width={15} height={15} />
              {t('cv.check.run')}
            </button>
          </div>
        )}

        {review && <ReviewAccordion strengths={review.strengths} improvements={review.improvements} onJumpToCv={onOpenCv} />}
      </section>
    </div>
  );
}

function ReviewAccordion({
  strengths,
  improvements,
  onJumpToCv,
}: {
  strengths: CvReviewItem[];
  improvements: CvReviewItem[];
  onJumpToCv: () => void;
}) {
  const [openKey, setOpenKey] = useState<string>('imp-0');
  const rows = [
    ...strengths.map((item, i) => ({ key: `str-${i}`, code: `S${i + 1}`, kind: 'strength' as const, item })),
    ...[...improvements]
      .sort((a, b) => Number(b.affects_scoring) - Number(a.affects_scoring))
      .map((item, i) => ({ key: `imp-${i}`, code: `F${i + 1}`, kind: 'improvement' as const, item })),
  ];

  return (
    <div className={css.stack8}>
      {rows.map(({ key, code, kind, item }) => {
        const open = openKey === key;
        return (
          <div key={key} className={css.reviewRow}>
            <button type="button" onClick={() => setOpenKey(open ? '' : key)} className={css.reviewToggle}>
              <div className={css.reviewLead}>
                <span className={css.code}>{code}</span>
                <div>
                  <div className={css.reviewTitle}>{item.title}</div>
                  <div className={css.reviewKind}>
                    {kind === 'strength'
                      ? t('m6.cv.verifiedStrength')
                      : item.affects_scoring
                        ? t('m6.cv.affectsScoring')
                        : t('m6.cv.suggestedImprovement')}
                  </div>
                </div>
              </div>
              <div className={css.reviewEnd}>
                <StatusPill tone={kind === 'strength' ? 'emerald' : 'amber'}>
                  {kind === 'strength' ? t('m6.cv.verified') : t('m6.cv.fixSuggested')}
                </StatusPill>
                {open ? <ChevronUpIcon width={16} height={16} /> : <ChevronDownIcon width={16} height={16} />}
              </div>
            </button>

            {open && (
              <div className={css.reviewBody}>
                <p className={css.reviewDetail}>{item.detail}</p>
                {item.cv_quote && <EvidenceQuote quote={item.cv_quote} code={code} />}
                {kind === 'improvement' && (
                  <div className={css.fixHint}>
                    <span className={css.inlineIcon}>
                      <AlertIcon width={15} height={15} />
                      {t('m6.cv.strengthenHint')}
                    </span>
                    <button type="button" className={cx(w.btnOutline, css.tinyBtn)} onClick={onJumpToCv}>
                      {t('m6.cv.openCvTab')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
