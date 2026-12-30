import { t } from '@/i18n';
import { cx } from './Page';
import ui from './ui.module.css';

/** Previous / next for an offset-paged list; renders nothing when everything fits on one page. */
export function Pager({
  total,
  limit,
  offset,
  onChange,
}: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.ceil(total / limit);
  return (
    <nav
      aria-label={t('common.pagination')}
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 16 }}
    >
      <button type="button" className={cx(ui.btn, ui.secondary, ui.small)} disabled={page <= 1} onClick={() => onChange(offset - limit)}>
        {t('common.prevPage')}
      </button>
      <span className={ui.caption} aria-live="polite">
        {t('common.pageOf', { page, pages })}
      </span>
      <button
        type="button"
        className={cx(ui.btn, ui.secondary, ui.small)}
        disabled={page >= pages}
        onClick={() => onChange(offset + limit)}
      >
        {t('common.nextPage')}
      </button>
    </nav>
  );
}
