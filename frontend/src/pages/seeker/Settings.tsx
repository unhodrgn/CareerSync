import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import AccountSettingsSection from '@/components/common/AccountSettingsSection';
import { designStyles, SegmentedTabPill, StatusPill } from '@/components/common/DesignBlocks';
import { ArrowRightIcon, CheckIcon, DocumentIcon, ShieldLockIcon, SlidersIcon, SparkleIcon } from '@/components/common/icons';
import { InlineError } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import { onTabListKey } from '@/components/common/tabKeys';
import Preferences from './Preferences';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';

type SettingsTab = 'account' | 'preferences' | 'privacy';

const PRIVACY_FEATURES = [
  { titleKey: 'm6.settings.privacyFeat1Title' as const, descKey: 'm6.settings.privacyFeat1Desc' as const },
  { titleKey: 'm6.settings.privacyFeat2Title' as const, descKey: 'm6.settings.privacyFeat2Desc' as const },
  { titleKey: 'm6.settings.privacyFeat3Title' as const, descKey: 'm6.settings.privacyFeat3Desc' as const },
  { titleKey: 'm6.settings.privacyFeat4Title' as const, descKey: 'm6.settings.privacyFeat4Desc' as const },
];

/** Seeker Settings page: horizontal segmented tabs (Account, Job preferences, Privacy & AI consent). */
export default function Settings({ initialTab }: { initialTab?: SettingsTab }) {
  const { user, setUser } = useAuth();
  const location = useLocation();
  const [tab, setTab] = useState<SettingsTab>(() => {
    if (initialTab) return initialTab;
    if (location.pathname === paths.seeker.preferences) return 'preferences';
    return 'account';
  });

  useEffect(() => {
    if (location.pathname === paths.seeker.preferences) {
      setTab('preferences');
    } else if (location.pathname === paths.seeker.settings && !initialTab) {
      setTab('account');
    }
  }, [location.pathname, initialTab]);

  const [prefsOpened, setPrefsOpened] = useState(tab === 'preferences');
  if (tab === 'preferences' && !prefsOpened) setPrefsOpened(true);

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
      <div
        className={designStyles.segmented}
        role="tablist"
        onKeyDown={onTabListKey}
        aria-label={t('m6.settings.navAria')}
        style={{ justifySelf: 'start' }}
      >
        {(
          [
            ['account', t('m6.settings.tabAccount')],
            ['preferences', t('m6.settings.tabPreferences')],
            ['privacy', t('m6.settings.tabPrivacy')],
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
            {tab === key && <SegmentedTabPill layoutId="seeker-settings-tabs" />}
            <span className={designStyles.segLabel}>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'account' && (
        <AccountSettingsSection
          roleLabel={t('account.roleSeeker')}
          workspaceLabel={t('m6.settings.workspaceLabel')}
          displayNameHint={t('m6.settings.displayNameHint')}
          emailHint={t('m6.settings.emailHint')}
          headerActions={
            <>
              <Link to={paths.seeker.cv} className={`${w.btnOutline} ${w.btnSm}`}>
                <DocumentIcon width={14} height={14} />
                {t('m6.settings.manageCv')}
              </Link>
              <button type="button" className={`${w.btnInk} ${w.btnSm}`} onClick={() => setTab('preferences')}>
                <SlidersIcon width={14} height={14} />
                {t('m6.settings.editPrefs')}
              </button>
            </>
          }
        />
      )}

      {/* Kept once opened, so what is typed there survives a look at another tab */}
      {prefsOpened && (
        <div hidden={tab !== 'preferences'}>
          <Preferences embedded />
        </div>
      )}

      {tab === 'privacy' && (
        <div className={w.stackMd}>
          <section className={w.card} style={{ padding: '22px 26px', display: 'grid', gap: 18 }}>
            <div className={w.rowBetween} style={{ gap: 12 }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('account.consent')}</h2>
                  <StatusPill tone={withdrawn ? 'red' : 'emerald'}>
                    {withdrawn ? t('account.withdrawn') : `${t('account.aiAgreed')} · v${user.consent_version ?? '—'}`}
                  </StatusPill>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>
                  {t('m6.settings.privacyFeaturesTitle')}
                </p>
              </div>
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: withdrawn ? 'var(--color-danger-soft)' : 'var(--ds-emerald-soft)',
                  color: withdrawn ? 'var(--color-danger)' : 'var(--ds-emerald-text)',
                  display: 'grid',
                  placeItems: 'center',
                  flex: 'none',
                }}
              >
                <ShieldLockIcon width={18} height={18} />
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {PRIVACY_FEATURES.map((feat) => (
                <div
                  key={feat.titleKey}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 14,
                    background: 'var(--ds-sunken)',
                    border: '1px solid var(--ds-line-soft)',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 17, fontWeight: 600, color: 'var(--ds-ink)' }}>
                    {withdrawn ? (
                      <ShieldLockIcon width={14} height={14} style={{ color: 'var(--ds-muted)', flex: 'none' }} />
                    ) : (
                      <SparkleIcon width={14} height={14} style={{ color: 'var(--ds-emerald-text)', flex: 'none' }} />
                    )}
                    {t(feat.titleKey)}
                  </div>
                  <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', lineHeight: 1.5, color: 'var(--ds-muted)' }}>{t(feat.descKey)}</p>
                </div>
              ))}
            </div>

            {withdrawn ? (
              <div
                ref={focus.fallbackRef}
                tabIndex={-1}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: 'var(--ds-sunken)',
                  border: '1px solid var(--ds-line)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                {justWithdrew && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      color: 'var(--ds-emerald-text)',
                      fontSize: 'var(--ds-text-body)',
                      fontWeight: 600,
                    }}
                  >
                    <CheckIcon width={16} height={16} />
                    {t('account.withdrawnDone')}
                  </span>
                )}
                <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-ink-2)', lineHeight: 1.55 }}>
                  {t('account.withdrawnBody')}
                </p>
                <div>
                  <Link to={consentPath(paths.seeker.settings)} className={w.btnEmerald}>
                    {t('account.reconsent')}
                    <ArrowRightIcon width={14} height={14} />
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
                <strong style={{ fontSize: 'var(--ds-text-heading)' }}>{t('account.withdrawTitle')}</strong>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--ds-text-body)', display: 'grid', gap: 4, lineHeight: 1.5 }}>
                  <li>{t('account.withdraw1')}</li>
                  <li>{t('account.withdraw2')}</li>
                  <li>{t('account.withdraw3')}</li>
                  <li>{t('account.withdraw4')}</li>
                </ul>
                {error != null && <InlineError>{errorText(error)}</InlineError>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button type="button" className={w.btnDanger} disabled={busy} onClick={withdraw}>
                    {busy ? t('account.withdrawing') : t('account.withdrawConfirm')}
                  </button>
                  <button type="button" className={w.btnOutline} disabled={busy} onClick={() => setConfirmWithdraw(false)}>
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  paddingTop: 16,
                  borderTop: '1px solid var(--ds-line)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ maxWidth: 520 }}>
                  <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--ds-ink)' }}>{t('m6.settings.withdrawSectionTitle')}</div>
                  <p style={{ margin: '2px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)', lineHeight: 1.5 }}>
                    {t('m6.settings.withdrawSectionDesc')}
                  </p>
                </div>
                <button
                  ref={focus.triggerRef}
                  type="button"
                  className={`${w.btnOutline} ${w.btnSm}`}
                  style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger-line)' }}
                  onClick={() => setConfirmWithdraw(true)}
                >
                  {t('account.withdraw')}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
