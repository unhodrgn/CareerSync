import { useMemo, useState } from "react";
import { generatePath, Link } from "react-router";
import { api } from "@/api/client";
import { errorCode } from "@/api/errors";
import { useApi } from "@/api/useApi";
import { useAuth } from "@/auth/AuthContext";
import { AiNotice } from "@/components/common/AiNotice";
import {
  CompanyMonogram,
  designStyles,
  SegmentedTabPill,
} from "@/components/common/DesignBlocks";
import { formatDate } from "@/components/common/format";
import {
  ArrowRightIcon,
  BookmarkFilledIcon,
  BookmarkIcon,
  CheckIcon,
  ClipboardCheckIcon,
  DocumentIcon,
  InboxIcon,
  SparkleIcon,
  UserIcon,
  VideoIcon,
} from "@/components/common/icons";
import {
  ApplicationStatusTag,
  employmentLabel,
} from "@/components/common/Labels";
import { useSavedJobs } from "@/components/common/savedJobs";
import { ErrorPanel, Loading } from "@/components/common/States";
import { ScoreGuide } from "@/components/seeker/Match";
import { getLocaleTag, t, useLocale } from "@/i18n";
import { APPLICATION_STATUSES, type ApplicationOut } from "@/types/application";
import type { CvOut } from "@/types/cv";
import type { JobListItem } from "@/types/job";
import type {
  RecommendationList,
  RecommendedJob,
} from "@/types/recommendation";
import type { SeekerOffer } from "@/types/talent";
import { paths } from "@/routes/paths";
import w from "@/styles/workspace.module.css";

interface DashboardData {
  jobs: JobListItem[];
  applications: ApplicationOut[];
  cv: CvOut | null;
  offers: SeekerOffer[];
  recos: RecommendationList | null;
}

async function loadDashboard(): Promise<DashboardData> {
  const [jobPage, applications, cv, offers, recos] = await Promise.all([
    api.jobs({ limit: 50 }),
    api.myApplications(),
    api
      .myCv()
      .catch((e: unknown) =>
        errorCode(e) === "CV_NOT_FOUND" ? null : Promise.reject(e),
      ),
    api.myOffers().catch(() => [] as SeekerOffer[]),
    api.recommendations(20).catch(() => null),
  ]);
  return { jobs: jobPage.items, applications, cv, offers, recos };
}

/** Seeker Dashboard matching ui-design/Job seeker · Dashboard.png using 100% live API data. */
export default function Dashboard() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const { state, reload } = useApi(loadDashboard, [user?.id]);
  const { isSaved, toggleSave } = useSavedJobs();

  const [modeFilter, setModeFilter] = useState<
    "all" | "full_time" | "contract" | "intern"
  >("all");

  const data = state.status === "ok" ? state.data : null;

  const weeklyTrend = useMemo(() => {
    const apps = data?.applications ?? [];
    if (apps.length === 0) return [];
    const buckets = new Map<string, number>();
    for (const a of apps) {
      const label = new Date(a.created_at).toLocaleDateString(getLocaleTag(), {
        month: "short",
        day: "numeric",
      });
      buckets.set(label, (buckets.get(label) ?? 0) + 1);
    }
    return Array.from(buckets.entries()).slice(-7);
  }, [data?.applications, locale]);

  if (state.status === "loading") {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }
  if (state.status === "error" || !data) {
    return (
      <div className={w.page}>
        <ErrorPanel
          error={state.status === "error" ? state.error : null}
          onRetry={reload}
        />
      </div>
    );
  }

  const appliedIds = new Set(data.applications.map((a) => a.job_id));
  const recos: RecommendedJob[] = data.recos?.items ?? [];
  const highMatches = recos.filter((r) => r.match_score >= 80).length;
  const interviewApps = data.applications.filter(
    (a) => a.status === "interview",
  ).length;
  const pendingOffers = data.offers.filter(
    (o) => o.status === "pending",
  ).length;

  const filteredRecos = recos
    .filter((r) => modeFilter === "all" || r.employment_type === modeFilter)
    .slice(0, 6);
  const fallbackJobs = data.jobs
    .filter((j) => modeFilter === "all" || j.employment_type === modeFilter)
    .slice(0, 6);

  const needsOnboarding = !data.cv || !data.cv.confirmed;
  const [welcomePrefix, welcomeSuffix] = t("m6.dash.welcome", {
    name: "\0",
  }).split("\0");

  return (
    <div className={w.page}>
      {user && (
        <h1 className={w.welcome}>
          {welcomePrefix}
          <span className={w.welcomeName}>{user.display_name}</span>
          {welcomeSuffix}
          <span className={w.welcomeDot} aria-hidden="true">
            .
          </span>
        </h1>
      )}
      {needsOnboarding && (
        <section
          className={w.onboardCard}
          aria-label={t("m6.dash.onboardTitle")}
        >
          <div className={w.rowBetween}>
            <div>
              <h2 className={w.sectionTitleMd}>{t("m6.dash.onboardTitle")}</h2>
              <p className={w.mutedCaption}>{t("m6.dash.onboardLead")}</p>
            </div>
          </div>
          <ol className={w.onboardSteps}>
            <li>
              <Link to={paths.seeker.cv} className={w.onboardStep}>
                <span>1. {t("m6.dash.onboardStep1")}</span>
                {data.cv ? (
                  <CheckIcon
                    width={16}
                    height={16}
                    style={{ color: "var(--ds-emerald-text)" }}
                  />
                ) : (
                  <ArrowRightIcon width={15} height={15} />
                )}
              </Link>
            </li>
            <li>
              <Link to={paths.seeker.cv} className={w.onboardStep}>
                <span>2. {t("m6.dash.onboardStep2")}</span>
                {data.cv?.confirmed ? (
                  <CheckIcon
                    width={16}
                    height={16}
                    style={{ color: "var(--ds-emerald-text)" }}
                  />
                ) : (
                  <ArrowRightIcon width={15} height={15} />
                )}
              </Link>
            </li>
            <li>
              <Link to={paths.seeker.preferences} className={w.onboardStep}>
                <span>3. {t("m6.dash.onboardStep3")}</span>
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </li>
          </ol>
        </section>
      )}

      <section className={w.kpiGrid} aria-label={t("m6.dash.title")}>
        <Link to={paths.seeker.applications} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.dash.kpiActiveApps")}</span>
            <span className={w.kpiIconBox} aria-hidden="true">
              <ClipboardCheckIcon width={16} height={16} />
            </span>
          </div>
          <strong
            className={
              data.applications.length === 0 ? w.kpiValMuted : w.kpiVal
            }
          >
            {data.applications.length}
          </strong>
          <div className={w.kpiFoot}>
            <span className={w.kpiSub}>
              {t("m6.dash.kpiInReview", {
                n: data.applications.filter((a) => a.status === "reviewing")
                  .length,
              })}
            </span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>

        <Link to={paths.seeker.jobs} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.dash.kpiStrongMatches")}</span>
            <span className={w.kpiIconBoxAi} aria-hidden="true">
              <SparkleIcon width={16} height={16} />
            </span>
          </div>
          <strong className={highMatches === 0 ? w.kpiValMuted : w.kpiVal}>
            {highMatches}
          </strong>
          <div className={w.kpiFoot}>
            <span className={w.kpiSubGreen}>
              {t("m6.dash.kpiTotalMatched", { n: recos.length })}
            </span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>

        <Link to={paths.seeker.interviews} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.dash.kpiInterviewStage")}</span>
            <span className={w.kpiIconBoxAi} aria-hidden="true">
              <VideoIcon width={16} height={16} />
            </span>
          </div>
          <strong className={interviewApps === 0 ? w.kpiValMuted : w.kpiVal}>
            {interviewApps}
          </strong>
          <div className={w.kpiFoot}>
            <span className={w.kpiSubGreen}>{t("m6.dash.kpiPracticeRoom")}</span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>

        <Link to={paths.seeker.offers} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.dash.kpiPendingOffers")}</span>
            <span className={w.kpiIconBox} aria-hidden="true">
              <InboxIcon width={16} height={16} />
            </span>
          </div>
          <strong className={pendingOffers === 0 ? w.kpiValMuted : w.kpiVal}>
            {pendingOffers}
          </strong>
          <div className={w.kpiFoot}>
            <span className={w.kpiSub}>
              {t("m6.dash.kpiTotalOffers", { n: data.offers.length })}
            </span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>
      </section>

      <div className={w.dashBody}>
        <aside className={w.dashSide}>
          <section
            className={w.card}
            style={{ display: "grid", gap: 12, textAlign: "center" }}
          >
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              {t("m6.dash.cvCardTitle")}
            </h2>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--ds-muted)" }}>
              {t("m6.dash.cvCardDesc")}
            </p>
            <div
              style={{
                background: "var(--ds-sunken)",
                borderRadius: 14,
                padding: "18px 14px",
                display: "grid",
                gap: 6,
                justifyItems: "center",
              }}
            >
              <DocumentIcon
                width={24}
                height={24}
                style={{ color: "var(--ds-muted)" }}
              />
              <span
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: "var(--ds-ink)",
                }}
              >
                {data.cv ? data.cv.file_name : t("m6.dash.cvNoneShort")}
              </span>
              <span style={{ fontSize: 11.5, color: "var(--ds-muted)" }}>
                {data.cv
                  ? t("m6.dash.cvSkills", {
                      v: data.cv.version,
                      n: data.cv.profile.skills.length,
                    })
                  : t("m6.dash.cvLimits")}
              </span>
            </div>
            <Link
              to={paths.seeker.cv}
              className={w.btnInk}
              style={{ width: "100%" }}
            >
              {data.cv ? t("m6.dash.cvAnalyze") : t("m6.dash.cvUpload")}
            </Link>
          </section>

          <section className={w.card}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
              }}
            >
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                {t("m6.dash.stageTitle")}
              </h2>
              <span style={{ fontSize: 12, color: "var(--ds-muted)" }}>
                {t("m6.dash.totalCount", { n: data.applications.length })}
              </span>
            </div>
            <div className={w.stageList}>
              {APPLICATION_STATUSES.map((st) => {
                const count = data.applications.filter(
                  (a) => a.status === st,
                ).length;
                const pct =
                  data.applications.length > 0
                    ? Math.round((count / data.applications.length) * 100)
                    : 0;
                return (
                  <div key={st} className={w.stageRow}>
                    <div className={w.stageMeta}>
                      <span>{t(`appStatus.${st}`)}</span>
                      <strong>{count}</strong>
                    </div>
                    <div className={w.stageTrack}>
                      <div
                        className={
                          st === "submitted" ? w.stageFillInk : w.stageFill
                        }
                        style={{
                          width: `${Math.max(pct, count > 0 ? 10 : 0)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>

        <section className={w.stackMd}>
          <div className={w.rowBetween}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
              {recos.length > 0
                ? t("m6.dash.recommendedRoles")
                : t("m6.dash.openRoles")}
            </h2>
            <div
              className={designStyles.segmented}
              role="tablist"
              aria-label={t("m6.dash.jobType")}
            >
              {(["all", "full_time", "contract", "intern"] as const).map(
                (m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={modeFilter === m}
                    className={designStyles.segBtn}
                    data-active={modeFilter === m}
                    onClick={() => setModeFilter(m)}
                  >
                    {modeFilter === m && (
                      <SegmentedTabPill layoutId="seeker-dashboard-mode-tabs" />
                    )}
                    <span className={designStyles.segLabel}>
                      {m === "all" ? t("m6.dash.all") : employmentLabel(m)}
                    </span>
                  </button>
                ),
              )}
            </div>
          </div>

          {filteredRecos.length > 0 ? (
            <div className={w.roleGrid}>
              {filteredRecos.map((job) => {
                  const saved = isSaved(job.job_id);
                  const detailUrl = generatePath(paths.jobDetail, {
                    jobId: String(job.job_id),
                  });
                  return (
                    <article key={job.job_id} className={w.roleCard}>
                      <div className={w.roleTop}>
                        <div className={w.roleTopLeft}>
                          <span className={w.roleAvatar}>
                            <CompanyMonogram name={job.company_name} size={40} />
                          </span>
                          <span className={w.roleDatePill}>
                            {job.deadline
                              ? formatDate(job.deadline)
                              : t("m6.dash.open")}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleSave(job.job_id)}
                          aria-label={
                            saved
                              ? t("m6.jobs.removeBookmark")
                              : t("m6.jobs.saveBookmark")
                          }
                          className={w.roleBookmark}
                        >
                          {saved ? (
                            <BookmarkFilledIcon width={15} height={15} />
                          ) : (
                            <BookmarkIcon width={15} height={15} />
                          )}
                        </button>
                      </div>

                      <div className={w.roleBody}>
                        <div className={w.roleCompanyRow}>
                          <span className={w.roleCompany}>
                            {job.company_name}
                          </span>
                          <span className={w.roleVerified} aria-hidden="true">
                            <CheckIcon width={9} height={9} />
                          </span>
                        </div>
                        <h3 className={w.roleTitle}>{job.title}</h3>
                        <div className={w.roleTags}>
                          <span>{employmentLabel(job.employment_type)}</span>
                          {job.location && <span>{job.location}</span>}
                        </div>
                        <p className={w.roleSubMeta}>{t("m6.dash.notApplied")}</p>
                      </div>

                      <div className={w.roleFoot}>
                        <div className={w.roleMetrics}>
                          <span
                            className={w.roleMetric}
                            title={t("m6.nav.candidates")}
                          >
                            <UserIcon width={14} height={14} aria-hidden="true" />
                            {job.applicant_count ?? 0}
                          </span>
                          <span className={w.roleMetric}>
                            <SparkleIcon
                              width={14}
                              height={14}
                              aria-hidden="true"
                            />
                            {Math.floor(job.match_score)}
                            {t("match.points")}
                          </span>
                        </div>
                        <Link to={detailUrl} className={w.roleDetailsBtn}>
                          {t("m6.dash.details")}
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
          ) : (
            <div className={w.roleGrid}>
              {fallbackJobs.map((job) => {
                const applied = appliedIds.has(job.id);
                const saved = isSaved(job.id);
                const detailUrl = generatePath(paths.jobDetail, {
                  jobId: String(job.id),
                });
                return (
                  <article key={job.id} className={w.roleCard}>
                    <div className={w.roleTop}>
                      <div className={w.roleTopLeft}>
                        <span className={w.roleAvatar}>
                          <CompanyMonogram name={job.company_name} size={40} />
                        </span>
                        <span className={w.roleDatePill}>
                          {job.deadline
                            ? formatDate(job.deadline)
                            : t("m6.dash.open")}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSave(job.id)}
                        aria-label={
                          saved
                            ? t("m6.jobs.removeBookmark")
                            : t("m6.jobs.saveBookmark")
                        }
                        className={w.roleBookmark}
                      >
                        {saved ? (
                          <BookmarkFilledIcon width={15} height={15} />
                        ) : (
                          <BookmarkIcon width={15} height={15} />
                        )}
                      </button>
                    </div>
                    <div className={w.roleBody}>
                      <div className={w.roleCompanyRow}>
                        <span className={w.roleCompany}>{job.company_name}</span>
                        <span className={w.roleVerified} aria-hidden="true">
                          <CheckIcon width={9} height={9} />
                        </span>
                      </div>
                      <h3 className={w.roleTitle}>{job.title}</h3>
                      <div className={w.roleTags}>
                        <span>{employmentLabel(job.employment_type)}</span>
                        {job.location && <span>{job.location}</span>}
                      </div>
                      <p className={w.roleSubMeta}>
                        {applied
                          ? t("m6.dash.applied")
                          : t("m6.dash.notApplied")}
                      </p>
                    </div>
                    <div className={w.roleFoot}>
                      <div className={w.roleMetrics}>
                        <span
                          className={w.roleMetric}
                          title={t("m6.nav.candidates")}
                        >
                          <UserIcon width={14} height={14} aria-hidden="true" />
                          {job.applicant_count ?? 0}
                        </span>
                        <span className={w.roleMetric}>
                          {t("m6.dash.criteriaCount", { n: job.criteria_count })}
                        </span>
                      </div>
                      <Link to={detailUrl} className={w.roleDetailsBtn}>
                        {t("m6.dash.details")}
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className={w.dashBottom}>
        <section className={w.card} style={{ display: "grid", gap: 12 }}>
          <div className={w.rowBetween}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                {t("m6.dash.activityTitle")}
              </h2>
              <p
                style={{
                  margin: "3px 0 0",
                  fontSize: 12.5,
                  color: "var(--ds-muted)",
                }}
              >
                {t("m6.dash.activitySub", {
                  apps: data.applications.length,
                  recos: recos.length,
                })}
              </p>
            </div>
            <Link
              to={paths.seeker.jobs}
              className={`${w.btnOutline} ${w.btnSm}`}
            >
              {t("m6.dash.viewMatches")}
            </Link>
          </div>
          {weeklyTrend.length > 0 ? (
            <svg
              viewBox="0 0 600 150"
              width="100%"
              height="150"
              aria-label={t("m6.dash.activityTitle")}
            >
              <defs>
                <linearGradient
                  id="seekerChartFill"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="var(--ds-emerald)"
                    stopOpacity="0.22"
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--ds-emerald)"
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>
              {[30, 70, 110].map((y) => (
                <line
                  key={y}
                  x1="20"
                  y1={y}
                  x2="580"
                  y2={y}
                  stroke="var(--color-line-soft)"
                  strokeWidth="1"
                />
              ))}
              {(() => {
                const maxVal = Math.max(2, ...weeklyTrend.map(([, c]) => c));
                const pts = weeklyTrend.map(([, c], i) => {
                  const x =
                    weeklyTrend.length === 1
                      ? 300
                      : 30 + (i * 540) / (weeklyTrend.length - 1);
                  const y = 115 - (c / maxVal) * 85;
                  return [x, y] as const;
                });
                const lineD = pts
                  .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`)
                  .join(" ");
                const areaD = `${lineD} L ${pts[pts.length - 1][0]} 120 L ${pts[0][0]} 120 Z`;
                return (
                  <>
                    <path d={areaD} fill="url(#seekerChartFill)" />
                    <path
                      d={lineD}
                      fill="none"
                      stroke="var(--ds-emerald)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                    {pts.map(([x, y], idx) => (
                      <g key={weeklyTrend[idx][0]}>
                        <circle
                          cx={x}
                          cy={y}
                          r="4.5"
                          fill="var(--ds-surface)"
                          stroke="var(--ds-emerald)"
                          strokeWidth="2.2"
                        />
                        <text
                          x={x}
                          y="140"
                          textAnchor="middle"
                          fontSize="11"
                          fill="var(--ds-muted)"
                        >
                          {weeklyTrend[idx][0]}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          ) : (
            <div
              style={{
                display: "grid",
                gap: 10,
                justifyItems: "start",
                padding: "12px 0",
              }}
            >
              <p style={{ margin: 0, fontSize: 13, color: "var(--ds-muted)" }}>
                {t("m6.dash.noActivity")}
              </p>
              <Link
                to={paths.seeker.jobs}
                className={`${w.btnOutline} ${w.btnSm}`}
              >
                {t("m6.dash.noActivityBtn")}
              </Link>
            </div>
          )}
        </section>

        <section
          className={w.card}
          style={{ display: "grid", gap: 12, alignContent: "start" }}
        >
          <div className={w.rowBetween}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              {t("m6.cJobs.recentActivity")}
            </h2>
            <Link
              to={paths.seeker.applications}
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: "var(--ds-accent-text)",
                textDecoration: "none",
              }}
            >
              {t("m6.dash.reviewApps")}
            </Link>
          </div>
          {data.applications.length === 0 && data.offers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--ds-muted)" }}>
              {t("m6.dash.noActivity")}
            </p>
          ) : (
            <ul
              style={{
                margin: 0,
                padding: 0,
                listStyle: "none",
                display: "grid",
                gap: 12,
              }}
            >
              {data.offers.slice(0, 2).map((o) => (
                <li
                  key={`offer-${o.offer_id}`}
                  style={{ display: "flex", gap: 10, alignItems: "flex-start" }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: "var(--ds-emerald)",
                      marginTop: 6,
                      flex: "none",
                    }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {o.company_name}
                      {o.job ? ` · ${o.job.title}` : ""}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ds-muted)" }}>
                      {formatDate(o.created_at)}
                    </div>
                  </div>
                </li>
              ))}
              {data.applications.slice(0, 4).map((a) => (
                <li
                  key={a.id}
                  style={{
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      alignItems: "flex-start",
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: "var(--ds-blue)",
                        marginTop: 6,
                        flex: "none",
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500 }}>
                        {a.company_name} · {a.job_title}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ds-muted)" }}>
                        {formatDate(a.created_at)}
                      </div>
                    </div>
                  </div>
                  <ApplicationStatusTag status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {filteredRecos.length > 0 && (
        <footer className={w.dashFootnote}>
          {data.recos?.notice && <AiNotice notice={data.recos.notice} />}
          <ScoreGuide />
        </footer>
      )}
    </div>
  );
}
