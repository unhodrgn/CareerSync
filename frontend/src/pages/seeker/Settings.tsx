import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { formatDate } from '@/components/common/format';
import { CheckIcon } from '@/components/common/icons';
import { InlineError } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import Preferences from './Preferences';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';

type SettingsTab = 'account' | 'preferences' | 'privacy';

/** Seeker Settings page matching ui-design/Job seeker · Settings.png (Account, Job preferences, Privacy & AI consent). */
export default function Settings({ initialTab }: { initialTab?: SettingsTab }) {
  const { user, setUser } = useAuth();
  const location = useLocation();
  const [tab, setTab] = useState<SettingsTab>(() => {
    if (initialTab) return initialTab;
    if (location.pathname === paths.seeker.preferences) return 'preferences';
    return 'account';
  });

  useEffect(() => {
    if (location.pathname === paths.seeker.preferences) setTab('preferences');
  }, [location.pathname]);

  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [justWithdrew, setJustWithdrew] = useState(false);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLDivElement>(confirmWithdraw);

  if (!user) return null;
  const withdrawn = aiConsentWithdrawn(user);

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      setUser(await api.withdrawAiConsent());
      setConfirmWithdraw(false);
      setJustWithdrew(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={w.page}>

      <div className={w.settingsLayout}>
        <div className={w.settingsNav} role="tablist" aria-label={t('m6.settings.navAria')}>
          {([
            ['account', t('m6.settings.tabAccount')],
            ['preferences', t('m6.settings.tabPreferences')],
            ['privacy', t('m6.settings.tabPrivacy')],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={w.settingsTab}
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          {tab === 'account' && (
            <section className={w.card} style={{ padding: '24px 28px' }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('account.profile')}</h2>
              <p style={{ margin: '4px 0 12px', fontSize: 13, color: 'var(--ds-muted)' }}>
                {t('m6.settings.accountSub')}
              </p>

              <dl className={w.dlList}>
                <div className={w.settingRow}>
                  <dt>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{t('account.name')}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('m6.settings.displayNameHint')}</div>
                  </dt>
                  <dd className={w.dlValue}>{user.display_name}</dd>
                </div>

                <div className={w.settingRow}>
                  <dt>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{t('account.email')}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('m6.settings.emailHint')}</div>
                  </dt>
                  <dd className={w.dlValue}>{user.email}</dd>
                </div>

                <div className={w.settingRow}>
                  <dt>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{t('m6.settings.roleAndJoined')}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('m6.settings.workspaceLabel')}</div>
                  </dt>
                  <dd className={w.dlValue} style={{ color: 'var(--ds-ink-2)' }}>
                    {t('m6.settings.joinedOn', { role: t('account.roleSeeker'), date: formatDate(user.created_at) })}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {tab === 'preferences' && <Preferences embedded />}

          {tab === 'privacy' && (
            <section className={w.card} style={{ padding: '24px 28px', display: 'grid', gap: 16 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('account.consent')}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                  {t('m6.settings.consentVersion', { v: user.consent_version ?? '—' })} ·{' '}
                  {withdrawn ? t('account.withdrawn') : t('account.aiAgreed')}
                </p>
              </div>

              {withdrawn ? (
                <div ref={focus.fallbackRef} tabIndex={-1} style={{ display: 'grid', gap: 12 }}>
                  {justWithdrew && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ds-emerald-text)', fontWeight: 600 }}>
                      <CheckIcon width={16} height={16} />
                      {t('account.withdrawnDone')}
                    </span>
                  )}
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ds-ink-2)' }}>{t('account.withdrawnBody')}</p>
                  <div>
                    <Link to={consentPath(paths.seeker.settings)} className={w.btnEmerald}>
                      {t('account.reconsent')}
                    </Link>
                  </div>
                </div>
              ) : confirmWithdraw ? (
                <div
                  ref={focus.regionRef}
                  tabIndex={-1}
                  role="group"
                  aria-label={t('account.withdrawTitle')}
                  style={{
                    padding: 16,
                    borderRadius: 14,
                    border: '1px solid var(--color-gap-line)',
                    background: 'var(--color-gap-soft)',
                    display: 'grid',
                    gap: 10,
                  }}
                >
                  <strong>{t('account.withdrawTitle')}</strong>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>
                    <li>{t('account.withdraw1')}</li>
                    <li>{t('account.withdraw2')}</li>
                    <li>{t('account.withdraw3')}</li>
                    <li>{t('account.withdraw4')}</li>
                  </ul>
                  {error != null && <InlineError>{errorText(error)}</InlineError>}
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type="button" className={w.btnInk} disabled={busy} onClick={withdraw}>
                      {busy ? t('account.withdrawing') : t('account.withdrawConfirm')}
                    </button>
                    <button type="button" className={w.btnOutline} disabled={busy} onClick={() => setConfirmWithdraw(false)}>
                      {t('common.cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ borderTop: '1px solid var(--ds-line)', paddingTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    ref={focus.triggerRef}
                    type="button"
                    className={w.btnOutline}
                    style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
                    onClick={() => setConfirmWithdraw(true)}
                  >
                    {t('account.withdraw')}
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
