import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { aiConsentWithdrawn, useAuth } from '@/auth/AuthContext';
import { InitialsAvatar, StatusPill } from '@/components/common/DesignBlocks';
import { formatDate } from '@/components/common/format';
import { CheckIcon, PencilIcon, ShieldLockIcon, TrashIcon, UploadIcon } from '@/components/common/icons';
import { InlineError } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/** Center-crops and resizes an uploaded image file to a crisp 256×256 WebP/JPEG data URL. */
function resizeAvatarToDataUrl(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas unavailable'));
          return;
        }
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = Math.floor((img.naturalWidth - side) / 2);
        const sy = Math.floor((img.naturalHeight - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        URL.revokeObjectURL(objectUrl);
        const webp = canvas.toDataURL('image/webp', 0.86);
        resolve(webp.startsWith('data:image/webp;base64,') ? webp : canvas.toDataURL('image/jpeg', 0.88));
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image'));
    };
    img.src = objectUrl;
  });
}

/** Shared Account & Security cards (avatar upload/remove, display name edit, password change) for Seeker & Recruiter. */
export default function AccountSettingsSection({
  roleLabel,
  workspaceLabel,
  displayNameHint,
  emailHint,
  headerActions,
}: {
  roleLabel: string;
  workspaceLabel: string;
  displayNameHint: string;
  emailHint: string;
  headerActions?: ReactNode;
}) {
  const { user, setUser, logoutAll, deleteAccount } = useAuth();
  const [allBusy, setAllBusy] = useState(false);
  const [allError, setAllError] = useState<string | null>(null);

  // Avatar state
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Display name editing state
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(user?.display_name ?? '');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // Password change state
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwSaved, setPwSaved] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  // Account deletion state (D122)
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!user) return null;
  const withdrawn = aiConsentWithdrawn(user);

  const onAvatarPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);
    setAvatarMsg(null);
    if (!ALLOWED_AVATAR_TYPES.has(file.type) || file.size > MAX_AVATAR_BYTES) {
      setAvatarError(t('m6.settings.photoInvalid'));
      return;
    }
    setAvatarBusy(true);
    try {
      const dataUrl = await resizeAvatarToDataUrl(file);
      const updated = await api.updateMe({ avatar_data_url: dataUrl });
      setUser(updated);
      setAvatarMsg(t('m6.settings.photoSaved'));
    } catch (err) {
      setAvatarError(errorText(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    setAvatarError(null);
    setAvatarMsg(null);
    try {
      const updated = await api.updateMe({ avatar_data_url: null });
      setUser(updated);
      setAvatarMsg(t('m6.settings.photoRemoved'));
    } catch (err) {
      setAvatarError(errorText(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const startEditName = () => {
    setNameDraft(user.display_name);
    setNameError(null);
    setNameSaved(false);
    setEditingName(true);
  };

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim();
    if (!cleaned) {
      setNameError(t('m6.settings.nameEmpty'));
      return;
    }
    if (cleaned === user.display_name) {
      setEditingName(false);
      return;
    }
    setNameBusy(true);
    setNameError(null);
    try {
      const updated = await api.updateMe({ display_name: cleaned });
      setUser(updated);
      setEditingName(false);
      setNameSaved(true);
    } catch (err) {
      setNameError(errorText(err));
    } finally {
      setNameBusy(false);
    }
  };

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSaved(false);
    if (newPassword.length < 8 || !(/[A-Za-z]/.test(newPassword) && /\d/.test(newPassword))) {
      setPwError(t('m6.settings.passwordWeak'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t('m6.settings.passwordMismatch'));
      return;
    }
    setPwBusy(true);
    try {
      await api.changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwOpen(false);
      setPwSaved(true);
    } catch (err) {
      setPwError(errorText(err));
    } finally {
      setPwBusy(false);
    }
  };

  const endAllSessions = async () => {
    setAllBusy(true);
    setAllError(null);
    try {
      await logoutAll(); // signed out here too: the route guard takes the user to the login page
    } catch (err) {
      setAllError(errorText(err));
      setAllBusy(false);
    }
  };

  const submitDelete = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteAccount(deleteEmail); // signed out: the route guard takes the user away from this page
    } catch (err) {
      setDeleteError(errorText(err));
      setDeleteBusy(false);
    }
  };

  return (
    <div className={w.stackMd}>
      {/* Profile & Account Details Card */}
      <section className={w.card} style={{ padding: '22px 26px', display: 'grid', gap: 18 }}>
        <input ref={avatarInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void onAvatarPicked(e)} />

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            paddingBottom: 18,
            borderBottom: '1px solid var(--ds-line-soft)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={avatarBusy}
              aria-label={t('m6.settings.changePhoto')}
              style={{
                border: 0,
                padding: 0,
                background: 'transparent',
                cursor: avatarBusy ? 'wait' : 'pointer',
                borderRadius: '50%',
                flex: 'none',
              }}
            >
              <InitialsAvatar name={user.display_name || 'User'} src={user.avatar_data_url} size={60} tone="mint" />
            </button>
            <div style={{ minWidth: 0, display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>{user.display_name}</h2>
                <StatusPill tone="neutral">{roleLabel}</StatusPill>
                <StatusPill tone={withdrawn ? 'red' : 'emerald'}>
                  {withdrawn ? t('m6.settings.aiPaused') : t('m6.settings.aiActive')}
                </StatusPill>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 2 }}>
                <button
                  type="button"
                  className={`${w.btnOutline} ${w.btnSm}`}
                  disabled={avatarBusy}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  <UploadIcon width={13} height={13} />
                  {avatarBusy ? t('m6.settings.uploadingPhoto') : t('m6.settings.changePhoto')}
                </button>
                {user.avatar_data_url && (
                  <button type="button" className={`${w.btnOutline} ${w.btnSm}`} disabled={avatarBusy} onClick={() => void removeAvatar()}>
                    <TrashIcon width={13} height={13} />
                    {t('m6.settings.removePhoto')}
                  </button>
                )}
              </div>
            </div>
          </div>

          {headerActions && <div className={w.headActions}>{headerActions}</div>}
        </div>

        {avatarMsg && (
          <p className={ui.done} role="status" style={{ margin: 0 }}>
            <CheckIcon width={15} height={15} />
            {avatarMsg}
          </p>
        )}
        {avatarError && <InlineError>{avatarError}</InlineError>}

        <dl className={w.dlList}>
          <div className={w.settingRow} style={{ padding: '14px 0' }}>
            <dt>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{t('account.name')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{displayNameHint}</div>
            </dt>
            <dd className={w.dlValue} style={{ display: 'grid', gap: 8 }}>
              {editingName ? (
                <form onSubmit={(e) => void saveName(e)} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <input
                    className={ui.input}
                    style={{ maxWidth: 280 }}
                    value={nameDraft}
                    maxLength={50}
                    autoFocus
                    aria-label={t('account.name')}
                    onChange={(e) => (setNameDraft(e.target.value), setNameError(null))}
                  />
                  <button type="submit" className={`${w.btnInk} ${w.btnSm}`} disabled={nameBusy}>
                    {t('m6.settings.saveName')}
                  </button>
                  <button type="button" className={`${w.btnOutline} ${w.btnSm}`} disabled={nameBusy} onClick={() => setEditingName(false)}>
                    {t('common.cancel')}
                  </button>
                </form>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span>{user.display_name}</span>
                  <button type="button" className={`${w.btnOutline} ${w.btnSm}`} onClick={startEditName}>
                    <PencilIcon width={13} height={13} />
                    {t('m6.settings.editName')}
                  </button>
                </div>
              )}
              {nameError && <InlineError>{nameError}</InlineError>}
              {nameSaved && !editingName && (
                <span className={ui.done} role="status" style={{ fontSize: 12.5 }}>
                  <CheckIcon width={14} height={14} />
                  {t('m6.settings.nameSaved')}
                </span>
              )}
            </dd>
          </div>

          <div className={w.settingRow} style={{ padding: '14px 0' }}>
            <dt>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{t('account.email')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{emailHint}</div>
            </dt>
            <dd className={w.dlValue}>{user.email}</dd>
          </div>

          <div className={w.settingRow} style={{ padding: '14px 0' }}>
            <dt>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{t('m6.settings.roleAndJoined')}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{workspaceLabel}</div>
            </dt>
            <dd className={w.dlValue} style={{ color: 'var(--ds-ink-2)' }}>
              {t('m6.settings.joinedOn', { role: roleLabel, date: formatDate(user.created_at) })}
            </dd>
          </div>
        </dl>
      </section>

      {/* Password & Security Card */}
      <section className={w.card} style={{ padding: '22px 26px', display: 'grid', gap: 16 }}>
        <div className={w.rowBetween} style={{ gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('m6.settings.securityTitle')}</h2>
            <p style={{ margin: '3px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('m6.settings.securitySub')}</p>
          </div>
          {!pwOpen && !user?.google_only && (
            <button
              type="button"
              className={`${w.btnOutline} ${w.btnSm}`}
              onClick={() => (setPwOpen(true), setPwError(null), setPwSaved(false))}
            >
              <ShieldLockIcon width={14} height={14} />
              {t('m6.settings.changePasswordBtn')}
            </button>
          )}
        </div>

        {user?.google_only && (
          <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('m6.settings.googleOnly')}</p>
        )}

        {pwSaved && !pwOpen && (
          <p className={ui.done} role="status" style={{ margin: 0 }}>
            <CheckIcon width={15} height={15} />
            {t('m6.settings.passwordSaved')}
          </p>
        )}

        {pwOpen && (
          <form
            onSubmit={(e) => void submitPassword(e)}
            style={{
              display: 'grid',
              gap: 14,
              paddingTop: 14,
              borderTop: '1px solid var(--ds-line-soft)',
              maxWidth: 460,
            }}
          >
            <label className={ui.field}>
              <span className={ui.label}>{t('m6.settings.currentPassword')}</span>
              <input
                type="password"
                autoComplete="current-password"
                className={ui.input}
                value={currentPassword}
                required
                onChange={(e) => (setCurrentPassword(e.target.value), setPwError(null))}
              />
            </label>

            <label className={ui.field}>
              <span className={ui.label}>{t('m6.settings.newPassword')}</span>
              <input
                type="password"
                autoComplete="new-password"
                className={ui.input}
                value={newPassword}
                minLength={8}
                maxLength={128}
                required
                onChange={(e) => (setNewPassword(e.target.value), setPwError(null))}
              />
              <span className={ui.hint}>{t('m6.settings.passwordRule')}</span>
            </label>

            <label className={ui.field}>
              <span className={ui.label}>{t('m6.settings.confirmPassword')}</span>
              <input
                type="password"
                autoComplete="new-password"
                className={ui.input}
                value={confirmPassword}
                minLength={8}
                maxLength={128}
                required
                onChange={(e) => (setConfirmPassword(e.target.value), setPwError(null))}
              />
            </label>

            {pwError && <InlineError>{pwError}</InlineError>}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="submit" className={w.btnInk} disabled={pwBusy || !currentPassword || !newPassword || !confirmPassword}>
                {pwBusy ? t('m6.settings.savingPassword') : t('m6.settings.changePasswordBtn')}
              </button>
              <button
                type="button"
                className={w.btnOutline}
                disabled={pwBusy}
                onClick={() => {
                  setPwOpen(false);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPwError(null);
                }}
              >
                {t('common.cancel')}
              </button>
            </div>
          </form>
        )}

        <div className={w.rowBetween} style={{ gap: 12, paddingTop: 14, borderTop: '1px solid var(--ds-line-soft)' }}>
          <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('m6.settings.logoutAllHint')}</p>
          <button type="button" className={`${w.btnOutline} ${w.btnSm}`} disabled={allBusy} onClick={() => void endAllSessions()}>
            {allBusy ? t('m6.settings.loggingOutAll') : t('m6.settings.logoutAll')}
          </button>
        </div>
        {allError && <InlineError>{allError}</InlineError>}
      </section>

      {/* Delete account card (D122) */}
      <section className={w.card} style={{ padding: '22px 26px', display: 'grid', gap: 14 }}>
        <div className={w.rowBetween} style={{ gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700 }}>{t('account.delete.title')}</h2>
            <p style={{ margin: '3px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>
              {user.role === 'seeker' ? t('account.delete.seekerSub') : t('account.delete.companySub')}
            </p>
          </div>
          {!deleteOpen && (
            <button type="button" className={`${w.btnOutline} ${w.btnSm}`} onClick={() => (setDeleteOpen(true), setDeleteError(null))}>
              <TrashIcon width={13} height={13} />
              {t('account.delete.open')}
            </button>
          )}
        </div>
        {deleteOpen && (
          <form
            onSubmit={(e) => void submitDelete(e)}
            style={{ display: 'grid', gap: 12, paddingTop: 14, borderTop: '1px solid var(--ds-line-soft)', maxWidth: 460 }}
          >
            <label className={ui.field}>
              <span className={ui.label}>{t('account.delete.confirmLabel', { email: user.email })}</span>
              <input
                type="email"
                autoComplete="off"
                className={ui.input}
                value={deleteEmail}
                required
                onChange={(e) => (setDeleteEmail(e.target.value), setDeleteError(null))}
              />
              <span className={ui.hint}>{t('account.delete.irreversible')}</span>
            </label>
            {deleteError && <InlineError>{deleteError}</InlineError>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="submit"
                className={w.btnInk}
                disabled={deleteBusy || deleteEmail.trim().toLowerCase() !== user.email.toLowerCase()}
              >
                {deleteBusy ? t('account.delete.deleting') : t('account.delete.submit')}
              </button>
              <button
                type="button"
                className={w.btnOutline}
                disabled={deleteBusy}
                onClick={() => (setDeleteOpen(false), setDeleteEmail(''), setDeleteError(null))}
              >
                {t('common.cancel')}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
