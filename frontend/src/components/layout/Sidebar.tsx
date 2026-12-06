import { type MouseEvent } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { homeFor } from '@/auth/AuthContext';
import { SlidingPill } from '@/components/common/appMotion';
import BrandLogo from '@/components/common/BrandLogo';
import { ChevronLeftIcon, ChevronRightIcon, SettingsIcon, XIcon } from '@/components/common/icons';
import { t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import type { Role } from '@/types/common';
import s from './AppShell.module.css';
import { SIDEBAR_GROUPS, under } from './shellNav';
import type { useDrawer } from './useDrawer';

const releasePointerFocus = (e: MouseEvent<HTMLElement>) => {
  if (e.detail > 0) e.currentTarget.blur();
};

/** The left sidebar: brand, collapse toggle, the role's grouped navigation and Settings; a drawer on small screens. */
export function Sidebar({
  role,
  collapsed,
  onToggleCollapsed,
  drawer,
  pendingOffers,
}: {
  role: Role;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  drawer: ReturnType<typeof useDrawer>;
  pendingOffers: number;
}) {
  const location = useLocation();
  const { drawerOpen, setDrawerOpen, sidebarRef, drawerCloseRef } = drawer;
  const groups = SIDEBAR_GROUPS[role];
  const settingsPath = role === 'seeker' ? paths.seeker.settings : paths.company.profile;
  const settingsLabelKey: MessageKey = 'm6.nav.settings';
  const SettingsItemIcon = SettingsIcon;
  const settingsActive =
    role === 'seeker'
      ? under(location.pathname, paths.seeker.settings) ||
        under(location.pathname, paths.seeker.account) ||
        under(location.pathname, paths.seeker.preferences)
      : under(location.pathname, paths.company.profile);
  const roleLabel = role === 'seeker' ? t('m6.sidebar.roleSeeker') : t('m6.sidebar.roleCompany');

  return (
    <aside id="app-sidebar" ref={sidebarRef} className={s.sidebar} data-open={drawerOpen ? 'true' : 'false'}>
      <div className={s.sidebarHead}>
        <Link to={homeFor(role)} className={s.sidebarBrand} aria-label={t('shell.home')} onClick={() => setDrawerOpen(false)}>
          <BrandLogo variant="brandmark" height={22} decorative />
          <span className={s.brandTextCol}>
            <BrandLogo variant="wordmark" height={20} decorative />
            <span className={s.roleTag}>{roleLabel}</span>
          </span>
        </Link>

        <button
          type="button"
          className={s.collapseBtn}
          onClick={onToggleCollapsed}
          aria-label={collapsed ? t('m6.sidebar.expand') : t('m6.sidebar.collapse')}
          aria-expanded={!collapsed}
          title={collapsed ? t('m6.sidebar.expand') : t('m6.sidebar.collapse')}
        >
          {collapsed ? <ChevronRightIcon width={16} height={16} /> : <ChevronLeftIcon width={16} height={16} />}
        </button>

        <button
          ref={drawerCloseRef}
          type="button"
          className={s.drawerCloseBtn}
          onClick={() => setDrawerOpen(false)}
          aria-label={t('m6.sidebar.closeMenu')}
        >
          <XIcon width={18} height={18} />
        </button>
      </div>

      <nav className={s.sidebarNav} aria-label={t('shell.nav')}>
        {groups.map((group) => (
          <div key={group.id} className={s.navGroup}>
            {group.label && <div className={s.groupLabel}>{t(group.label)}</div>}
            <div className={s.groupList}>
              {group.items.map((item) => {
                const Icon = item.icon;
                const customActive = item.match?.(location.pathname, location.search);
                const count = item.badge === 'offers' ? pendingOffers : 0;
                const labelText = t(item.label);
                const iconClass = item.accent === 'ai' ? `${s.navItemIcon} ${s.navItemIconAi}` : s.navItemIcon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => {
                      const active = item.match ? Boolean(customActive) : isActive;
                      return active ? s.navItemActive : s.navItem;
                    }}
                    data-active={item.match ? (customActive ? 'true' : 'false') : undefined}
                    data-tooltip={labelText}
                    title={collapsed ? labelText : undefined}
                    onClick={(e) => {
                      releasePointerFocus(e);
                      setDrawerOpen(false);
                    }}
                  >
                    {({ isActive }) => {
                      const active = item.match ? Boolean(customActive) : isActive;
                      return (
                        <>
                          {active && <SlidingPill layoutId="app-sidebar-active-pill" className={s.navActiveBg} />}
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
          {settingsActive && <SlidingPill layoutId="app-sidebar-active-pill" className={s.navActiveBg} />}
          <SettingsItemIcon width={18} height={18} className={s.navItemIcon} />
          <span className={s.navItemLabel}>{t(settingsLabelKey)}</span>
        </Link>
      </div>
    </aside>
  );
}
