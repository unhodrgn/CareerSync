import { useEffect, useRef, useState } from "react";
import { generatePath, Link } from "react-router";
import { api } from "@/api/client";
import { errorCode, errorText } from "@/api/errors";
import { useApi } from "@/api/useApi";
import { StatusPill, type PillTone } from "@/components/common/DesignBlocks";
import { formatDate } from "@/components/common/format";
import { ChevronDownIcon, SendIcon } from "@/components/common/icons";
import {
  ErrorPanel,
  InlineError,
  Loading,
  Notice,
} from "@/components/common/States";
import { useConfirmFocus } from "@/components/common/useConfirmFocus";
import ui from "@/components/common/ui.module.css";
import AnonymousFacts from "@/components/company/AnonymousFacts";
import CandidateAvatar from "@/components/company/CandidateAvatar";
import { t } from "@/i18n";
import { paths } from "@/routes/paths";
import w from "@/styles/workspace.module.css";
import type { OfferStatus, SentOffer } from "@/types/talent";

const STALE = ["OFFER_NOT_PENDING", "OFFER_EXPIRED", "OFFER_NOT_FOUND"];

const OFFER_TONE: Record<OfferStatus, PillTone> = {
  pending: "amber",
  accepted: "emerald",
  rejected: "red",
  cancelled: "neutral",
  expired: "neutral",
};

/** Offers the company sent (D20): the contact (name and email only) appears only once the seeker accepted. */
export default function SentOffers() {
  return <SentOffersBoard showHeader />;
}

export function SentOffersBoard({
  showHeader = false,
}: {
  showHeader?: boolean;
}) {
  const { state, setData, reload } = useApi(() => api.sentOffers(), []);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const onStale = async (e: unknown) => {
    setNotice(errorText(e));
    try {
      setData(await api.sentOffers());
    } catch {
      // The notice already says what happened
    }
  };

  return (
    <div className={w.page}>
      {showHeader && (
        <div className={w.rowBetween} style={{ gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--ds-muted)" }}>
            {t("sent.lead")}
          </p>
          {state.status === "ok" && state.data.length > 0 && (
            <span className={w.pillMetaGray}>{state.data.length}</span>
          )}
        </div>
      )}
      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorPanel error={state.error} onRetry={reload} />
      )}
      {state.status === "ok" && (
        <>
          {notice && (
            <div ref={noticeRef} tabIndex={-1}>
              <Notice>{notice}</Notice>
            </div>
          )}
          {state.data.length === 0 ? (
            <section
              className={w.card}
              style={{
                padding: "52px 24px",
                display: "grid",
                justifyItems: "center",
                textAlign: "center",
                gap: 12,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: "50%",
                  background: "var(--ds-emerald-soft)",
                  color: "var(--ds-emerald-text)",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <SendIcon width={20} height={20} />
              </span>
              <div style={{ display: "grid", gap: 4, maxWidth: 440 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--ds-ink)" }}>
                  {t("sent.empty.title")}
                </h2>
                <p style={{ margin: 0, fontSize: 13, color: "var(--ds-muted)", lineHeight: 1.55 }}>
                  {t("sent.empty.body")}
                </p>
              </div>
              {showHeader && (
                <Link to={paths.company.candidates} className={w.btnInk} style={{ marginTop: 4 }}>
                  {t("m6.nav.talentPool")}
                </Link>
              )}
            </section>
          ) : (
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 12 }}>
              {state.data.map((o) => (
                <OfferRow
                  key={o.offer_id}
                  offer={o}
                  onCancelled={(next) => (
                    setNotice(null),
                    setData(
                      state.data.map((x) =>
                        x.offer_id === next.offer_id ? next : x,
                      ),
                    )
                  )}
                  onStale={onStale}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function OfferRow({
  offer: o,
  onCancelled,
  onStale,
}: {
  offer: SentOffer;
  onCancelled: (o: SentOffer) => void;
  onStale: (e: unknown) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const focus = useConfirmFocus<
    HTMLButtonElement,
    HTMLDivElement,
    HTMLLIElement
  >(confirm);

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      onCancelled(await api.cancelOffer(o.offer_id));
      setConfirm(false);
    } catch (e) {
      if (STALE.includes(errorCode(e) ?? "")) {
        setConfirm(false);
        onStale(e);
      } else setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      ref={focus.fallbackRef}
      tabIndex={-1}
      className={w.card}
      style={{ padding: "18px 20px", display: "grid", gap: 12 }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: "1 1 220px" }}>
          <CandidateAvatar seed={o.anonymous_id} />
          <div style={{ minWidth: 0, display: "grid", gap: 2 }}>
            <strong style={{ fontSize: 14.5, color: "var(--ds-ink)" }}>{o.anonymous_id}</strong>
            {o.job_id && o.job_title ? (
              <Link
                to={generatePath(paths.company.applicants, {
                  jobId: String(o.job_id),
                })}
                style={{ fontSize: 12.5, color: "var(--ds-muted)", textDecoration: "none" }}
              >
                {o.job_title}
              </Link>
            ) : (
              <span style={{ fontSize: 12.5, color: "var(--ds-muted)" }}>—</span>
            )}
          </div>
        </div>

        <div style={{ display: "grid", gap: 4, minWidth: 160 }}>
          {o.contact ? (
            <>
              <strong style={{ fontSize: 13.5, color: "var(--ds-ink)" }}>{o.contact.display_name}</strong>
              <span style={{ fontSize: 12.5, color: "var(--ds-muted)" }}>{o.contact.email}</span>
            </>
          ) : (
            <span style={{ fontSize: 12.5, color: "var(--ds-muted)" }}>{t("sent.hiddenContact")}</span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "grid", justifyItems: "end", gap: 4 }}>
            <StatusPill tone={OFFER_TONE[o.status]}>{t(`offerStatus.${o.status}`)}</StatusPill>
            <span style={{ fontSize: 12, color: "var(--ds-muted)", fontVariantNumeric: "tabular-nums" }}>
              {formatDate(o.created_at)} ·{" "}
              {o.responded_at && (o.status === "accepted" || o.status === "rejected")
                ? t("sent.responded", { date: formatDate(o.responded_at) })
                : t("sent.until", { date: formatDate(o.expires_at) })}
            </span>
          </div>

          {o.status === "pending" && !confirm && (
            <button
              ref={focus.triggerRef}
              type="button"
              className={`${w.btnOutline} ${w.btnSm}`}
              onClick={() => (setConfirm(true), setError(null))}
            >
              {t("sent.cancel")}
            </button>
          )}
        </div>
      </div>

      {confirm && (
        <div
          ref={focus.regionRef}
          tabIndex={-1}
          role="group"
          aria-label={t("sent.cancelConfirm")}
          style={{
            padding: 14,
            borderRadius: 12,
            border: "1px solid var(--color-danger-line)",
            background: "var(--color-danger-soft)",
            display: "grid",
            gap: 8,
          }}
        >
          <strong style={{ fontSize: 13.5, color: "var(--color-danger)" }}>{t("sent.cancelConfirm")}</strong>
          {error != null && <InlineError>{errorText(error)}</InlineError>}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className={`${w.btnDanger} ${w.btnSm}`}
              disabled={busy}
              onClick={cancel}
            >
              {t("sent.cancelYes")}
            </button>
            <button
              type="button"
              className={`${w.btnOutline} ${w.btnSm}`}
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              {t("sent.keep")}
            </button>
          </div>
        </div>
      )}

      <details className={ui.disclosure} style={{ borderTop: "1px solid var(--ds-line-soft)", paddingTop: 10 }}>
        <summary style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ds-ink-2)" }}>
          {t("sent.profile")}
          <ChevronDownIcon width={14} height={14} />
        </summary>
        <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
          {o.message && (
            <p
              style={{
                margin: 0,
                padding: "10px 14px",
                borderRadius: 10,
                background: "var(--ds-sunken)",
                fontSize: 13,
                color: "var(--ds-ink-2)",
              }}
            >
              {o.message}
            </p>
          )}
          {o.candidate ? (
            <AnonymousFacts profile={o.candidate} />
          ) : (
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--ds-muted)" }}>{t("sent.notPublic")}</p>
          )}
        </div>
      </details>
    </li>
  );
}
