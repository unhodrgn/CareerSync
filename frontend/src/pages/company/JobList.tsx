import { useState } from "react";
import { generatePath, Link } from "react-router";
import { api } from "@/api/client";
import { useApi } from "@/api/useApi";
import { useAuth } from "@/auth/AuthContext";
import { AiMark } from "@/components/common/Ai";
import { AiNotice } from "@/components/common/AiNotice";
import {
  InitialsAvatar,
  ScoreRing,
  StatusPill,
  STRONG_FIT_THRESHOLD,
  type PillTone,
} from "@/components/common/DesignBlocks";
import {
  deadlineLabel,
  experienceLabel,
  formatDate,
} from "@/components/common/format";
import {
  ArrowRightIcon,
  BriefcaseIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  MapPinIcon,
  PlusIcon,
  SparkleIcon,
  TrendingUpIcon,
  UsersIcon,
} from "@/components/common/icons";
import { employmentLabel } from "@/components/common/Labels";
import { Empty, ErrorPanel, Loading } from "@/components/common/States";
import { getLocaleTag, t } from "@/i18n";
import { paths } from "@/routes/paths";
import w from "@/styles/workspace.module.css";
import type { ApplicationStatus } from "@/types/application";
import type {
  CompanyJobSummary,
  WeeklyApplicationBucket,
} from "@/types/company";

const JOB_TONE: Record<CompanyJobSummary["status"], PillTone> = {
  published: "emerald",
  draft: "amber",
  closed: "neutral",
};

const STATUS_ORDER: Record<CompanyJobSummary["status"], number> = {
  published: 0,
  draft: 1,
  closed: 2,
};

const APP_TONE: Record<ApplicationStatus, PillTone> = {
  submitted: "blue",
  reviewing: "amber",
  interview: "emerald",
  on_hold: "neutral",
  passed: "emerald",
  rejected: "red",
};

/**
 * Recruiter Dashboard matching ui-design/Recruiter · Dashboard.png.
 * Powered by the single-request GET /api/companies/me/overview summary API.
 */
export default function JobList() {
  const { user } = useAuth();
  const { state, reload } = useApi(() => api.myCompanyOverview(), [], { cacheKey: 'companyOverview' });
  const [statusFilter, setStatusFilter] = useState<
    "all" | "published" | "draft" | "closed"
  >("all");

  if (state.status === "loading") {
    return (
      <div className={w.page}>
        <Loading rows={6} />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className={w.page}>
        <ErrorPanel error={state.error} onRetry={reload} />
      </div>
    );
  }

  const overview = state.data;
  const {
    jobs,
    stage_counts: stageCounts,
    recent_applications: recent,
    weekly_counts: weeklyCounts,
  } = overview;
  const filteredJobs = (
    statusFilter === "all"
      ? jobs
      : jobs.filter((j) => j.status === statusFilter)
  )
    .slice()
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const stageTotal = Math.max(1, overview.total_applicants);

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
      {jobs.length === 0 && (
        <section
          className={w.onboardCard}
          aria-label={t("m6.cJobs.onboardTitle")}
        >
          <div>
            <h2 className={w.sectionTitleMd}>{t("m6.cJobs.onboardTitle")}</h2>
            <p className={w.mutedCaption}>{t("m6.cJobs.onboardLead")}</p>
          </div>
          <ol className={w.onboardSteps}>
            <li>
              <Link to={paths.company.profile} className={w.onboardStep}>
                <span>1. {t("m6.cJobs.onboardStep1")}</span>
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </li>
            <li>
              <Link to={paths.company.jobNew} className={w.onboardStep}>
                <span>2. {t("m6.cJobs.onboardStep2")}</span>
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </li>
            <li>
              <Link to={paths.company.candidatesList} className={w.onboardStep}>
                <span>3. {t("m6.cJobs.onboardStep3")}</span>
                {overview.published_count > 0 ? (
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
          </ol>
        </section>
      )}

      {/* 4 KPI cards */}
      <div className={w.kpiGrid}>
        <Link to={paths.company.criteria} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.cJobs.openRoles")}</span>
            <span className={w.kpiIconBox} aria-hidden="true">
              <BriefcaseIcon width={16} height={16} />
            </span>
          </div>
          <span
            className={
              overview.published_count === 0 ? w.kpiValMuted : w.kpiVal
            }
          >
            {overview.published_count}
          </span>
          <div className={w.kpiFoot}>
            <span className={w.kpiSub}>
              {overview.draft_count > 0
                ? t("m6.cJobs.draftsInProgress", { n: overview.draft_count })
                : t("m6.cJobs.totalPostings", { n: jobs.length })}
            </span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>

        <Link to={paths.company.candidatesList} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.cJobs.totalApplicants")}</span>
            <span className={w.kpiIconBox} aria-hidden="true">
              <UsersIcon width={16} height={16} />
            </span>
          </div>
          <span
            className={
              overview.total_applicants === 0 ? w.kpiValMuted : w.kpiVal
            }
          >
            {overview.total_applicants}
          </span>
          <div className={w.kpiFoot}>
            <span className={w.kpiSub}>
              {t("m6.cJobs.acrossPipelines", {
                n: overview.active_pipeline_count,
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

        <Link to={paths.company.candidates} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>
              {t("m6.cJobs.strongFits", { n: STRONG_FIT_THRESHOLD })}
            </span>
            <span className={w.kpiIconBoxAi} aria-hidden="true">
              <SparkleIcon width={16} height={16} />
            </span>
          </div>
          <span
            className={
              overview.strong_fit_count === 0 ? w.kpiValMuted : w.kpiValGreen
            }
          >
            {overview.strong_fit_count}
          </span>
          <div className={w.kpiFoot}>
            <span className={w.kpiSub}>{t("m6.cJobs.evaluatedEvidence")}</span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>

        <Link to={paths.company.candidatesList} className={w.kpiCardLink}>
          <div className={w.kpiTop}>
            <span className={w.kpiLabel}>{t("m6.cJobs.pendingEvals")}</span>
            <span className={w.kpiIconBox} aria-hidden="true">
              <ClockIcon width={16} height={16} />
            </span>
          </div>
          <span
            className={
              overview.pending_evaluations === 0 ? w.kpiValMuted : w.kpiVal
            }
          >
            {overview.pending_evaluations}
          </span>
          <div className={w.kpiFoot}>
            <span className={w.kpiSub}>
              {overview.pending_evaluations === 0
                ? t("m6.cJobs.allScored")
                : t("m6.cJobs.queuedScoring")}
            </span>
            <ArrowRightIcon
              width={14}
              height={14}
              className={w.kpiArrow}
              aria-hidden="true"
            />
          </div>
        </Link>
      </div>

      {/* Turn a JD into criteria + Pipeline by stage */}
      <div className={w.autoGridLg}>
        <section className={w.studioHeroCard}>
          <div className={w.stackSm}>
            <div className={w.studioBadge}>
              <AiMark size="sm" /> {t("m6.cJobs.studioLabel")}
            </div>
            <h2 className={w.sectionTitleLg}>{t("m6.cJobs.studioTitle")}</h2>
            <p className={w.mutedText}>{t("m6.cJobs.studioDesc")}</p>
          </div>
          <div className={w.flexRowSm}>
            <Link to={paths.company.criteria} className={w.btnEmerald}>
              {t("m6.cJobs.openStudio")}
              <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>
        </section>

        <section className={`${w.card} ${w.stackMd}`}>
          <div className={w.rowBetween}>
            <h2 className={w.sectionTitleMd}>{t("m6.cJobs.pipelineStage")}</h2>
            <Link to={paths.company.candidatesList} className={w.accentLink}>
              {t("m6.cJobs.reviewApplicants")}
            </Link>
          </div>
          <div className={w.stackSm}>
            {[
              {
                label: t("appStatus.submitted"),
                count: stageCounts.submitted,
                color: "var(--ds-blue)",
              },
              {
                label: t("appStatus.reviewing"),
                count: stageCounts.reviewing,
                color: "var(--ds-amber-dot)",
              },
              {
                label: t("appStatus.interview"),
                count: stageCounts.interview,
                color: "var(--ds-emerald)",
              },
              {
                label: t("appStatus.on_hold"),
                count: stageCounts.on_hold,
                color: "var(--ds-muted)",
              },
              {
                label: t("appStatus.passed"),
                count: stageCounts.passed,
                color: "var(--ds-match-from)",
              },
              {
                label: t("appStatus.rejected"),
                count: stageCounts.rejected,
                color: "var(--color-danger)",
              },
            ].map((row) => (
              <div key={row.label} className={w.stageBarRow}>
                <span>{row.label}</span>
                <div className={w.stageBarTrack}>
                  <div
                    className={w.stageBarFill}
                    style={{
                      width: `${Math.round((row.count / stageTotal) * 100)}%`,
                      background: row.color,
                    }}
                  />
                </div>
                <strong className={w.stageBarNum}>{row.count}</strong>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Open roles section */}
      <section className={w.stackMd}>
        <div className={w.head}>
          <div className={w.flexRow}>
            <h2 className={w.sectionTitleLg}>{t("m6.cJobs.rolesHeading")}</h2>
            <span className={w.pillMetaGray}>{filteredJobs.length}</span>
          </div>
          <div className={w.chipRow}>
            {(["all", "published", "draft", "closed"] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={
                  statusFilter === st
                    ? `${w.btnInk} ${w.btnSm}`
                    : `${w.btnOutline} ${w.btnSm}`
                }
                onClick={() => setStatusFilter(st)}
              >
                {st === "all" ? t("m6.cJobs.filterAll") : t(`jobStatus.${st}`)}
              </button>
            ))}
            <Link
              to={paths.company.jobNew}
              className={`${w.btnEmerald} ${w.btnSm}`}
            >
              <PlusIcon width={14} height={14} />
              {t("m6.cJobs.createJob")}
            </Link>
          </div>
        </div>

        {filteredJobs.length === 0 ? (
          <Empty
            title={t("m6.cJobs.emptyTitle")}
            body={t("m6.cJobs.emptyBody")}
            action={
              <Link to={paths.company.jobNew} className={w.btnInk}>
                <PlusIcon width={15} height={15} /> {t("m6.cJobs.createJob")}
              </Link>
            }
          />
        ) : (
          <div className={w.roleGridBalanced}>
            {filteredJobs.map((job) => (
              <RoleCard key={job.id} job={job} />
            ))}
          </div>
        )}
      </section>

      {/* Applications trend SVG + Recent activity */}
      <div className={w.autoGridLg}>
        <ApplicationsChart weeklyCounts={weeklyCounts} />

        <section className={`${w.card} ${w.stackMd}`}>
          <div className={w.rowBetween}>
            <h2 className={w.sectionTitleMd}>{t("m6.cJobs.recentActivity")}</h2>
            <Link to={paths.company.candidatesList} className={w.accentLink}>
              {t("m6.cJobs.aiRankings")}
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className={w.mutedText}>{t("m6.cJobs.noActivity")}</p>
          ) : (
            <ul className={w.activityList}>
              {recent.map((item) => (
                <li key={item.application_id} className={w.activityItem}>
                  <div className={w.flexRow}>
                    <InitialsAvatar name={item.name} size={32} />
                    <div className={w.minW0}>
                      <Link
                        to={`${generatePath(paths.company.applicants, { jobId: String(item.job_id) })}?selected=${item.application_id}`}
                        className={w.activityLink}
                      >
                        {item.name}
                      </Link>
                      <div className={w.activitySub}>
                        {t("m6.cJobs.appliedTo", {
                          title: item.job_title,
                          date: formatDate(item.applied_at),
                        })}
                      </div>
                    </div>
                  </div>
                  <div className={w.activityMeta}>
                    <StatusPill tone={APP_TONE[item.status]}>
                      {t(`appStatus.${item.status}`)}
                    </StatusPill>
                    {item.fit !== null && (
                      <ScoreRing
                        score={item.fit}
                        size={34}
                        stroke={3}
                        unit=""
                        colorMode="emerald"
                      />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer className={w.dashFootnote}>
        <AiNotice notice={overview.notice} />
      </footer>
    </div>
  );
}

function RoleCard({ job }: { job: CompanyJobSummary }) {
  const count = job.applicant_count;
  const isPublished = job.status === "published";
  const isClosed = job.status === "closed";
  const applicantsUrl = generatePath(paths.company.applicants, {
    jobId: String(job.id),
  });
  const editUrl = generatePath(paths.company.jobEdit, {
    jobId: String(job.id),
  });

  return (
    <article
      className={w.roleCard}
      style={isClosed ? { opacity: 0.84 } : undefined}
    >
      <div className={w.stackSm}>
        <div className={w.rowBetween}>
          <StatusPill tone={JOB_TONE[job.status]}>
            {t(`jobStatus.${job.status}`)}
          </StatusPill>
          <span className={w.mutedCaption} style={{ margin: 0 }}>
            {t("m6.apl.criteriaCount", { n: job.criteria_count })} ·{" "}
            {deadlineLabel(job)}
          </span>
        </div>
        <h3 className={w.sectionTitleMd}>{job.title}</h3>
        <div
          className={w.flexRowSm}
          style={{ fontSize: 12.5, color: "var(--ds-ink-2)" }}
        >
          <span className={w.flexRowSm}>
            <MapPinIcon width={13} height={13} />{" "}
            {job.location || t("m6.dash.anywhere")}
          </span>
          <span className={w.flexRowSm}>
            <ClockIcon width={13} height={13} />{" "}
            {employmentLabel(job.employment_type)}
          </span>
          <span>{experienceLabel(job.min_experience_years)}</span>
        </div>
      </div>

      <div className={w.cardFoot}>
        <span
          className={isPublished && count > 0 ? w.pillMetaTag : w.pillMetaGray}
          style={{ fontSize: 12.5 }}
        >
          <UsersIcon width={13} height={13} style={{ marginRight: 5 }} />
          {job.status === "draft"
            ? t("m6.cJobs.draftStatus")
            : count === 1
              ? t("m6.cJobs.applicantCountOne")
              : t("m6.cJobs.applicantCount", { n: count })}
        </span>
        <div className={w.flexRowSm}>
          <Link to={editUrl} className={`${w.btnOutline} ${w.btnSm}`}>
            {job.status === "draft"
              ? t("m6.cJobs.editDraft")
              : t("m6.cJobs.criteriaBtn")}
          </Link>
          {job.status !== "draft" && (
            <Link
              to={applicantsUrl}
              className={`${isPublished ? w.btnEmerald : w.btnOutline} ${w.btnSm}`}
            >
              {t("m6.cJobs.applicantsBtn")}{" "}
              <ArrowRightIcon width={13} height={13} />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function ApplicationsChart({
  weeklyCounts,
}: {
  weeklyCounts: WeeklyApplicationBucket[];
}) {
  const buckets = weeklyCounts.map((b) => {
    const dt = new Date(`${b.start_date}T00:00:00`);
    const label = Number.isNaN(dt.getTime())
      ? b.start_date
      : dt.toLocaleDateString(getLocaleTag(), { month: "short", day: "numeric" });
    return { label, count: b.count };
  });

  const maxCount = Math.max(4, ...buckets.map((b) => b.count));
  const width = 440;
  const height = 186;
  const padL = 22;
  const padR = 14;
  const padTop = 24;
  const padBottom = 20;
  const plotW = width - padL - padR;
  const plotH = height - padTop - padBottom;
  const stepX = buckets.length > 1 ? plotW / (buckets.length - 1) : 0;

  const thisWeek = buckets[buckets.length - 1]?.count ?? 0;
  const sixWeekTotal = buckets.reduce((sum, b) => sum + b.count, 0);
  const weeklyAvg =
    buckets.length > 0 ? (sixWeekTotal / buckets.length).toFixed(1) : "0.0";

  const points = buckets.map((b, i) => {
    const x = padL + i * stepX;
    const y = height - padBottom - (b.count / maxCount) * plotH;
    return { x, y, ...b };
  });
  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");
  const area =
    points.length > 0
      ? `M ${points[0].x},${height - padBottom} L ${points.map((p) => `${p.x},${p.y}`).join(" L ")} L ${points[points.length - 1].x},${height - padBottom} Z`
      : "";

  return (
    <section className={w.chartCard}>
      <div className={w.rowBetween}>
        <div className={w.flexRow}>
          <TrendingUpIcon width={16} height={16} />
          <h2 className={w.sectionTitleMd}>{t("m6.cJobs.weeklyTitle")}</h2>
        </div>
        <span
          className={w.flexRowSm}
          style={{ fontSize: 12, color: "var(--ds-muted)" }}
        >
          <CalendarIcon width={13} height={13} /> {t("m6.cJobs.last6Weeks")}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: "100%",
          height: "auto",
          display: "block",
          overflow: "visible",
        }}
        role="img"
        aria-label={t("m6.cJobs.weeklyTitle")}
      >
        <defs>
          <linearGradient id="m6AppsGrad" x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0%"
              stopColor="var(--ds-emerald)"
              stopOpacity="0.28"
            />
            <stop
              offset="100%"
              stopColor="var(--ds-emerald)"
              stopOpacity="0.02"
            />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((ratio) => {
          const y = height - padBottom - ratio * plotH;
          const tickVal = Math.round(maxCount * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--color-line-soft)"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--ds-muted)"
              >
                {tickVal}
              </text>
            </g>
          );
        })}
        {area && <path d={area} fill="url(#m6AppsGrad)" />}
        {polyline && (
          <polyline
            fill="none"
            stroke="var(--ds-emerald)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {points.map((p) => (
          <g key={p.label}>
            <circle
              cx={p.x}
              cy={p.y}
              r="4"
              fill="var(--ds-match-from)"
              stroke="var(--ds-surface)"
              strokeWidth="1.5"
            />
            {p.count > 0 && (
              <text
                x={p.x}
                y={p.y - 9}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="var(--ds-ink)"
              >
                {p.count}
              </text>
            )}
            <text
              x={p.x}
              y={height - 3}
              textAnchor="middle"
              fontSize="10"
              fill="var(--ds-muted)"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>

      <div className={w.chartStats}>
        <div>
          <div className={w.chartStatLabel}>{t("m6.cJobs.thisWeek")}</div>
          <div className={w.chartStatVal}>{thisWeek}</div>
        </div>
        <div>
          <div className={w.chartStatLabel}>{t("m6.cJobs.sixWeekTotal")}</div>
          <div className={w.chartStatVal}>{sixWeekTotal}</div>
        </div>
        <div>
          <div className={w.chartStatLabel}>{t("m6.cJobs.weeklyAvg")}</div>
          <div className={w.chartStatVal}>{weeklyAvg}</div>
        </div>
      </div>
    </section>
  );
}
