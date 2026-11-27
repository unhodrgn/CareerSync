import { useCallback, useEffect, useState, type ComponentType, type FormEvent, type MouseEvent, type SVGProps } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { api } from '@/api/client';
import { aiConsentWithdrawn, consentPath, homeFor, useAuth } from '@/auth/AuthContext';
import { initialsOf } from '@/components/common/DesignBlocks';
import {
  BellIcon,
  BookmarkIcon,
  BriefcaseIcon,
  ClockIcon,
  DocumentIcon,
  HelpCircleIcon,
  InboxIcon,
  LogoMark,
  LogOutIcon,
  SearchIcon,
  SendIcon,
  SettingsIcon,
  SlidersIcon,
  UploadIcon,
  VideoIcon,
} from '@/components/common/icons';
import { t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import type { Role } from '@/types/common';
import s from './AppShell.module.css';
import { useRouteFocus } from './useRouteFocus';

const MAIN_ID = 'main-content';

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

interface TopNavItem {
  to: string;
  label: MessageKey;
  end?: boolean;
  match?: (pathname: string) => boolean;
}

interface RailAction {
  to: string;
  label: MessageKey;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  badge?: 'offers';
  match?: (pathname: string, search: string) => boolean;
}

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

const TOP_NAV: Record<Role, TopNavItem[]> = {
  seeker: [
    { to: paths.seeker.recommended, label: 'm6.nav.dashboard', end: true },
    {
      to: paths.seeker.jobs,
      label: 'm6.nav.aiJobs',
      match: (p) => under(p, paths.seeker.jobs) || under(p, '/jobs') || under(p, '/companies'),
    },
    { to: paths.seeker.interviews, label: 'm6.nav.aiInterviews', match: (p) => under(p, paths.seeker.interviews) },
    {
      to: paths.seeker.applications,
      label: 'm6.nav.applications',
      match: (p) => under(p, paths.seeker.applications) || under(p, paths.seeker.offers),
    },
    { to: paths.seeker.cv, label: 'm6.nav.aiCvAnalysis', match: (p) => under(p, paths.seeker.cv) },
  ],
  company: [
    {
      to: paths.company.jobs,
      label: 'm6.nav.dashboard',
      end: true,
      match: (p) => p === paths.company.jobs || p === paths.company.jobNew,
    },
    {
      to: paths.company.candidates,
      label: 'm6.nav.aiCandidates',
      match: (p) => under(p, paths.company.candidates) || under(p, paths.company.offers) || p.endsWith('/talent'),
    },
    { to: paths.company.interviews, label: 'm6.nav.aiInterviews', match: (p) => under(p, paths.company.interviews) },
    {
      to: paths.company.candidatesList,
      label: 'm6.nav.candidates',
      match: (p) => under(p, paths.company.candidatesList) || p.includes('/applicants'),
    },
    {
      to: paths.company.criteria,
      label: 'm6.nav.criteria',
      match: (p) => under(p, paths.company.criteria) || (p.startsWith('/company/jobs/') && p.endsWith('/edit')),
    },
  ],
};

const RAIL_ACTIONS: Record<Role, RailAction[]> = {
  seeker: [
    {
      to: `${paths.seeker.jobs}?tab=saved`,
      label: 'm6.nav.saved',
      icon: BookmarkIcon,
      match: (p, q) => p === paths.seeker.jobs && q.includes('tab=saved'),
    },
    {
      to: paths.seeker.cv,
      label: 'm6.nav.aiCvAnalysis',
      icon: UploadIcon,
      match: (p) => under(p, paths.seeker.cv),
    },
    {
      to: paths.seeker.offers,
      label: 'm6.nav.offers',
      icon: InboxIcon,
      badge: 'offers',
      match: (p) => under(p, paths.seeker.offers),
    },
    {
      to: `${paths.seeker.interviews}?tab=history`,
      label: 'm6.nav.aiInterviews',
      icon: ClockIcon,
      match: (p) => under(p, paths.seeker.interviews),
    },
    {
      to: paths.seeker.settings,
      label: 'm6.nav.settings',
      icon: SettingsIcon,
      match: (p) => under(p, paths.seeker.settings) || under(p, paths.seeker.account) || under(p, paths.seeker.preferences),
    },
  ],
  company: [
    {
      to: paths.company.offers,
      label: 'm6.nav.sentOffers',
      icon: SendIcon,
      match: (p) => under(p, paths.company.offers),
    },
    {
      to: paths.company.jobs,
      label: 'm6.nav.dashboard',
      icon: BriefcaseIcon,
      match: (p) => p === paths.company.jobs,
    },
    {
      to: paths.company.interviews,
      label: 'm6.nav.aiInterviews',
      icon: VideoIcon,
      match: (p) => under(p, paths.company.interviews),
    },
    {
      to: paths.company.criteria,
      label: 'm6.nav.criteria',
      icon: SlidersIcon,
      match: (p) => under(p, paths.company.criteria),
    },
    {
      to: paths.company.profile,
      label: 'm6.nav.settings',
      icon: SettingsIcon,
      match: (p) => under(p, paths.company.profile),
    },
  ],
};

export interface ShellContext {
  refreshOffers: () => void;
}

export function useShell(): ShellContext | undefined {
  return useOutletContext<ShellContext | undefined>();
}

const releasePointerFocus = (e: MouseEvent<HTMLElement>) => {
  if (e.detail > 0) e.currentTarget.blur();
};

/**
 * Signed-in M6 shell: sticky top bar (Logo + 5 pill tabs + global search + notifications + initials avatar)
 * and floating circular quick-action rail at the bottom left.
 */
export default function AppShell({ role }: { role: Role }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingOffers, setPendingOffers] = useState(0);
  const [offersRound, setOffersRound] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const refreshOffers = useCallback(() => setOffersRound((n) => n + 1), []);
  useRouteFocus();

  useEffect(() => {
    if (role !== 'seeker') return;
    let current = true;
    api.myOffers().then(
      (offers) => current && setPendingOffers(offers.filter((o) => o.status === 'pending').length),
      () => current && setPendingOffers(0),
    );
    return () => {
      current = false;
    };
  }, [role, offersRound]);

  if (!user) return null;

  const onLogout = () => {
    navigate(paths.login, { replace: true });
    logout();
  };

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (role === 'seeker') {
      navigate(q ? `${paths.seeker.jobs}?q=${encodeURIComponent(q)}` : paths.seeker.jobs);
    } else {
      navigate(q ? `${paths.company.candidates}?q=${encodeURIComponent(q)}` : paths.company.candidates);
    }
  };

  const here = `${location.pathname}${location.search}`;
  const withdrawn = role === 'seeker' && aiConsentWithdrawn(user);
  const navItems = TOP_NAV[role];
  const railItems = RAIL_ACTIONS[role];
  const settingsPath = role === 'seeker' ? paths.seeker.settings : paths.company.profile;
  const bellPath = role === 'seeker' ? paths.seeker.offers : paths.company.offers;

  return (
    <div className={s.shell} data-theme="app" data-role={role}>
      <SkipLink />
      <header className={s.topBar}>
        <div className={s.topLeft}>
          <Link to={homeFor(role)} className={s.brand} aria-label={t('shell.home')}>
            <LogoMark width={38} height={38} />
          </Link>
          <nav className={s.topNav} aria-label={t('shell.nav')}>
            {navItems.map((item) => {
              const active = item.match ? item.match(location.pathname) : undefined;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={s.navPill}
                  data-active={active ? 'true' : undefined}
                  onClick={releasePointerFocus}
                >
                  {t(item.label)}
                </NavLink>
              );
            })}
          </nav>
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

          <Link to={bellPath} className={s.iconCircleBtn} aria-label={t('m6.shell.notifications')}>
            <BellIcon width={18} height={18} />
            {pendingOffers > 0 && <span className={s.bellDot} aria-hidden="true" />}
          </Link>

          <Link to={settingsPath} className={s.avatarBtn} aria-label={user.display_name} title={user.display_name}>
            {initialsOf(user.display_name)}
          </Link>
        </div>
      </header>

      <div className={s.workspace}>
        <aside className={s.floatingRail} aria-label={t('shell.nav')}>
          {railItems.map((item) => {
            const Icon = item.icon;
            const active = item.match?.(location.pathname, location.search);
            const count = item.badge === 'offers' ? pendingOffers : 0;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={s.railCircle}
                data-active={active ? 'true' : undefined}
                aria-label={t(item.label)}
                title={t(item.label)}
                onClick={releasePointerFocus}
              >
                <Icon width={18} height={18} />
                {count > 0 && (
                  <span className={s.railBadge} aria-hidden="true">
                    {count}
                  </span>
                )}
              </Link>
            );
          })}
          <Link
            to={paths.jobs}
            className={s.railCircle}
            aria-label={t('nav.seeker.jobs')}
            title={t('nav.seeker.jobs')}
            onClick={releasePointerFocus}
          >
            <DocumentIcon width={18} height={18} />
          </Link>
          <Link
            to={paths.home}
            className={s.railCircle}
            aria-label={t('landing.business')}
            title="CareerSync overview"
            onClick={releasePointerFocus}
          >
            <HelpCircleIcon width={18} height={18} />
          </Link>
          <button
            type="button"
            className={s.railCircle}
            onClick={onLogout}
            aria-label={t('shell.logout')}
            title={t('shell.logout')}
          >
            <LogOutIcon width={18} height={18} />
          </button>
        </aside>

        <main id={MAIN_ID} tabIndex={-1} className={s.main}>
          {withdrawn && location.pathname !== paths.consent && (
            <p className={s.banner} role="status">
              <span>{t('shell.withdrawn')}</span>
              <Link to={consentPath(here)}>{t('shell.withdrawnAction')}</Link>
            </p>
          )}
          <div className={s.stage}>
            <div key={location.pathname} className={s.page}>
              <Outlet context={{ refreshOffers } satisfies ShellContext} />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

/** Guest shell: matching light M6 top bar with public browse and auth actions. */
export function GuestShell() {
  const location = useLocation();
  const next = encodeURIComponent(`${location.pathname}${location.search}`);
  useRouteFocus();
  return (
    <div className={s.guestShell} data-theme="app">
      <SkipLink />
      <header className={s.guestHeader}>
        <Link to={paths.home} className={s.brandWide} aria-label={t('shell.home')}>
          <LogoMark width={36} height={36} />
          <span className={s.brandName}>{t('app.name')}</span>
        </Link>
        <div className={s.guestEnd}>
          <Link to={paths.jobs} className={s.quietLink}>
            {t('page.public.jobList.title')}
          </Link>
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
  );
}
