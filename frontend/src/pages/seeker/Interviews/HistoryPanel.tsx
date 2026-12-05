import { useState } from 'react';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import type { ApiState } from '@/api/useApi';
import { AiNotice } from '@/components/common/AiNotice';
import { StatusPill } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CheckIcon, TrashIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { HistoryPageOut, SessionSummaryOut } from '@/types/interview';
import css from './Interviews.module.css';
import { sessionStatusLabel } from './labels';

/** Past and open sessions, newest first, with "Load more", opening one (room or feedback) and deleting one after a confirm. */
export function HistoryPanel({
  history,
  onRetry,
  items,
  hasMore,
  loadingOlder,
  onLoadOlder,
  onOpen,
  onDeleted,
  onError,
  onOpenRoom,
}: {
  history: ApiState<HistoryPageOut>;
  onRetry: () => void;
  items: SessionSummaryOut[];
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  onOpen: (item: SessionSummaryOut) => void;
  onDeleted: (id: number) => void;
  onError: (message: string) => void;
  onOpenRoom: () => void;
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteFocus = useConfirmFocus<HTMLButtonElement, HTMLDivElement>(confirmDeleteId !== null);

  const remove = async (id: number) => {
    setDeleteBusy(true);
    try {
      await api.deleteInterviewSession(id);
      onDeleted(id);
      setConfirmDeleteId(null);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <section className={w.tableCard}>
      {history.status === 'loading' && <Loading rows={5} />}
      {history.status === 'error' && <ErrorPanel error={history.error} onRetry={onRetry} />}
      {history.status === 'ok' && (
        <>
          {confirmDeleteId !== null && (
            <div
              ref={deleteFocus.regionRef}
              tabIndex={-1}
              role="group"
              aria-label={t('m6.sInt.deleteConfirmTitle')}
              className={css.deleteConfirm}
            >
              <div>
                <strong className={css.deleteTitle}>{t('m6.sInt.deleteConfirmTitle')}</strong>
                <p className={css.bannerNote}>{t('m6.sInt.deleteConfirmBody')}</p>
              </div>
              <div className={css.row8}>
                <button
                  type="button"
                  className={cx(w.btnDanger, w.btnSm)}
                  disabled={deleteBusy}
                  onClick={() => void remove(confirmDeleteId)}
                >
                  {t('m6.sInt.deleteConfirmDo')}
                </button>
                <button type="button" className={cx(w.btnOutline, w.btnSm)} disabled={deleteBusy} onClick={() => setConfirmDeleteId(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          )}
          {items.length === 0 ? (
            <Empty
              title={t('m6.sInt.historyEmptyTitle')}
              body={t('m6.sInt.historyEmptyBody')}
              action={
                <button type="button" className={w.btnInk} onClick={onOpenRoom}>
                  {t('m6.sInt.openRoom')}
                </button>
              }
            />
          ) : (
            <div className={w.tableWrap}>
              <table className={cx(w.dataTable, w.responsiveTable)}>
                <thead>
                  <tr>
                    <th>{t('m6.sInt.colRole')}</th>
                    <th>{t('m6.sInt.colDate')}</th>
                    <th>{t('m6.sInt.colStatus')}</th>
                    <th>{t('m6.sInt.colFeedback')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td data-label={t('m6.sInt.colRole')}>
                        <div className={css.roleName}>{item.job_title ?? t('m6.sInt.jobFallback', { id: item.job_id })}</div>
                      </td>
                      <td data-label={t('m6.sInt.colDate')}>{formatDate(item.created_at)}</td>
                      <td data-label={t('m6.sInt.colStatus')}>
                        <StatusPill tone={item.status === 'completed' ? 'emerald' : item.joinable ? 'blue' : 'neutral'}>
                          {sessionStatusLabel(item.status)}
                        </StatusPill>
                      </td>
                      <td data-label={t('m6.sInt.colFeedback')}>
                        {item.feedback_status === 'ready' ? <CheckIcon width={15} height={15} className={css.doneIcon} /> : '—'}
                      </td>
                      <td className={css.cellEnd}>
                        <div className={css.rowActions}>
                          <button
                            type="button"
                            className={cx(item.joinable ? w.btnEmeraldSoft : w.btnOutline, w.btnSm)}
                            onClick={() => onOpen(item)}
                          >
                            {item.joinable ? t('m6.sInt.openRoom') : t('m6.sInt.tabFeedback')}
                          </button>
                          <button
                            ref={confirmDeleteId === item.id ? deleteFocus.triggerRef : undefined}
                            type="button"
                            className={cx(w.btnOutline, w.btnIcon)}
                            aria-label={t('m6.sInt.deleteLabel')}
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            <TrashIcon width={14} height={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {hasMore && (
                <div className={css.loadMore}>
                  <button type="button" className={cx(w.btnOutline, w.btnSm)} disabled={loadingOlder} onClick={onLoadOlder}>
                    {t('common.loadMore')}
                  </button>
                </div>
              )}
            </div>
          )}
          <footer className={w.dashFootnote}>
            <AiNotice notice={history.data.notice} />
          </footer>
        </>
      )}
    </section>
  );
}
