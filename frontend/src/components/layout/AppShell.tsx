import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type MouseEvent,
  type SVGProps,
} from "react";
import {
  generatePath,
  Link,
  matchPath,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
} from "react-router";
import { api } from "@/api/client";
import {
  aiConsentWithdrawn,
  consentPath,
  homeFor,
  useAuth,
} from "@/auth/AuthContext";
import { AppMotionProvider, SlidingPill } from "@/components/common/appMotion";
import BrandLogo from "@/components/common/BrandLogo";
import { initialsOf } from "@/components/common/DesignBlocks";
import { formatDate } from "@/components/common/format";
import LanguageSwitcher from "@/components/common/LanguageSwitcher";
import {
  BellIcon,
  BriefcaseIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  DocumentIcon,
  GridIcon,
  InboxIcon,
  ListIcon,
  LogOutIcon,
  SearchIcon,
  SettingsIcon,
  SlidersIcon,
  SparkleIcon,
  UsersIcon,
  VideoIcon,
  XIcon,
} from "@/components/common/icons";
import { t, useLocale, type MessageKey } from "@/i18n";
import { paths } from "@/routes/paths";
import type { Role } from "@/types/common";
import type { RecentApplicationSummary } from "@/types/company";
import type { SeekerOffer } from "@/types/talent";
import s from "./AppShell.module.css";
import { useRouteFocus } from "./useRouteFocus";

const MAIN_ID = "main-content";
const SIDEBAR_STORAGE_KEY = "careersync.sidebar.collapsed";

function headerMetaFor(
  role: Role,
  pathname: string,
): { title: string } {
  // Public browsing pages share the shell; name the page itself instead of the dashboard fallback
  if (pathname === paths.jobs) return { title: t("m6.sidebar.browseJobs") };
  if (under(pathname, "/jobs"))
    return { title: t("page.public.jobDetail.title") };
  if (under(pathname, "/companies"))
    return { title: t("page.public.companyPublic.title") };
  if (role === "company") {
    if (pathname === paths.company.jobs) {
      return { title: "" };
    }
    if (
      under(pathname, paths.company.candidatesList) ||
      pathname.includes("/applicants")
    ) {
      if (pathname.includes("/compare")) {
        return { title: t("compare.title") };
      }
      return { title: t("m6.nav.candidates") };
    }
    if (
      under(pathname, paths.company.candidates) ||
      under(pathname, paths.company.offers) ||
      pathname.endsWith("/talent")
    ) {
      return { title: t("m6.nav.talentPool") };
    }
    if (under(pathname, paths.company.interviews)) {
      return { title: t("m6.nav.aiInterviews") };
    }
    if (under(pathname, paths.company.criteria)) {
      return { title: t("m6.nav.criteriaJobs") };
    }
    if (pathname === paths.company.jobNew) {
      return { title: t("editor.newTitle") };
    }
    if (pathname.startsWith("/company/jobs/") && pathname.endsWith("/edit")) {
      return { title: t("jobTabs.edit") };
    }
    if (under(pathname, paths.company.profile)) {
      return { title: t("m6.nav.settings") };
    }
    return { title: t("m6.nav.dashboard") };
  }

  if (pathname === paths.seeker.recommended) {
    return { title: "" };
  }
  if (matchPath(paths.seeker.jobPrep, pathname)) {
    return { title: t("page.seeker.jobPrep.title") };
  }
  if (under(pathname, paths.seeker.jobs)) {
    return { title: t("m6.nav.aiJobs") };
  }
  if (under(pathname, paths.seeker.cv)) {
    return { title: t("m6.nav.aiCvAnalysis") };
  }
  if (under(pathname, paths.seeker.applications)) {
    return { title: t("m6.nav.applications") };
  }
  if (under(pathname, paths.seeker.offers)) {
    return { title: t("m6.nav.offers") };
  }
  if (under(pathname, paths.seeker.interviews)) {
    return { title: t("m6.nav.aiInterviews") };
  }
  if (
    under(pathname, paths.seeker.settings) ||
    under(pathname, paths.seeker.account) ||
    under(pathname, paths.seeker.preferences)
  ) {
    return { title: t("m6.nav.settings") };
  }
  return { title: t("m6.nav.dashboard") };
}

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsedPreference(collapsed: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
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
      {t("shell.skip")}
    </a>
  );
}

interface SidebarItem {
  to: string;
  label: MessageKey;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  end?: boolean;
  badge?: "offers";
  accent?: "ai";
  match?: (pathname: string, search: string) => boolean;
}

interface SidebarGroup {
  id: string;
  label?: MessageKey;
  items: SidebarItem[];
}

const under = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

const SIDEBAR_GROUPS: Record<Role, SidebarGroup[]> = {
  seeker: [
    {
      id: "overview",
      items: [
        {
          to: paths.seeker.recommended,
          label: "m6.nav.dashboard",
          icon: GridIcon,
          end: true,
        },
      ],
    },
    {
      id: "jobs",
      label: "m6.sidebar.groupJobs",
      items: [
        {
          to: paths.seeker.jobs,
          label: "m6.nav.aiJobs",
          icon: SparkleIcon,
          accent: "ai",
          match: (p) => p === paths.seeker.jobs || Boolean(matchPath(paths.seeker.jobPrep, p)),
        },
        {
          to: paths.jobs,
          label: "m6.sidebar.browseJobs",
          icon: BriefcaseIcon,
          match: (p) => under(p, "/jobs") || under(p, "/companies"),
        },
        {
          to: paths.seeker.applications,
          label: "m6.nav.applications",
          icon: ClipboardCheckIcon,
          match: (p) => under(p, paths.seeker.applications),
        },
        {
          to: paths.seeker.offers,
          label: "m6.nav.offers",
          icon: InboxIcon,
          badge: "offers",
          match: (p) => under(p, paths.seeker.offers),
        },
      ],
    },
    {
      id: "ai",
      label: "m6.sidebar.groupAiPrep",
      items: [
        {
          to: paths.seeker.cv,
          label: "m6.nav.aiCvAnalysis",
          icon: DocumentIcon,
          match: (p) => under(p, paths.seeker.cv),
        },
        {
          to: paths.seeker.interviews,
          label: "m6.nav.aiInterviews",
          icon: VideoIcon,
          match: (p) => under(p, paths.seeker.interviews),
        },
      ],
    },
  ],
  company: [
    {
      id: "overview",
      items: [
        {
          to: paths.company.jobs,
          label: "m6.nav.dashboard",
          icon: GridIcon,
          match: (p) => p === paths.company.jobs,
        },
      ],
    },
    {
      id: "hiring",
      label: "m6.sidebar.groupHiring",
      items: [
        {
          to: paths.company.candidatesList,
          label: "m6.nav.candidates",
          icon: UsersIcon,
          match: (p) =>
            under(p, paths.company.candidatesList) || p.includes("/applicants"),
        },
        {
          to: paths.company.candidates,
          label: "m6.nav.talentPool",
          icon: SparkleIcon,
          accent: "ai",
          match: (p) =>
            under(p, paths.company.candidates) ||
            under(p, paths.company.offers) ||
            p.endsWith("/talent"),
        },
        {
          to: paths.company.interviews,
          label: "m6.nav.aiInterviews",
          icon: VideoIcon,
          match: (p) => under(p, paths.company.interviews),
        },
        {
          to: paths.company.criteria,
          label: "m6.nav.criteriaJobs",
          icon: SlidersIcon,
          match: (p) =>
            under(p, paths.company.criteria) ||
            (p.startsWith("/company/jobs/") && p.endsWith("/edit")) ||
            p === paths.company.jobNew,
        },
      ],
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
 * Signed-in M6 shell: unified collapsible left SaaS sidebar (grouped role navigation + user account footer)
 * paired with a clean top utility bar (mobile drawer toggle, global search, quick action CTA, notifications).
 */
export default function AppShell({ role }: { role: Role }) {
  useLocale();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingOffers, setPendingOffers] = useState(0);
  const [pendingOfferItems, setPendingOfferItems] = useState<SeekerOffer[]>([]);
  const [companyAlerts, setCompanyAlerts] = useState(0);
  const [recentApps, setRecentApps] = useState<RecentApplicationSummary[]>([]);
  const [offersRound, setOffersRound] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedPreference);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const wasDrawerOpen = useRef(false);

  const refreshOffers = useCallback(() => setOffersRound((n) => n + 1), []);
  useRouteFocus();

  useEffect(() => {
    let current = true;
    if (role === "seeker") {
      api.myOffers().then(
        (offers) => {
          if (!current) return;
          const pending = offers.filter((o) => o.status === "pending");
          setPendingOffers(pending.length);
          setPendingOfferItems(pending.slice(0, 6));
        },
        () => {
          if (!current) return;
          setPendingOffers(0);
          setPendingOfferItems([]);
        },
      );
    } else {
      api.myCompanyOverview().then(
        (ov) => {
          if (!current) return;
          setCompanyAlerts(ov.stage_counts.submitted);
          setRecentApps(ov.recent_applications);
        },
        () => {
          if (!current) return;
          setCompanyAlerts(0);
          setRecentApps([]);
        },
      );
    }
    return () => {
      current = false;
    };
  }, [role, offersRound]);

  // Close mobile drawer & notification popover whenever route changes
  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
    setAccountOpen(false);
  }, [location.pathname, location.search]);

  // Close account menu on outside click or Escape
  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e: globalThis.MouseEvent) => {
      if (
        accountRef.current &&
        !accountRef.current.contains(e.target as Node)
      ) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setAccountOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);

  // Close notification popover on outside click or Escape
  useEffect(() => {
    if (!notifOpen) return;
    const onPointerDown = (e: globalThis.MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setNotifOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [notifOpen]);

  // Focus management + focus trap for mobile navigation drawer
  useEffect(() => {
    if (drawerOpen) {
      wasDrawerOpen.current = true;
      drawerCloseRef.current?.focus();
    } else if (wasDrawerOpen.current) {
      wasDrawerOpen.current = false;
      mobileMenuBtnRef.current?.focus();
    }
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      if (e.key !== "Tab" || !sidebarRef.current) return;
      const focusables = Array.from(
        sidebarRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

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
    if (role === "seeker") {
      navigate(
        q
          ? `${paths.seeker.jobs}?q=${encodeURIComponent(q)}`
          : paths.seeker.jobs,
      );
    } else {
      navigate(
        q
          ? `${paths.company.candidatesList}?q=${encodeURIComponent(q)}`
          : paths.company.candidatesList,
      );
    }
  };

  const here = `${location.pathname}${location.search}`;
  const withdrawn = role === "seeker" && aiConsentWithdrawn(user);
  const groups = SIDEBAR_GROUPS[role];
  const settingsPath =
    role === "seeker" ? paths.seeker.settings : paths.company.profile;
  const settingsLabelKey: MessageKey = "m6.nav.settings";
  const SettingsItemIcon = SettingsIcon;
  const settingsActive =
    role === "seeker"
      ? under(location.pathname, paths.seeker.settings) ||
        under(location.pathname, paths.seeker.account) ||
        under(location.pathname, paths.seeker.preferences)
      : under(location.pathname, paths.company.profile);

  const bellPath =
    role === "seeker" ? paths.seeker.offers : paths.company.candidatesList;
  const bellCount = role === "seeker" ? pendingOffers : companyAlerts;
  const bellLabel =
    bellCount > 0
      ? t(
          role === "seeker"
            ? "m6.shell.seekerNotifAria"
            : "m6.shell.companyNotifAria",
          { n: bellCount },
        )
      : t("m6.shell.notifications");
  const headerMeta = headerMetaFor(role, location.pathname);
  const roleLabel =
    role === "seeker"
      ? t("m6.sidebar.roleSeeker")
      : t("m6.sidebar.roleCompany");

  return (
    <AppMotionProvider>
      <div
        className={s.shell}
        data-theme="app"
        data-role={role}
        data-collapsed={collapsed ? "true" : "false"}
      >
      <SkipLink />

      {drawerOpen && (
        <div
          className={s.drawerBackdrop}
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        ref={sidebarRef}
        className={s.sidebar}
        data-open={drawerOpen ? "true" : "false"}
      >
        <div className={s.sidebarHead}>
          <Link
            to={homeFor(role)}
            className={s.sidebarBrand}
            aria-label={t("shell.home")}
            onClick={() => setDrawerOpen(false)}
          >
            <BrandLogo variant="brandmark" height={22} decorative />
            <span className={s.brandTextCol}>
              <BrandLogo variant="wordmark" height={20} decorative />
              <span className={s.roleTag}>{roleLabel}</span>
            </span>
          </Link>

          <button
            type="button"
            className={s.collapseBtn}
            onClick={toggleCollapsed}
            aria-label={
              collapsed ? t("m6.sidebar.expand") : t("m6.sidebar.collapse")
            }
            aria-expanded={!collapsed}
            title={
              collapsed ? t("m6.sidebar.expand") : t("m6.sidebar.collapse")
            }
          >
            {collapsed ? (
              <ChevronRightIcon width={16} height={16} />
            ) : (
              <ChevronLeftIcon width={16} height={16} />
            )}
          </button>

          <button
            ref={drawerCloseRef}
            type="button"
            className={s.drawerCloseBtn}
            onClick={() => setDrawerOpen(false)}
            aria-label={t("m6.sidebar.closeMenu")}
          >
            <XIcon width={18} height={18} />
          </button>
        </div>

        <nav className={s.sidebarNav} aria-label={t("shell.nav")}>
          {groups.map((group) => (
            <div key={group.id} className={s.navGroup}>
              {group.label && (
                <div className={s.groupLabel}>{t(group.label)}</div>
              )}
              <div className={s.groupList}>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const customActive = item.match?.(
                    location.pathname,
                    location.search,
                  );
                  const count = item.badge === "offers" ? pendingOffers : 0;
                  const labelText = t(item.label);
                  const iconClass =
                    item.accent === "ai"
                      ? `${s.navItemIcon} ${s.navItemIconAi}`
                      : s.navItemIcon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) => {
                        const active = item.match
                          ? Boolean(customActive)
                          : isActive;
                        return active ? s.navItemActive : s.navItem;
                      }}
                      data-active={
                        item.match
                          ? customActive
                            ? "true"
                            : "false"
                          : undefined
                      }
                      data-tooltip={labelText}
                      title={collapsed ? labelText : undefined}
                      onClick={(e) => {
                        releasePointerFocus(e);
                        setDrawerOpen(false);
                      }}
                    >
                      {({ isActive }) => {
                        const active = item.match
                          ? Boolean(customActive)
                          : isActive;
                        return (
                          <>
                            {active && (
                              <SlidingPill
                                layoutId="app-sidebar-active-pill"
                                className={s.navActiveBg}
                              />
                            )}
                            <Icon width={18} height={18} className={iconClass} />
                            <span className={s.navItemLabel}>{labelText}</span>
                            {count > 0 && (
                              <span className={s.navBadge} aria-label={`${count}`}>
                                {count}
                              </span>
                            )}
                          </>
                        );
                      }}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={s.sidebarFooter}>
          <Link
            to={settingsPath}
            className={settingsActive ? s.navItemActive : s.navItem}
            data-tooltip={t(settingsLabelKey)}
            title={collapsed ? t(settingsLabelKey) : undefined}
            onClick={(e) => {
              releasePointerFocus(e);
              setDrawerOpen(false);
            }}
          >
            {settingsActive && (
              <SlidingPill
                layoutId="app-sidebar-active-pill"
                className={s.navActiveBg}
              />
            )}
            <SettingsItemIcon
              width={18}
              height={18}
              className={s.navItemIcon}
            />
            <span className={s.navItemLabel}>{t(settingsLabelKey)}</span>
          </Link>
        </div>
      </aside>

      <div className={s.contentCol}>
        <header className={s.topBar} aria-label={t("m6.sidebar.utilityAria")}>
          <div className={s.topLeft}>
            <button
              ref={mobileMenuBtnRef}
              type="button"
              className={s.mobileMenuBtn}
              onClick={() => setDrawerOpen(true)}
              aria-label={t("m6.sidebar.openMenu")}
              aria-controls="app-sidebar"
              aria-expanded={drawerOpen}
            >
              <ListIcon width={18} height={18} />
            </button>

            <Link
              to={homeFor(role)}
              className={s.topBrandMark}
              aria-label={t("shell.home")}
            >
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
                placeholder={t(
                  role === "seeker"
                    ? "m6.shell.searchSeeker"
                    : "m6.shell.searchCompany",
                )}
                aria-label={t(
                  role === "seeker"
                    ? "m6.shell.searchSeeker"
                    : "m6.shell.searchCompany",
                )}
              />
            </form>

            <LanguageSwitcher
              onBeforeOpen={() => {
                setNotifOpen(false);
                setAccountOpen(false);
              }}
            />

            <div ref={notifRef} className={s.notifWrap}>
              <button
                type="button"
                className={s.iconCircleBtn}
                aria-label={bellLabel}
                title={bellLabel}
                aria-expanded={notifOpen}
                aria-haspopup="dialog"
                onClick={() => (setAccountOpen(false), setNotifOpen((v) => !v))}
              >
                <BellIcon width={18} height={18} />
                {bellCount > 0 && (
                  <span className={s.bellDot} aria-hidden="true" />
                )}
              </button>

              {notifOpen && (
                <div
                  className={s.notifPopover}
                  role="dialog"
                  aria-label={t("m6.shell.notifTitle")}
                >
                  <div className={s.notifHead}>
                    <h2 className={s.notifTitle}>{t("m6.shell.notifTitle")}</h2>
                    {bellCount > 0 && (
                      <span className={s.navBadge}>{bellCount}</span>
                    )}
                  </div>

                  {role === "company" ? (
                    <>
                      {companyAlerts > 0 && (
                        <div className={s.notifSummary}>
                          {t("m6.shell.notifCompanySummary", {
                            n: companyAlerts,
                          })}
                        </div>
                      )}
                      {recentApps.length === 0 ? (
                        <div className={s.notifEmpty}>
                          {t("m6.shell.notifEmpty")}
                        </div>
                      ) : (
                        <ul className={s.notifList}>
                          {recentApps.map((item) => (
                            <li key={item.application_id}>
                              <Link
                                to={`${generatePath(paths.company.applicants, { jobId: String(item.job_id) })}?selected=${item.application_id}`}
                                className={s.notifItem}
                                onClick={() => setNotifOpen(false)}
                              >
                                <div className={s.notifItemMeta}>
                                  <div className={s.notifItemTitle}>
                                    {item.name}
                                  </div>
                                  <div className={s.notifItemSub}>
                                    {item.job_title} ·{" "}
                                    {formatDate(item.applied_at)}
                                  </div>
                                </div>
                                {item.fit !== null && (
                                  <span className={s.notifFit}>
                                    {Math.round(item.fit)}
                                    {t("match.points")}
                                  </span>
                                )}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className={s.notifFoot}>
                        <Link
                          to={bellPath}
                          className={s.notifFootLink}
                          onClick={() => setNotifOpen(false)}
                        >
                          {t("m6.shell.notifCompanyAll")} →
                        </Link>
                      </div>
                    </>
                  ) : (
                    <>
                      {pendingOffers > 0 && (
                        <div className={s.notifSummary}>
                          {t("m6.shell.notifSeekerSummary", {
                            n: pendingOffers,
                          })}
                        </div>
                      )}
                      {pendingOfferItems.length === 0 ? (
                        <div className={s.notifEmpty}>
                          {t("m6.shell.notifEmpty")}
                        </div>
                      ) : (
                        <ul className={s.notifList}>
                          {pendingOfferItems.map((offer) => (
                            <li key={offer.offer_id}>
                              <Link
                                to={paths.seeker.offers}
                                className={s.notifItem}
                                onClick={() => setNotifOpen(false)}
                              >
                                <div className={s.notifItemMeta}>
                                  <div className={s.notifItemTitle}>
                                    {t("m6.shell.notifOfferFrom", {
                                      company: offer.company_name,
                                    })}
                                  </div>
                                  <div className={s.notifItemSub}>
                                    {offer.job?.title ?? ""} ·{" "}
                                    {formatDate(offer.created_at)}
                                  </div>
                                </div>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className={s.notifFoot}>
                        <Link
                          to={bellPath}
                          className={s.notifFootLink}
                          onClick={() => setNotifOpen(false)}
                        >
                          {t("m6.shell.notifSeekerAll")} →
                        </Link>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div ref={accountRef} className={s.notifWrap}>
              <button
                type="button"
                className={s.avatarBtn}
                aria-label={user.display_name}
                title={user.display_name}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => (setNotifOpen(false), setAccountOpen((v) => !v))}
                style={user.avatar_data_url ? { padding: 0, overflow: "hidden" } : undefined}
              >
                {user.avatar_data_url ? (
                  <img
                    src={user.avatar_data_url}
                    alt=""
                    style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                  />
                ) : (
                  initialsOf(user.display_name)
                )}
              </button>

              {accountOpen && (
                <div
                  className={s.accountPopover}
                  role="menu"
                  aria-label={user.display_name}
                >
                  <div className={s.accountInfo}>
                    <span className={s.userName}>{user.display_name}</span>
                    <span className={s.userEmail}>{user.email}</span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className={s.accountItem}
                    onClick={onLogout}
                  >
                    <LogOutIcon width={16} height={16} />
                    {t("shell.logout")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id={MAIN_ID} tabIndex={-1} className={s.main}>
          {withdrawn && location.pathname !== paths.consent && (
            <p className={s.banner} role="status">
              <span>{t("shell.withdrawn")}</span>
              <Link to={consentPath(here)}>{t("shell.withdrawnAction")}</Link>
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
          <Link
            to={paths.home}
            className={s.brandWide}
            aria-label={t("shell.home")}
          >
            <BrandLogo variant="full" height={24} decorative />
          </Link>
          <div className={s.guestEnd}>
            <LanguageSwitcher />
            {location.pathname === paths.jobs ? (
              <Link to={paths.home} className={s.quietLink}>
                {t("shell.homeLink")}
              </Link>
            ) : (
              <Link to={paths.jobs} className={s.quietLink}>
                {t("page.public.jobList.title")}
              </Link>
            )}
            <Link to={`${paths.login}?next=${next}`} className={s.quietLink}>
              {t("shell.login")}
            </Link>
            <Link to={paths.register} className={s.emeraldBtn}>
              {t("shell.register")}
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
