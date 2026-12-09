import { useState } from 'react';
import { api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/auth/AuthContext';
import { InitialsAvatar, StatusPill } from '@/components/common/DesignBlocks';
import { formatDate, monthsLabel } from '@/components/common/format';
import { DocumentIcon, TrashIcon, UploadIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { CvOut } from '@/types/cv';
import css from './Cv.module.css';
import { CvWorkspace, type CvTab } from './CvWorkspace';
import { OriginalCvDrawer } from './OriginalCv';
import { Processing, Upload, UploadError } from './Upload';
import { useCvUpload } from './useCvUpload';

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
  const [savedId, setSavedId] = useState<number | null>(null);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { fileRef, pick, onFile, onDropFiles, uploading, uploadError } = useCvUpload((next) => {
    setData(next);
    setTab('cv');
  });

  const cv = state.status === 'ok' ? state.data : null;

  const deleteCv = async (profileId: number) => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteCv(profileId);
      setDeleteAsk(false);
      reload(); // the next newest CV, or the upload screen
    } catch (err) {
      setDeleteError(errorText(err));
    } finally {
      setDeleteBusy(false);
    }
  };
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
          <section className={cx(w.card, css.headerCard)}>
            <div className={css.identity}>
              <InitialsAvatar name={user?.display_name || 'Seeker'} src={user?.avatar_data_url} size={46} tone="mint" />
              <div className={css.minW0}>
                <div className={css.nameRow}>
                  <h1 className={css.name}>{user?.display_name ?? t('page.seeker.cv.title')}</h1>
                  {openToWork && <StatusPill tone="emerald">{t('m6.cv.openToWork')}</StatusPill>}
                  <StatusPill tone={cv.confirmed ? 'emerald' : 'amber'}>
                    {cv.confirmed ? t('m6.cv.confirmedVer', { v: cv.version }) : t('m6.cv.draftVer', { v: cv.version })}
                  </StatusPill>
                </div>
                <p className={css.meta}>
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
              {!deleteAsk && (
                <button type="button" className={w.btnOutline} onClick={() => (setDeleteAsk(true), setDeleteError(null))}>
                  <TrashIcon width={15} height={15} />
                  {t('cv.delete.open')}
                </button>
              )}
            </div>
          </section>

          {deleteAsk && (
            <section className={w.card} role="alert" style={{ padding: '16px 22px', display: 'grid', gap: 10 }}>
              <p style={{ margin: 0 }}>{t('cv.delete.confirm', { file: cv.file_name })}</p>
              {deleteError && <InlineError>{deleteError}</InlineError>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button type="button" className={w.btnInk} disabled={deleteBusy} onClick={() => void deleteCv(cv.id)}>
                  {deleteBusy ? t('cv.delete.deleting') : t('cv.delete.submit')}
                </button>
                <button type="button" className={w.btnOutline} disabled={deleteBusy} onClick={() => setDeleteAsk(false)}>
                  {t('common.cancel')}
                </button>
              </div>
            </section>
          )}

          {uploadError != null && <UploadError error={uploadError} />}

          <CvWorkspace
            key={cv.id}
            cv={cv}
            tab={tab}
            setTab={setTab}
            highMatches={recoList.filter((r) => r.match_score >= 80).length}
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
