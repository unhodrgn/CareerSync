import { useState } from 'react';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { AiBox } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { designStyles, SegmentedTabPill } from '@/components/common/DesignBlocks';
import { CheckIcon, DocumentIcon, PencilIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { InlineError, Notice } from '@/components/common/States';
import { onTabListKey } from '@/components/common/tabKeys';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import s from '@/components/seeker/seeker.module.css';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { CvOut, CvProfile, CvReviewOut } from '@/types/cv';
import css from './Cv.module.css';
import { Evaluation } from './Evaluation';
import { OriginalCvContent } from './OriginalCv';
import { ProfileView, RuleCard } from './ProfileView';

export type CvTab = 'evaluation' | 'cv';

/** The two tabs of a loaded CV: the evaluation (self-check) and the CV itself, which the seeker can edit and confirm. */
export function CvWorkspace({
  cv,
  tab,
  setTab,
  highMatches,
  justSaved,
  onSaved,
  onEdit,
}: {
  cv: CvOut;
  tab: CvTab;
  setTab: (tab: CvTab) => void;
  /** Recommended jobs scoring 80 or more */
  highMatches: number;
  justSaved: boolean;
  onSaved: (cv: CvOut) => void;
  onEdit: () => void;
}) {
  const [reviewBusy, setReviewBusy] = useState(false);
  const [review, setReview] = useState<CvReviewOut | null>(null);
  const [reviewError, setReviewError] = useState<unknown>(null);

  const [editing, setEditing] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [draft, setDraft] = useState<CvProfile>(cv.profile);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLTextAreaElement>(editing);

  const runReview = async () => {
    setReviewBusy(true);
    setReviewError(null);
    try {
      setReview(await api.reviewCv(cv.id));
    } catch (e) {
      setReviewError(e);
    } finally {
      setReviewBusy(false);
    }
  };

  const saveCv = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const next = await api.updateCv(cv.id, { profile: editing ? draft : cv.profile, confirm: true });
      setEditing(false);
      onSaved(next);
    } catch (e) {
      setSaveError(e);
      setSaving(false);
    }
  };

  const split = editing && compareOriginal;

  return (
    <>
      <div className={w.rowBetween}>
        <div className={designStyles.segmented} role="tablist" onKeyDown={onTabListKey} aria-label={t('page.seeker.cv.title')}>
          {(
            [
              ['evaluation', t('m6.cv.tabEval')],
              ['cv', t('page.seeker.cv.title')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              tabIndex={tab === key ? 0 : -1}
              className={designStyles.segBtn}
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {tab === key && <SegmentedTabPill layoutId="seeker-cv-tabs" />}
              <span className={designStyles.segLabel}>{label}</span>
            </button>
          ))}
        </div>

        {tab === 'cv' && !editing && (
          <div className={w.headActions}>
            <button ref={focus.triggerRef} type="button" className={cx(w.btnOutline, w.btnSm)} onClick={() => (setEditing(true), onEdit())}>
              <PencilIcon width={14} height={14} />
              {t('cv.edit')}
            </button>
            {!cv.confirmed && (
              <button type="button" className={cx(w.btnEmerald, w.btnSm)} disabled={saving} onClick={saveCv}>
                {saving ? t('cv.saving') : t('cv.confirm')}
              </button>
            )}
          </div>
        )}

        {tab === 'cv' && editing && (
          <div className={w.headActions}>
            <button
              type="button"
              className={cx(compareOriginal ? w.btnEmeraldSoft : w.btnOutline, w.btnSm)}
              onClick={() => setCompareOriginal((v) => !v)}
            >
              <DocumentIcon width={14} height={14} />
              {compareOriginal ? t('m6.cv.hideOriginal') : t('m6.cv.compareOriginal')}
            </button>
          </div>
        )}
      </div>

      {justSaved && !editing && (
        <p className={cx(ui.done, css.flush)} role="status">
          <CheckIcon width={16} height={16} />
          {t('cv.confirmedDone', { v: cv.version })}
        </p>
      )}
      {!cv.confirmed && !editing && (
        <Notice>
          {t('cv.reviewBanner')} {t('cv.newVersionHint', { v: cv.version + 1 })}
        </Notice>
      )}

      {tab === 'evaluation' && (
        <Evaluation
          cv={cv}
          review={review}
          reviewBusy={reviewBusy}
          reviewError={reviewError}
          onRunReview={runReview}
          highMatches={highMatches}
          onOpenCv={() => setTab('cv')}
        />
      )}

      {tab === 'cv' && (
        <div className={split ? s.editSplit : css.stack16}>
          <div className={css.column}>
            {editing && <RuleCard />}

            {editing || cv.method === 'seeker' ? (
              <section className={w.card}>
                <ProfileView
                  profile={editing ? draft : cv.profile}
                  editing={editing}
                  update={(patch) => setDraft((p) => ({ ...p, ...patch }))}
                  firstFieldRef={focus.regionRef}
                />
              </section>
            ) : (
              <AiBox card>
                <ProfileView profile={cv.profile} editing={false} update={() => undefined} firstFieldRef={focus.regionRef} />
              </AiBox>
            )}

            {editing && (
              <div className={s.saveBar}>
                <button type="button" className={w.btnEmerald} disabled={saving} onClick={saveCv}>
                  {saving ? t('cv.saving') : t('cv.saveEdit')}
                </button>
                <button
                  type="button"
                  className={w.btnOutline}
                  disabled={saving}
                  onClick={() => (setEditing(false), setCompareOriginal(false), setDraft(cv.profile))}
                >
                  {t('cv.cancelEdit')}
                </button>
                <span className={cx(s.saveBarText, css.alignEnd)}>
                  {saveError != null ? <InlineError>{errorText(saveError)}</InlineError> : t('cv.newVersionHint', { v: cv.version + 1 })}
                </span>
              </div>
            )}
          </div>

          {split && (
            <aside className={s.originalStickyPane} aria-label={t('m6.cv.originalTitle')}>
              <OriginalCvContent cv={cv} onClose={() => setCompareOriginal(false)} />
            </aside>
          )}
        </div>
      )}

      <footer className={w.dashFootnote}>
        <AiNotice
          notice={tab === 'cv' ? cv.notice : (review?.notice ?? cv.notice)}
          method={tab === 'cv' ? cv.method : (review?.method ?? cv.method)}
        />
      </footer>
    </>
  );
}
