import { useEffect, useRef, useState } from 'react';
import { generatePath, Link, useLocation } from 'react-router';
import { api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/auth/AuthContext';
import { CompanyMonogram, StatusPill, type PillTone } from '@/components/common/DesignBlocks';
import { daysUntil, formatDate } from '@/components/common/format';
import { CheckIcon, InboxIcon } from '@/components/common/icons';
import { employmentLabel } from '@/components/common/Labels';
import { ErrorPanel, InlineError, Loading, Notice } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import { useShell } from '@/components/layout/AppShell';
import { t } from '@/i18n';
import { cameFrom } from '@/routes/cameFrom';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { OfferStatus, SeekerOffer } from '@/types/talent';

interface OffersPage {
  offers: SeekerOffer[];
  profilePublic: boolean;
}

const OFFER_TONE: Record<OfferStatus, PillTone> = {
  pending: 'amber',
  accepted: 'emerald',
  rejected: 'red',
  cancelled: 'neutral',
  expired: 'neutral',
};

async function loadOffers(): Promise<OffersPage> {
  const [offers, pref] = await Promise.all([api.myOffers(), api.myPreferences()]);
  return { offers, profilePublic: pref.profile_public };
}

/**
 * Offers inbox (D20). Accepting reveals only the display name and email to that company (D3); answering works
 * even after leaving the talent pool or withdrawing AI consent.
 */
export default function Offers() {
  const { state, setData, reload } = useApi(loadOffers, []);
  const shell = useShell();
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [answeredId, setAnsweredId] = useState<number | null>(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const replace = (data: OffersPage, offer: SeekerOffer) =>
    setData({ ...data, offers: data.offers.map((o) => (o.offer_id === offer.offer_id ? offer : o)) });

  const onStale = async (error: unknown) => {
    setNotice(errorText(error));
    try {
      setData(await loadOffers());
    } catch {
      // The old list stays; the notice already says what happened
    }
    shell?.refreshOffers();
  };

  return (
    <div className={w.page}>
      {state.status === 'loading' && <Loading rows={4} />}
      {state.status === 'error' && <ErrorPanel error={state.error} onRetry={reload} />}
      {state.status === 'ok' && (
        <>
          <section
            className={w.card}
            style={{
              padding: '14px 20px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: '1 1 260px' }}>
              <span
                aria-hidden="true"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  marginTop: 9,
                  flexShrink: 0,
                  background: state.data.profilePublic ? 'var(--ds-emerald)' : 'var(--ds-neutral-dot)',
                  boxShadow: state.data.profilePublic ? '0 0 0 3px rgb(25 195 141 / 0.16)' : undefined,
                }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 'var(--ds-text-heading)', fontWeight: 600, color: 'var(--ds-ink)' }}>
                  {state.data.profilePublic ? t('offers.publicOn') : t('offers.publicOff')}
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('offers.lead')}</p>
              </div>
            </div>
            <Link to={paths.seeker.preferences} className={`${w.btnOutline} ${w.btnSm}`}>
              {t('offers.publicLink')}
            </Link>
          </section>

          {notice && (
            <div ref={noticeRef} tabIndex={-1}>
              <Notice>{notice}</Notice>
            </div>
          )}

          <OfferGroups
            offers={state.data.offers}
            profilePublic={state.data.profilePublic}
            focusId={answeredId}
            onAnswered={(offer) => (replace(state.data, offer), setNotice(null), setAnsweredId(offer.offer_id), shell?.refreshOffers())}
            onStale={onStale}
          />
        </>
      )}
    </div>
  );
}

function OfferGroups({
  offers,
  profilePublic,
  focusId,
  onAnswered,
  onStale,
}: {
  offers: SeekerOffer[];
  profilePublic: boolean;
  focusId: number | null;
  onAnswered: (o: SeekerOffer) => void;
  onStale: (e: unknown) => void;
}) {
  if (offers.length === 0) {
    return (
      <section
        className={w.card}
        style={{
          padding: '52px 24px',
          display: 'grid',
          justifyItems: 'center',
          textAlign: 'center',
          gap: 12,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            background: 'var(--ds-emerald-soft)',
            color: 'var(--ds-emerald-text)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <InboxIcon width={22} height={22} />
        </span>
        <div style={{ display: 'grid', gap: 4, maxWidth: 440 }}>
          <h2 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700, color: 'var(--ds-ink)' }}>
            {t('offers.none.title')}
          </h2>
          <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)', lineHeight: 1.55 }}>
            {profilePublic ? t('offers.publicOn') : t('offers.publicOff')}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 4 }}>
          <Link to={paths.seeker.jobs} className={w.btnInk}>
            {t('m6.nav.aiJobs')}
          </Link>
          <Link to={paths.seeker.preferences} className={w.btnOutline}>
            {t('offers.none.action')}
          </Link>
        </div>
      </section>
    );
  }

  const open = offers.filter((o) => o.status === 'pending');
  const past = offers.filter((o) => o.status !== 'pending');
  const card = (o: SeekerOffer) => (
    <OfferCard key={o.offer_id} offer={o} autoFocus={o.offer_id === focusId} onAnswered={onAnswered} onStale={onStale} />
  );

  return (
    <div style={{ display: 'grid', gap: 22 }}>
      <section aria-labelledby="offers-open" style={{ display: 'grid', gap: 12 }}>
        <div className={w.flexRowSm}>
          <h2 id="offers-open" style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700, color: 'var(--ds-ink)' }}>
            {t('offers.open')}
          </h2>
          <span className={w.pillMetaGray}>{open.length}</span>
        </div>
        {open.length === 0 ? (
          <p style={{ margin: 0, fontSize: 'var(--ds-text-body)', color: 'var(--ds-muted)' }}>{t('offers.empty')}</p>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>{open.map(card)}</div>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="offers-past" style={{ display: 'grid', gap: 12 }}>
          <div className={w.flexRowSm}>
            <h2 id="offers-past" style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700, color: 'var(--ds-ink)' }}>
              {t('offers.past')}
            </h2>
            <span className={w.pillMetaGray}>{past.length}</span>
          </div>
          <div style={{ display: 'grid', gap: 10 }}>{past.map(card)}</div>
        </section>
      )}
    </div>
  );
}

const STALE = ['OFFER_NOT_PENDING', 'OFFER_EXPIRED', 'OFFER_NOT_FOUND'];

function OfferCard({
  offer,
  autoFocus,
  onAnswered,
  onStale,
}: {
  offer: SeekerOffer;
  autoFocus: boolean;
  onAnswered: (o: SeekerOffer) => void;
  onStale: (e: unknown) => void;
}) {
  const { user } = useAuth();
  const here = useLocation();
  const [confirm, setConfirm] = useState<'accept' | 'decline' | null>(null);
  const [opener, setOpener] = useState<'accept' | 'decline'>('accept');
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLElement>(confirm !== null);
  const open = (choice: 'accept' | 'decline') => (setOpener(choice), setConfirm(choice));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const pending = offer.status === 'pending';

  useEffect(() => {
    if (autoFocus) focus.fallbackRef.current?.focus();
  }, [autoFocus, focus.fallbackRef]);

  const answer = async () => {
    setBusy(true);
    setError(null);
    try {
      onAnswered(confirm === 'accept' ? await api.acceptOffer(offer.offer_id) : await api.rejectOffer(offer.offer_id));
      setConfirm(null);
    } catch (e) {
      if (STALE.includes(errorCode(e) ?? '')) onStale(e);
      else setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (!pending) {
    const answeredOn = offer.responded_at && (offer.status === 'accepted' || offer.status === 'rejected') ? offer.responded_at : null;
    return (
      <article
        ref={focus.fallbackRef}
        tabIndex={-1}
        className={w.card}
        style={{
          padding: '16px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 260px' }}>
          <span className={w.roleAvatar}>
            <CompanyMonogram name={offer.company_name} size={38} />
          </span>
          <div style={{ minWidth: 0, display: 'grid', gap: 3 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ds-ink)' }}>
              {offer.job ? (
                <Link
                  to={generatePath(paths.jobDetail, { jobId: String(offer.job.job_id) })}
                  state={cameFrom(here)}
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {offer.job.title}
                </Link>
              ) : (
                t('offers.noJob')
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', fontSize: 12.5, color: 'var(--ds-muted)' }}>
              <span>{offer.company_name}</span>
              {offer.job?.location && <span>{offer.job.location}</span>}
              {offer.job?.employment_type && <span>{employmentLabel(offer.job.employment_type)}</span>}
            </div>
            {offer.status === 'accepted' && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--ds-emerald-text)',
                  marginTop: 2,
                }}
              >
                <CheckIcon width={14} height={14} />
                {t('offers.revealed')}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
          <StatusPill tone={OFFER_TONE[offer.status]}>{t(`offerStatus.${offer.status}`)}</StatusPill>
          <span style={{ fontSize: 12.5, color: 'var(--ds-muted)', whiteSpace: 'nowrap' }}>
            {answeredOn
              ? t('offers.responded', { date: formatDate(answeredOn) })
              : t('offers.sent', { date: formatDate(offer.created_at) })}
          </span>
        </div>
      </article>
    );
  }

  return (
    <article ref={focus.fallbackRef} tabIndex={-1} className={w.card} style={{ padding: 20, display: 'grid', gap: 14 }}>
      <div className={w.rowBetween} style={{ alignItems: 'flex-start', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <span className={w.roleAvatar}>
            <CompanyMonogram name={offer.company_name} size={42} />
          </span>
          <div style={{ minWidth: 0, display: 'grid', gap: 2 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ds-ink-2)' }}>{offer.company_name}</span>
            <h3 style={{ margin: 0, fontSize: 'var(--ds-text-heading)', fontWeight: 700, color: 'var(--ds-ink)', lineHeight: 1.25 }}>
              {offer.job ? (
                <Link
                  to={generatePath(paths.jobDetail, { jobId: String(offer.job.job_id) })}
                  state={cameFrom(here)}
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {offer.job.title}
                </Link>
              ) : (
                t('offers.noJob')
              )}
            </h3>
            {offer.job && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', fontSize: 12.5, color: 'var(--ds-muted)', marginTop: 2 }}>
                {offer.job.employment_type && <span>{employmentLabel(offer.job.employment_type)}</span>}
                {offer.job.location && <span>{offer.job.location}</span>}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'grid', justifyItems: 'end', gap: 4, flexShrink: 0 }}>
          <StatusPill tone={OFFER_TONE[offer.status]}>{t(`offerStatus.${offer.status}`)}</StatusPill>
          <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>
            {t('offers.expires', { date: formatDate(offer.expires_at), n: Math.max(daysUntil(offer.expires_at), 0) })}
          </span>
        </div>
      </div>

      <p
        style={{
          margin: 0,
          padding: '12px 14px',
          borderRadius: 12,
          background: 'var(--ds-sunken)',
          fontSize: 'var(--ds-text-body)',
          lineHeight: 1.55,
          color: offer.message ? 'var(--ds-ink-2)' : 'var(--ds-muted)',
        }}
      >
        {offer.message ?? t('offers.noMessage')}
      </p>

      {!confirm && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--ds-muted)' }}>{t('offers.sent', { date: formatDate(offer.created_at) })}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              ref={opener === 'decline' ? focus.triggerRef : undefined}
              type="button"
              className={`${w.btnOutline} ${w.btnSm}`}
              onClick={() => open('decline')}
            >
              {t('offers.decline')}
            </button>
            <button
              ref={opener === 'accept' ? focus.triggerRef : undefined}
              type="button"
              className={`${w.btnInk} ${w.btnSm}`}
              onClick={() => open('accept')}
            >
              {t('offers.accept')}
            </button>
          </div>
        </div>
      )}

      {confirm && user && (
        <div
          ref={focus.regionRef}
          tabIndex={-1}
          role="group"
          aria-label={confirm === 'accept' ? t('offers.acceptTitle') : t('offers.declineTitle')}
          style={{
            padding: 16,
            borderRadius: 14,
            border: '1px solid var(--ds-line)',
            background: 'var(--ds-sunken)',
            display: 'grid',
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 'var(--ds-text-heading)', color: 'var(--ds-ink)' }}>
            {confirm === 'accept' ? t('offers.acceptTitle') : t('offers.declineTitle')}
          </strong>
          <span style={{ fontSize: 'var(--ds-text-body)', color: 'var(--ds-ink-2)', lineHeight: 1.5 }}>
            {confirm === 'accept'
              ? t('offers.acceptBody', { company: offer.company_name, name: user.display_name, email: user.email })
              : t('offers.declineBody', { company: offer.company_name })}
          </span>
          {error != null && <InlineError>{errorText(error)}</InlineError>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className={confirm === 'accept' ? `${w.btnEmerald} ${w.btnSm}` : `${w.btnDanger} ${w.btnSm}`}
              disabled={busy}
              onClick={answer}
            >
              {busy ? t('offers.responding') : confirm === 'accept' ? t('offers.acceptConfirm') : t('offers.declineConfirm')}
            </button>
            <button
              type="button"
              className={`${w.btnOutline} ${w.btnSm}`}
              disabled={busy}
              onClick={() => (setConfirm(null), setError(null))}
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
