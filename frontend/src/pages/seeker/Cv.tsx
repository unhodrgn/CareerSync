import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode, type Ref } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { consentPath, useAuth } from '@/auth/AuthContext';
import { AiBox, AiBusy } from '@/components/common/Ai';
import { AiNotice } from '@/components/common/AiNotice';
import { designStyles, EvidenceQuote, InitialsAvatar, SegmentedTabPill, StatusPill } from '@/components/common/DesignBlocks';
import { formatDate, monthsLabel } from '@/components/common/format';
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClipboardIcon,
  DocumentIcon,
  InfoIcon,
  PencilIcon,
  PlusIcon,
  ShieldLockIcon,
  SparkleIcon,
  UploadIcon,
  XIcon,
} from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { ErrorPanel, InlineError, Loading, Notice } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import s from '@/components/seeker/seeker.module.css';
import { t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { CvOut, CvProfile, CvReviewItem, CvReviewOut } from '@/types/cv';

const MAX_BYTES = 5 * 1024 * 1024;
const carriesFiles = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
const looksLikePdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

const MASKED: Record<string, MessageKey> = {
  name: 'masked.name',
  email: 'masked.email',
  phone: 'masked.phone',
  url: 'masked.url',
  rrn: 'masked.rrn',
  birth: 'masked.birth',
  address: 'masked.address',
};

type CvTab = 'evaluation' | 'cv';

async function loadCv(): Promise<CvOut | null> {
  try {
    return await api.myCv();
  } catch (e) {
    if (errorCode(e) === 'CV_NOT_FOUND') return null;
    throw e;
  }
}

/**
 * AI CV Analysis & Editor matching ui-design/Job seeker · AI CV Analysis.png.
 * Per D25: displays real strengths/improvements (with affects_scoring flags and verified quotes),
 * zero fabricated CV scores or population percentiles.
 */
export default function Cv() {
  const { user } = useAuth();
  const { state, setData, reload } = useApi(loadCv, []);
  const prefs = useApi(() => api.myPreferences(), []);
  const recos = useApi(() => api.recommendations(20).catch(() => null), [state.status === 'ok' ? state.data?.id : null]);

  const [tab, setTab] = useState<CvTab>('evaluation');
  const [originalOpen, setOriginalOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = () => fileRef.current?.click();
  const upload = async (file: File) => {
    setUploadError(null);
    if (file.size > MAX_BYTES) {
      setUploadError(new ApiError(422, 'CV_TOO_LARGE', ''));
      return;
    }
    setUploading(true);
    try {
      setData(await api.uploadCv(file));
      setTab('cv');
    } catch (err) {
      setUploadError(err);
    } finally {
      setUploading(false);
    }
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void upload(file);
  };
  const onDropFiles = (files: File[]) => {
    if (files.length !== 1) return setUploadError(new ApiError(0, 'CV_ONE_FILE', ''));
    if (!looksLikePdf(files[0])) return setUploadError(new ApiError(422, 'CV_NOT_PDF', ''));
    void upload(files[0]);
  };

  useEffect(() => {
    const onDragOver = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e) || e.defaultPrevented) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    };
    const onDrop = (e: globalThis.DragEvent) => {
      if (carriesFiles(e) && !e.defaultPrevented) e.preventDefault();
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const cv = state.status === 'ok' ? state.data : null;
  const openToWork = prefs.state.status === 'ok' && prefs.state.data.profile_public;
  const recoList = recos.state.status === 'ok' && recos.state.data ? recos.state.data.items : [];

  return (
    <div className={w.page}>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={onFile} />

      {state.status === 'loading' && <Loading rows={6} />}
      {state.status === 'error' && <ErrorPanel error={state.error} onRetry={reload} />}
      {uploading && <Processing />}
      {state.status === 'ok' && !uploading && !cv && <Upload onPick={pick} onDropFiles={onDropFiles} error={uploadError} />}

      {state.status === 'ok' && !uploading && cv && (
        <>
          <section
            className={w.card}
            style={{
              padding: '16px 20px',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <InitialsAvatar name={user?.display_name || 'Seeker'} src={user?.avatar_data_url} size={46} tone="mint" />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
                    {user?.display_name ?? t('page.seeker.cv.title')}
                  </h1>
                  {openToWork && <StatusPill tone="emerald">{t('m6.cv.openToWork')}</StatusPill>}
                  <StatusPill tone={cv.confirmed ? 'emerald' : 'amber'}>
                    {cv.confirmed ? t('m6.cv.confirmedVer', { v: cv.version }) : t('m6.cv.draftVer', { v: cv.version })}
                  </StatusPill>
                </div>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
                  {t('m6.cv.metaLine', {
                    file: cv.file_name,
                    pages: cv.pages,
                    exp: monthsLabel(cv.total_experience_months),
                    date: formatDate(cv.created_at),
                  })}
                </p>
              </div>
            </div>
            <div className={w.headActions}>
              <button type="button" className={w.btnOutline} onClick={() => setOriginalOpen(true)}>
                <DocumentIcon width={15} height={15} />
                {t('m6.cv.viewOriginal')}
              </button>
              <button type="button" className={w.btnInk} onClick={pick}>
                <UploadIcon width={15} height={15} />
                {t('m6.cv.uploadNew')}
              </button>
            </div>
          </section>

          {uploadError != null && <UploadError error={uploadError} />}

          <CvWorkspace
            key={cv.id}
            cv={cv}
            tab={tab}
            setTab={setTab}
            recoList={recoList}
            justSaved={savedId === cv.id}
            onSaved={(next) => (setData(next), setSavedId(next.id))}
            onEdit={() => setSavedId(null)}
          />

          {originalOpen && <OriginalCvDrawer cv={cv} onClose={() => setOriginalOpen(false)} />}
        </>
      )}
    </div>
  );
}

function CvWorkspace({
  cv,
  tab,
  setTab,
  recoList,
  justSaved,
  onSaved,
  onEdit,
}: {
  cv: CvOut;
  tab: CvTab;
  setTab: (tab: CvTab) => void;
  recoList: Array<{
    job_id: number;
    title: string;
    company_name: string;
    match_score: number;
    match_level: 'very_good' | 'good' | 'reference';
  }>;
  justSaved: boolean;
  onSaved: (cv: CvOut) => void;
  onEdit: () => void;
}) {
  const location = useLocation();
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

  const highMatches = recoList.filter((r) => r.match_score >= 80).length;

  return (
    <>
      <div className={w.rowBetween} style={{ gap: 12 }}>
        <div className={designStyles.segmented} role="tablist" aria-label={t('page.seeker.cv.title')}>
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
            <button
              ref={focus.triggerRef}
              type="button"
              className={`${w.btnOutline} ${w.btnSm}`}
              onClick={() => (setEditing(true), onEdit())}
            >
              <PencilIcon width={14} height={14} />
              {t('cv.edit')}
            </button>
            {!cv.confirmed && (
              <button type="button" className={`${w.btnEmerald} ${w.btnSm}`} disabled={saving} onClick={saveCv}>
                {saving ? t('cv.saving') : t('cv.confirm')}
              </button>
            )}
          </div>
        )}

        {tab === 'cv' && editing && (
          <div className={w.headActions}>
            <button
              type="button"
              className={`${compareOriginal ? w.btnEmeraldSoft : w.btnOutline} ${w.btnSm}`}
              onClick={() => setCompareOriginal((v) => !v)}
            >
              <DocumentIcon width={14} height={14} />
              {compareOriginal ? t('m6.cv.hideOriginal') : t('m6.cv.compareOriginal')}
            </button>
          </div>
        )}
      </div>

      {justSaved && !editing && (
        <p className={ui.done} role="status" style={{ margin: 0 }}>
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
        <div className={w.dashBody}>
          <aside className={w.dashSide}>
            <section className={w.forestPanel} style={{ padding: 20, borderRadius: 18, gap: 14 }}>
              <div
                style={{
                  fontSize: 11.5,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--ds-ai-on-dark)',
                  fontWeight: 700,
                }}
              >
                {t('m6.cv.readinessHeading')}
              </div>
              <strong style={{ fontSize: 20, lineHeight: 1.2 }}>{cv.confirmed ? t('m6.cv.confirmedLabel') : t('m6.cv.draftLabel')}</strong>
              <span style={{ fontSize: 12.5, color: 'var(--ds-on-match-muted)', lineHeight: 1.5 }}>{t('m6.cv.factualNote')}</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgb(255 255 255 / 0.08)', display: 'grid', gap: 2 }}>
                  <strong style={{ fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{cv.profile.skills.length}</strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ds-on-match-muted)' }}>{t('cv.skills')}</span>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgb(255 255 255 / 0.08)', display: 'grid', gap: 2 }}>
                  <strong style={{ fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{cv.profile.experiences.length}</strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ds-on-match-muted)' }}>{t('cv.experiences')}</span>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgb(255 255 255 / 0.08)', display: 'grid', gap: 2 }}>
                  <strong style={{ fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>{cv.profile.projects.length}</strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ds-on-match-muted)' }}>{t('cv.projects')}</span>
                </div>
                <Link
                  to={paths.seeker.jobs}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgb(255 255 255 / 0.1)',
                    display: 'grid',
                    gap: 2,
                    color: 'inherit',
                    textDecoration: 'none',
                  }}
                >
                  <strong
                    style={{
                      fontSize: 18,
                      fontVariantNumeric: 'tabular-nums',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    {highMatches}
                    <ArrowRightIcon width={13} height={13} style={{ color: 'var(--ds-ai-on-dark)' }} />
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--ds-on-match-muted)' }}>{t('m6.cv.highMatchLabel')}</span>
                </Link>
              </div>
              <button type="button" className={w.btnEmerald} style={{ width: '100%' }} disabled={reviewBusy} onClick={runReview}>
                {reviewBusy ? t('cv.check.running') : review ? t('m6.cv.rerunCheck') : t('cv.check.run')}
              </button>
            </section>

            <section className={w.card} style={{ padding: '16px 18px', display: 'grid', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>{t('m6.cv.whySummary')}</h2>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--ds-muted)' }}>{t('m6.cv.whySummaryBody')}</p>
            </section>
          </aside>

          <section className={w.card} style={{ display: 'grid', gap: 16 }}>
            <div className={w.rowBetween}>
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{t('m6.cv.strengthsTitle')}</h2>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--ds-muted)' }}>
                  {cv.masked_kinds.length > 0
                    ? t('m6.cv.maskedPii', { kinds: cv.masked_kinds.map((k) => (MASKED[k] ? t(MASKED[k]) : k)).join(', ') })
                    : t('m6.cv.maskedReady')}
                </p>
              </div>
              {!cv.confirmed && (
                <button type="button" className={w.btnOutline} onClick={() => setTab('cv')}>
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
              <div
                style={{
                  padding: '44px 24px',
                  borderRadius: 16,
                  background: 'var(--ds-sunken)',
                  display: 'grid',
                  justifyItems: 'center',
                  textAlign: 'center',
                  gap: 12,
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: '50%',
                    background: 'var(--ds-emerald-soft)',
                    color: 'var(--ds-emerald-text)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <SparkleIcon width={20} height={20} />
                </span>
                <div style={{ display: 'grid', gap: 4, maxWidth: 420 }}>
                  <strong style={{ fontSize: 15.5, color: 'var(--ds-ink)' }}>{t('m6.cv.emptyCheckTitle')}</strong>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-muted)', lineHeight: 1.55 }}>{t('m6.cv.emptyCheckBody')}</p>
                </div>
                <button type="button" className={w.btnInk} style={{ marginTop: 4 }} disabled={reviewBusy} onClick={runReview}>
                  <SparkleIcon width={15} height={15} />
                  {t('cv.check.run')}
                </button>
              </div>
            )}

            {review && <ReviewAccordion strengths={review.strengths} improvements={review.improvements} onJumpToCv={() => setTab('cv')} />}
          </section>
        </div>
      )}

      {tab === 'cv' && (
        <div
          className={editing && compareOriginal ? s.editSplit : undefined}
          style={editing && compareOriginal ? undefined : { display: 'grid', gap: 16 }}
        >
          <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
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
                <span className={s.saveBarText} style={{ textAlign: 'right' }}>
                  {saveError != null ? <InlineError>{errorText(saveError)}</InlineError> : t('cv.newVersionHint', { v: cv.version + 1 })}
                </span>
              </div>
            )}
          </div>

          {editing && compareOriginal && (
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
    <div style={{ display: 'grid', gap: 8 }}>
      {rows.map(({ key, code, kind, item }) => {
        const open = openKey === key;
        return (
          <div key={key} style={{ borderBottom: '1px solid var(--ds-line-soft)', paddingBottom: 12 }}>
            <button
              type="button"
              onClick={() => setOpenKey(open ? '' : key)}
              style={{
                width: '100%',
                border: 0,
                background: 'transparent',
                padding: '8px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: 'var(--ds-sunken)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    flex: 'none',
                  }}
                >
                  {code}
                </span>
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ds-ink)' }}>{item.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
                    {kind === 'strength'
                      ? t('m6.cv.verifiedStrength')
                      : item.affects_scoring
                        ? t('m6.cv.affectsScoring')
                        : t('m6.cv.suggestedImprovement')}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <StatusPill tone={kind === 'strength' ? 'emerald' : 'amber'}>
                  {kind === 'strength' ? t('m6.cv.verified') : t('m6.cv.fixSuggested')}
                </StatusPill>
                {open ? <ChevronUpIcon width={16} height={16} /> : <ChevronDownIcon width={16} height={16} />}
              </div>
            </button>

            {open && (
              <div style={{ paddingLeft: 40, display: 'grid', gap: 10 }}>
                <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: 'var(--ds-ink-2)' }}>{item.detail}</p>
                {item.cv_quote && <EvidenceQuote quote={item.cv_quote} code={code} />}
                {kind === 'improvement' && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: '1px solid var(--color-gap-line)',
                      background: 'var(--color-gap-soft)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      fontSize: 13,
                      color: 'var(--color-gap-strong)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <AlertIcon width={15} height={15} />
                      {t('m6.cv.strengthenHint')}
                    </span>
                    <button
                      type="button"
                      className={w.btnOutline}
                      style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                      onClick={onJumpToCv}
                    >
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

function UploadError({ error }: { error: unknown }) {
  const location = useLocation();
  return (
    <InlineError>
      {errorText(error)}{' '}
      {errorCode(error) === 'AI_CONSENT_REQUIRED' && <Link to={consentPath(location.pathname)}>{t('shell.withdrawnAction')}</Link>}
    </InlineError>
  );
}

function Upload({ onPick, onDropFiles, error }: { onPick: () => void; onDropFiles: (files: File[]) => void; error: unknown }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const leave = () => ((depth.current = 0), setOver(false));
  const drag = {
    onDragEnter: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      leave();
      onDropFiles(Array.from(e.dataTransfer.files));
    },
  };
  return (
    <section className={cx(s.dropzone, s.cvColumn)} data-over={over || undefined} {...drag}>
      <span className={s.dropIcon}>
        <UploadIcon width={22} height={22} />
      </span>
      <p className={ui.emptyTitle}>{over ? t('cv.upload.drop') : t('cv.upload.title')}</p>
      <p className={ui.emptyBody}>{t('cv.upload.body')}</p>
      <button type="button" className={w.btnEmerald} onClick={onPick}>
        {t('cv.upload.pick')}
      </button>
      <p className={s.dropHint}>{t('cv.upload.dropHint')}</p>
      {error != null && <UploadError error={error} />}
      <p className={ui.caption}>
        {t('cv.upload.limits')}
        <br />
        {t('cv.upload.mask')} {t('cv.upload.consent')}
      </p>
    </section>
  );
}

function Processing() {
  return (
    <section className={cx(ui.panel, s.cvColumn)} aria-busy="true">
      <AiBusy>{t('cv.processing')}</AiBusy>
      <div style={{ marginTop: 16 }}>
        <Loading rows={5} panel={false} />
      </div>
    </section>
  );
}

function RuleCard() {
  return (
    <section className={s.ruleCard}>
      <h2>
        <InfoIcon width={16} height={16} />
        {t('cv.rule.title')}
      </h2>
      <p>{t('cv.rule.body')}</p>
    </section>
  );
}

function period(start: string | null, end: string | null) {
  const f = (d: string) => d.replace('-', '.');
  if (!start && !end) return '';
  return `${start ? f(start) : ''} – ${end ? f(end) : t('cv.present')}`;
}

function Source({ text, compare }: { text: string; compare?: string }) {
  const clean = text.trim();
  if (!clean || (compare && clean === compare.trim())) return null;
  return (
    <span className={s.sourceLine}>
      <span className={s.sourceLabel}>{t('cv.source')}</span>
      <span>{clean}</span>
    </span>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className={s.section}>
      <h2 className={s.sectionHead}>
        {title}
        {count !== undefined && <span className={ui.count}>{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function ProfileView({
  profile,
  editing,
  update,
  firstFieldRef,
}: {
  profile: CvProfile;
  editing: boolean;
  update: (p: Partial<CvProfile>) => void;
  firstFieldRef?: Ref<HTMLTextAreaElement>;
}) {
  const [newSkill, setNewSkill] = useState('');
  const addSkill = () => {
    const v = newSkill.trim().replace(/\s+/g, ' ');
    if (v && !profile.skills.some((x) => x.toLowerCase() === v.toLowerCase())) update({ skills: [...profile.skills, v] });
    setNewSkill('');
  };

  const nothing =
    !profile.summary &&
    !profile.skills.length &&
    !profile.experiences.length &&
    !profile.projects.length &&
    !profile.education.length &&
    !profile.certificates.length;
  if (nothing && !editing) return <p className={ui.caption}>{t('cv.emptySection')}</p>;

  return (
    <>
      {(editing || profile.summary) && (
        <Section title={t('cv.summary')}>
          {editing ? (
            <textarea
              ref={firstFieldRef}
              className={cx(ui.textarea, ui.autoGrow)}
              rows={2}
              maxLength={500}
              value={profile.summary}
              aria-label={t('cv.summary')}
              onChange={(e) => update({ summary: e.target.value })}
            />
          ) : (
            <p className={ui.body}>{profile.summary}</p>
          )}
        </Section>
      )}

      {(editing || profile.skills.length > 0) && (
        <Section title={t('cv.skills')} count={profile.skills.length}>
          {profile.skills.length > 0 && (
            <div className={ui.chips}>
              {profile.skills.map((x) => (
                <span key={x} className={editing ? s.skillChip : ui.tag}>
                  {x}
                  {editing && (
                    <button
                      type="button"
                      aria-label={t('common.remove', { name: x })}
                      onClick={() => update({ skills: profile.skills.filter((y) => y !== x) })}
                    >
                      <XIcon width={14} height={14} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          {editing && (
            <div className={ui.chipInput} style={{ marginTop: 10, maxWidth: 360 }}>
              <input
                className={ui.input}
                value={newSkill}
                maxLength={100}
                placeholder={t('cv.skillAddPlaceholder')}
                aria-label={t('cv.skillAdd')}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSkill())}
              />
              <button type="button" className={w.btnOutline} onClick={addSkill}>
                <PlusIcon width={15} height={15} />
                {t('common.add')}
              </button>
            </div>
          )}
        </Section>
      )}

      {profile.experiences.length > 0 && (
        <Section title={t('cv.experiences')}>
          {profile.experiences.map((x, i) => {
            const p = period(x.start, x.end);
            const heading = [x.org, x.role].filter(Boolean).join(' · ');
            return (
              <div key={i} className={cx(s.entry, !p && s.entrySingle)}>
                {p && <span className={s.entryPeriod}>{p}</span>}
                <div className={s.entryBody}>
                  {editing ? (
                    <div className={s.editGrid}>
                      <label className={ui.field}>
                        <span className={ui.label}>{t('cv.org')}</span>
                        <input className={ui.input} value={x.org} readOnly />
                      </label>
                      <label className={ui.field}>
                        <span className={ui.label}>{t('cv.role')}</span>
                        <input
                          className={ui.input}
                          value={x.role}
                          maxLength={100}
                          onChange={(e) =>
                            update({ experiences: profile.experiences.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)) })
                          }
                        />
                      </label>
                      <label className={ui.field} style={{ gridColumn: '1 / -1' }}>
                        <span className={ui.label}>{t('cv.descriptionLabel')}</span>
                        <textarea
                          className={cx(ui.textarea, ui.autoGrow)}
                          rows={2}
                          maxLength={2000}
                          value={x.description}
                          onChange={(e) =>
                            update({
                              experiences: profile.experiences.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)),
                            })
                          }
                        />
                      </label>
                    </div>
                  ) : (
                    <>
                      <span className={s.entryTitle}>{heading}</span>
                      {x.description && <p className={ui.body}>{x.description}</p>}
                    </>
                  )}
                  <Source text={x.source} compare={x.description || heading} />
                </div>
              </div>
            );
          })}
        </Section>
      )}

      {profile.projects.length > 0 && (
        <Section title={t('cv.projects')}>
          {profile.projects.map((x, i) => (
            <div key={i} className={cx(s.entry, !x.role && s.entrySingle)}>
              {x.role && <span className={s.entryPeriod}>{x.role}</span>}
              <div className={s.entryBody}>
                <span className={s.entryTitle}>{x.name}</span>
                {editing ? (
                  <textarea
                    className={cx(ui.textarea, ui.autoGrow)}
                    rows={2}
                    maxLength={2000}
                    value={x.description}
                    aria-label={t('cv.descriptionLabel')}
                    onChange={(e) =>
                      update({ projects: profile.projects.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)) })
                    }
                  />
                ) : (
                  x.description && <p className={ui.body}>{x.description}</p>
                )}
                {x.tech.length > 0 && (
                  <span className={s.tagRow}>
                    {x.tech.map((tech) => (
                      <span key={tech} className={ui.tag}>
                        {tech}
                      </span>
                    ))}
                  </span>
                )}
                <Source text={x.source} compare={x.description || x.name} />
              </div>
            </div>
          ))}
        </Section>
      )}

      {profile.education.length > 0 && (
        <Section title={t('cv.education')}>
          {profile.education.map((x, i) => {
            const heading = [x.school, x.major].filter(Boolean).join(' · ');
            return (
              <div key={i} className={cx(s.entry, !x.degree && s.entrySingle)}>
                {x.degree && <span className={s.entryPeriod}>{x.degree}</span>}
                <div className={s.entryBody}>
                  {editing ? (
                    <div className={s.editGrid}>
                      <label className={ui.field}>
                        <span className={ui.label}>{t('cv.major')}</span>
                        <input
                          className={ui.input}
                          value={x.major}
                          maxLength={100}
                          onChange={(e) =>
                            update({ education: profile.education.map((y, j) => (j === i ? { ...y, major: e.target.value } : y)) })
                          }
                        />
                      </label>
                    </div>
                  ) : (
                    <span className={s.entryTitle}>{heading}</span>
                  )}
                  <Source text={x.source} compare={heading} />
                </div>
              </div>
            );
          })}
        </Section>
      )}

      {profile.certificates.length > 0 && (
        <Section title={t('cv.certificates')}>
          {profile.certificates.map((x, i) => {
            const dateStr = x.date?.replace('-', '') ? x.date.replace('-', '.') : '';
            return (
              <div key={i} className={cx(s.entry, !dateStr && s.entrySingle)}>
                {dateStr && <span className={s.entryPeriod}>{dateStr}</span>}
                <div className={s.entryBody}>
                  <span className={s.entryTitle}>{x.name}</span>
                  <Source text={x.source} compare={x.name} />
                </div>
              </div>
            );
          })}
        </Section>
      )}
    </>
  );
}

function OriginalCvContent({ cv, onClose }: { cv: CvOut; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = cv.masked_text?.trim() ?? '';
  const maskedKinds = cv.masked_kinds.map((k) => (MASKED[k] ? t(MASKED[k]) : k)).join(', ');

  const copy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-secure contexts
    }
  };

  return (
    <>
      <div className={s.originalHead}>
        <div style={{ minWidth: 0 }}>
          <h2 className={s.originalTitle}>{t('m6.cv.originalTitle')}</h2>
          <p className={s.originalMeta}>{t('m6.cv.originalMeta', { file: cv.file_name, pages: cv.pages })}</p>
        </div>
        <div className={s.originalActions}>
          {text && (
            <button type="button" className={`${w.btnOutline} ${w.btnSm}`} onClick={() => void copy()}>
              {copied ? <CheckIcon width={14} height={14} /> : <ClipboardIcon width={14} height={14} />}
              {copied ? t('m6.cv.copied') : t('m6.cv.copyText')}
            </button>
          )}
          <button type="button" className={s.originalClose} onClick={onClose} aria-label={t('common.close')}>
            <XIcon width={15} height={15} />
          </button>
        </div>
      </div>

      <div className={s.originalNotice}>
        <ShieldLockIcon width={15} height={15} />
        <span>{maskedKinds ? t('m6.cv.originalPrivacy', { kinds: maskedKinds }) : t('m6.cv.originalPrivacyNone')}</span>
      </div>

      <div className={s.originalBody}>
        {text ? (
          <pre className={s.originalPre}>{text}</pre>
        ) : (
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ds-muted)' }}>{t('m6.cv.originalEmpty')}</p>
        )}
      </div>
    </>
  );
}

function OriginalCvDrawer({ cv, onClose }: { cv: CvOut; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className={s.originalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={t('m6.cv.originalTitle')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={s.originalDrawer}>
        <OriginalCvContent cv={cv} onClose={onClose} />
      </div>
    </div>
  );
}
