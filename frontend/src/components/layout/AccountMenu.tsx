import { useRef } from 'react';
import { initialsOf } from '@/components/common/DesignBlocks';
import { LogOutIcon } from '@/components/common/icons';
import { t } from '@/i18n';
import type { UserOut } from '@/types/auth';
import s from './AppShell.module.css';
import { useDismiss } from './useDismiss';

/** The avatar button and its menu: name, email and Log out. */
export function AccountMenu({
  user,
  accountOpen,
  onToggle,
  onClose,
  onLogout,
}: {
  user: UserOut;
  accountOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onLogout: () => void;
}) {
  const accountRef = useRef<HTMLDivElement>(null);
  useDismiss(accountOpen, accountRef, onClose);

  return (
    <div ref={accountRef} className={s.notifWrap}>
      <button
        type="button"
        className={user.avatar_data_url ? `${s.avatarBtn} ${s.avatarPhoto}` : s.avatarBtn}
        aria-label={user.display_name}
        title={user.display_name}
        aria-expanded={accountOpen}
        aria-haspopup="menu"
        onClick={onToggle}
      >
        {user.avatar_data_url ? (
          <img src={user.avatar_data_url} alt="" width={38} height={38} className={s.avatarImg} />
        ) : (
          initialsOf(user.display_name)
        )}
      </button>

      {accountOpen && (
        <div className={s.accountPopover} role="menu" aria-label={user.display_name}>
          <div className={s.accountInfo}>
            <span className={s.userName}>{user.display_name}</span>
            <span className={s.userEmail}>{user.email}</span>
          </div>
          <button type="button" role="menuitem" className={s.accountItem} onClick={onLogout}>
            <LogOutIcon width={16} height={16} />
            {t('shell.logout')}
          </button>
        </div>
      )}
    </div>
  );
}
