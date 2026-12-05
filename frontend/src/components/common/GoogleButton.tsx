import { useEffect, useRef, useState } from 'react';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { renderGoogleButton } from '@/auth/google';
import { t, useLocale } from '@/i18n';
import styles from '@/pages/public/Auth.module.css';

/** "Continue with Google" with an "or" line under it; renders nothing while Google login is off (no client ID) or unreachable. */
export default function GoogleButton({ onCredential, disabled }: { onCredential: (credential: string) => void; disabled?: boolean }) {
  const { state } = useApi(() => api.authProviders(), [], { cacheKey: 'auth:providers' });
  const clientId = state.status === 'ok' ? state.data.google_client_id : null;
  const { locale } = useLocale();
  const slot = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!clientId || !slot.current) return;
    renderGoogleButton(slot.current, clientId, (credential) => callback.current(credential)).catch(() => setFailed(true));
  }, [clientId, locale]);

  if (!clientId || failed) return null;
  return (
    <div className={styles.google} aria-disabled={disabled || undefined}>
      <div ref={slot} className={styles.googleSlot} />
      <p className={styles.divider}>
        <span>{t('auth.google.or')}</span>
      </p>
    </div>
  );
}
