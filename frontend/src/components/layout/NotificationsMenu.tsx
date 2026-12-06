import { useRef } from 'react';
import { generatePath, Link } from 'react-router';
import { formatDate } from '@/components/common/format';
import { BellIcon } from '@/components/common/icons';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import type { Role } from '@/types/common';
import s from './AppShell.module.css';
import { useDismiss } from './useDismiss';
import type { ShellAlerts } from './useShellAlerts';

/** The bell and its popover: a seeker's pending offers, or a company's latest applications. */
export function NotificationsMenu({
  role,
  notifOpen,
  onToggle,
  onClose,
  alerts,
}: {
  role: Role;
  notifOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  alerts: ShellAlerts;
}) {
  const { pendingOffers, pendingOfferItems, companyAlerts, recentApps } = alerts;
  const notifRef = useRef<HTMLDivElement>(null);
  useDismiss(notifOpen, notifRef, onClose);
  const bellPath = role === 'seeker' ? paths.seeker.offers : paths.company.candidatesList;
  const bellCount = role === 'seeker' ? pendingOffers : companyAlerts;
  const bellLabel =
    bellCount > 0
      ? t(role === 'seeker' ? 'm6.shell.seekerNotifAria' : 'm6.shell.companyNotifAria', { n: bellCount })
      : t('m6.shell.notifications');

  return (
    <div ref={notifRef} className={s.notifWrap}>
      <button
        type="button"
        className={s.iconCircleBtn}
        aria-label={bellLabel}
        title={bellLabel}
        aria-expanded={notifOpen}
        aria-haspopup="dialog"
        onClick={onToggle}
      >
        <BellIcon width={18} height={18} />
        {bellCount > 0 && <span className={s.bellDot} aria-hidden="true" />}
      </button>

      {notifOpen && (
        <div className={s.notifPopover} role="dialog" aria-label={t('m6.shell.notifTitle')}>
          <div className={s.notifHead}>
            <h2 className={s.notifTitle}>{t('m6.shell.notifTitle')}</h2>
            {bellCount > 0 && <span className={s.navBadge}>{bellCount}</span>}
          </div>

          {role === 'company' ? (
            <>
              {companyAlerts > 0 && (
                <div className={s.notifSummary}>
                  {t('m6.shell.notifCompanySummary', {
                    n: companyAlerts,
                  })}
                </div>
              )}
              {recentApps.length === 0 ? (
                <div className={s.notifEmpty}>{t('m6.shell.notifEmpty')}</div>
              ) : (
                <ul className={s.notifList}>
                  {recentApps.map((item) => (
                    <li key={item.application_id}>
                      <Link
                        to={`${generatePath(paths.company.applicants, { jobId: String(item.job_id) })}?selected=${item.application_id}`}
                        className={s.notifItem}
                        onClick={onClose}
                      >
                        <div className={s.notifItemMeta}>
                          <div className={s.notifItemTitle}>{item.name}</div>
                          <div className={s.notifItemSub}>
                            {item.job_title} · {formatDate(item.applied_at)}
                          </div>
                        </div>
                        {item.fit !== null && (
                          <span className={s.notifFit}>
                            {Math.round(item.fit)}
                            {t('match.points')}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <div className={s.notifFoot}>
                <Link to={bellPath} className={s.notifFootLink} onClick={onClose}>
                  {t('m6.shell.notifCompanyAll')} →
                </Link>
              </div>
            </>
          ) : (
            <>
              {pendingOffers > 0 && (
                <div className={s.notifSummary}>
                  {t('m6.shell.notifSeekerSummary', {
                    n: pendingOffers,
                  })}
                </div>
              )}
              {pendingOfferItems.length === 0 ? (
                <div className={s.notifEmpty}>{t('m6.shell.notifEmpty')}</div>
              ) : (
                <ul className={s.notifList}>
                  {pendingOfferItems.map((offer) => (
                    <li key={offer.offer_id}>
                      <Link to={paths.seeker.offers} className={s.notifItem} onClick={onClose}>
                        <div className={s.notifItemMeta}>
                          <div className={s.notifItemTitle}>
                            {t('m6.shell.notifOfferFrom', {
                              company: offer.company_name,
                            })}
                          </div>
                          <div className={s.notifItemSub}>
                            {offer.job?.title ?? ''} · {formatDate(offer.created_at)}
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <div className={s.notifFoot}>
                <Link to={bellPath} className={s.notifFootLink} onClick={onClose}>
                  {t('m6.shell.notifSeekerAll')} →
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
