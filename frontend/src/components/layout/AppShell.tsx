import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { aiConsentWithdrawn, consentPath, homeFor, useAuth } from '@/auth/AuthContext';
import { AppMotionProvider } from '@/components/common/appMotion';
import BrandLogo from '@/components/common/BrandLogo';
import LanguageSwitcher from '@/components/common/LanguageSwitcher';
import { ListIcon, SearchIcon } from '@/components/common/icons';
import { t, useLocale } from '@/i18n';
import { paths } from '@/routes/paths';
import type { Role } from '@/types/common';
import { AccountMenu } from './AccountMenu';
import s from './AppShell.module.css';
import { NotificationsMenu } from './NotificationsMenu';
import { headerMetaFor } from './shellNav';
import { Sidebar } from './Sidebar';
import { useDrawer } from './useDrawer';
import { useRouteFocus } from './useRouteFocus';
import { useShellAlerts } from './useShellAlerts';

const MAIN_ID = 'main-content';
const SIDEBAR_STORAGE_KEY = 'careersync.sidebar.collapsed';

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeCollapsedPreference(collapsed: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function SkipLink() {
  const skip = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    document.getElementById(MAIN_ID)?.focus({ preventScroll: true });
  };
  return (
    <a href={`#${MAIN_ID}`} className={s.skipLink} onClick={skip}>
      {t('shell.skip')}
    </a>
  );
}

export interface ShellContext {
  refreshOffers: () => void;
}

export function useShell(): ShellContext | undefined {
  return useOutletContext<ShellContext | undefined>();
}

/**
 * Signed-in M6 shell: unified collapsible left SaaS sidebar (grouped role navigation + user account footer)
 * paired with a clean top utility bar (mobile drawer toggle, global search, quick action CTA, notifications).
 */
export default function AppShell({ role }: { role: Role }) {
  useLocale();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  useRouteFocus();
  const alerts = useShellAlerts(role);
  const drawer = useDrawer();
  const { setDrawerOpen } = drawer;
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedPreference);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  // Close mobile drawer & notification popover whenever route changes
  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
    setAccountOpen(false);
  }, [location.pathname, location.search, setDrawerOpen]);

  if (!user) return null;

  const onLogout = () => {
    setDrawerOpen(false);
    navigate(paths.login, { replace: true });
    logout();
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsedPreference(next);
      return next;
    });
  };

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (role === 'seeker') {
      // Explore searches every open job; AI Matches holds only the recommended ones
      navigate(q ? `${paths.jobs}?q=${encodeURIComponent(q)}` : paths.jobs);
    } else {
      navigate(q ? `${paths.company.candidatesList}?q=${encodeURIComponent(q)}` : paths.company.candidatesList);
    }
  };

  const here = `${location.pathname}${location.search}`;
  const withdrawn = role === 'seeker' && aiConsentWithdrawn(user);
  const headerMeta = headerMetaFor(role, location.pathname);

  return (
    <AppMotionProvider>
      <div className={s.shell} data-theme="app" data-role={role} data-collapsed={collapsed ? 'true' : 'false'}>
        <SkipLink />

        {drawer.drawerOpen && <div className={s.drawerBackdrop} onClick={() => setDrawerOpen(false)} aria-hidden="true" />}

        <Sidebar
          role={role}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          drawer={drawer}
          pendingOffers={alerts.pendingOffers}
        />

        <div className={s.contentCol}>
          <header className={s.topBar} aria-label={t('m6.sidebar.utilityAria')}>
            <div className={s.topLeft}>
              <button
                ref={drawer.mobileMenuBtnRef}
                type="button"
                className={s.mobileMenuBtn}
                onClick={() => drawer.setDrawerOpen(true)}
                aria-label={t('m6.sidebar.openMenu')}
                aria-controls="app-sidebar"
                aria-expanded={drawer.drawerOpen}
              >
                <ListIcon width={18} height={18} />
              </button>

              <Link to={homeFor(role)} className={s.topBrandMark} aria-label={t('shell.home')}>
                <BrandLogo variant="brandmark" height={20} decorative />
              </Link>

              {headerMeta.title && (
                <div className={s.topTitleCol}>
                  <h1 className={s.topTitle}>{headerMeta.title}</h1>
                </div>
              )}
            </div>

            <div className={s.topRight}>
              <form className={s.searchForm} onSubmit={onSearch} role="search">
                <span className={s.searchIcon}>
                  <SearchIcon width={16} height={16} />
                </span>
                <input
                  type="search"
                  className={s.searchInput}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(role === 'seeker' ? 'm6.shell.searchSeeker' : 'm6.shell.searchCompany')}
                  aria-label={t(role === 'seeker' ? 'm6.shell.searchSeeker' : 'm6.shell.searchCompany')}
                />
              </form>

              <LanguageSwitcher
                onBeforeOpen={() => {
                  setNotifOpen(false);
                  setAccountOpen(false);
                }}
              />

              <NotificationsMenu
                role={role}
                notifOpen={notifOpen}
                onToggle={() => (setAccountOpen(false), setNotifOpen((v) => !v))}
                onClose={() => setNotifOpen(false)}
                alerts={alerts}
              />

              <AccountMenu
                user={user}
                accountOpen={accountOpen}
                onToggle={() => (setNotifOpen(false), setAccountOpen((v) => !v))}
                onClose={() => setAccountOpen(false)}
                onLogout={onLogout}
              />
            </div>
          </header>

          <main id={MAIN_ID} tabIndex={-1} className={s.main}>
            {withdrawn && location.pathname !== paths.consent && (
              <p className={s.banner} role="status">
                <span>{t('shell.withdrawn')}</span>
                <Link to={consentPath(here)}>{t('shell.withdrawnAction')}</Link>
              </p>
            )}
            <div className={s.stage}>
              <div key={location.pathname} className={s.page}>
                <Outlet context={{ refreshOffers: alerts.refreshOffers } satisfies ShellContext} />
              </div>
            </div>
          </main>
        </div>
      </div>
    </AppMotionProvider>
  );
}

/** Guest shell: matching light M6 top bar with public browse and auth actions. */
export function GuestShell() {
  useLocale();
  const location = useLocation();
  const next = encodeURIComponent(`${location.pathname}${location.search}`);
  useRouteFocus();
  return (
    <AppMotionProvider>
      <div className={s.guestShell} data-theme="app">
        <SkipLink />
        <header className={s.guestHeader}>
          <Link to={paths.home} className={s.brandWide} aria-label={t('shell.home')}>
            <BrandLogo variant="full" height={24} decorative />
          </Link>
          <div className={s.guestEnd}>
            <LanguageSwitcher />
            {location.pathname === paths.jobs ? (
              <Link to={paths.home} className={`${s.quietLink} ${s.quietLinkWide}`}>
                {t('shell.homeLink')}
              </Link>
            ) : (
              <Link to={paths.jobs} className={`${s.quietLink} ${s.quietLinkWide}`}>
                {t('page.public.jobList.title')}
              </Link>
            )}
            <Link to={`${paths.login}?next=${next}`} className={s.quietLink}>
              {t('shell.login')}
            </Link>
            <Link to={paths.register} className={s.emeraldBtn}>
              {t('shell.register')}
            </Link>
          </div>
        </header>
        <main id={MAIN_ID} tabIndex={-1} className={s.guestMain}>
          <div className={s.stage}>
            <div key={location.pathname} className={s.page}>
              <Outlet />
            </div>
          </div>
        </main>
      </div>
    </AppMotionProvider>
  );
}
