import { useEffect, useRef, useState, type ReactNode } from 'react';
import { generatePath, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/auth/AuthContext';
import { ChevronDownIcon, SearchIcon } from '@/components/common/icons';
import { employmentLabel } from '@/components/common/Labels';
import { cx } from '@/components/common/Page';
import { Pager } from '@/components/common/Pager';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import JobCard, { JobCardList } from '@/components/seeker/JobCard';
import { PreferenceUnsetNote, preferenceStatus, ScoreNote, type PreferenceStatus } from '@/components/seeker/Match';
import s from '@/components/seeker/seeker.module.css';
import h from '@/styles/hiring.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import { EMPLOYMENT_TYPES, type EmploymentType, type JobListItem } from '@/types/job';
import type { PreferenceOut } from '@/types/preference';
import type { JobScoreList } from '@/types/recommendation';

const LIMIT = 20; // jobs per page; the filters run on the server

/** Published jobs and the existing title search, shared by the landing and discovery routes. */
export function JobDiscovery({ sidebar }: { sidebar?: ReactNode; editorial?: boolean }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const location = params.get('location') ?? '';
  const experience = params.get('experience') ?? '';
  const employment = params.get('employment') ?? '';
  const filtered = Boolean(location || experience || employment);
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const offset = (page - 1) * LIMIT;
  const [q, setQ] = useState(query);
  // The search this field last put in the URL. Any other one came from outside (the top bar, Back), so the field takes it over
  const ownQuery = useRef(query);
  useEffect(() => {
    if (query === ownQuery.current) return;
    ownQuery.current = query;
    setQ(query);
  }, [query]);

  useEffect(() => {
    const id = setTimeout(() => {
      const next = q.trim();
      if (next !== query) updateFilter('q', next);
    }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `updateFilter` is rebuilt every render from `params` and `setParams`, listed here
  }, [q, query, params, setParams]);

  function updateFilter(name: string, value: string) {
    if (name === 'q') ownQuery.current = value;
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page'); // a new filter starts from the first page
    setParams(next, { replace: true });
  }

  function reset() {
    ownQuery.current = '';
    setQ('');
    setParams({}, { replace: true });
  }

  const { state, reload } = useApi(
    () =>
      api.jobs({
        q: query || undefined,
        limit: LIMIT,
        offset,
        location: location || undefined,
        // Unknown values from a hand-edited URL are left out rather than sent
        employment_type: EMPLOYMENT_TYPES.includes(employment as EmploymentType) ? (employment as EmploymentType) : undefined,
        experience: experience === 'entry' || experience === 'experienced' ? experience : undefined,
      }),
    [query, location, experience, employment, offset, user?.id],
    { cacheKey: `jobs:${query}|${location}|${experience}|${employment}|${offset}` },
  );
  const visibleJobs = state.status === 'ok' ? state.data.items : [];
  const locations = [...new Set([location, ...(state.status === 'ok' ? state.data.locations : [])].filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'en'),
  );
  const seeker = user?.role === 'seeker';
  const scores = useListScores(state.status === 'ok' ? visibleJobs : null, seeker);
  const scoresShown = scores != null && Array.isArray(scores.items) && scores.items.length > 0;
  const prefs = useListPreferences(seeker && scoresShown, seeker, user?.id);

  return (
    <>
      <form
        className={h.floatingToolbar}
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const next = q.trim();
          if (next !== query) updateFilter('q', next);
        }}
      >
        <div className={h.floatingControls}>
          <span className={h.floatingSearch}>
            <SearchIcon width={16} height={16} aria-hidden="true" />
            <input
              type="search"
              value={q}
              maxLength={100}
              aria-label={t('jobs.search')}
              placeholder={t('jobs.searchPlaceholder')}
              onChange={(e) => setQ(e.target.value)}
            />
          </span>

          {/* Fixed width: the options arrive with the jobs and would widen the select and re-wrap the row */}
          <span className={h.floatingSelectWrap}>
            <select
              className={h.floatingSelect}
              style={{ width: 168 }}
              aria-label={t('jobs.filter.location')}
              data-active={location ? 'true' : undefined}
              value={location}
              onChange={(e) => updateFilter('location', e.target.value)}
            >
              <option value="">{t('jobs.filter.location')}</option>
              {locations.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            <ChevronDownIcon width={14} height={14} className={h.floatingChevron} aria-hidden="true" />
          </span>

          <span className={h.floatingSelectWrap}>
            <select
              className={h.floatingSelect}
              aria-label={t('jobs.filter.experience')}
              data-active={experience ? 'true' : undefined}
              value={experience}
              onChange={(e) => updateFilter('experience', e.target.value)}
            >
              <option value="">{t('jobs.filter.experience')}</option>
              <option value="entry">{t('common.newcomer')}</option>
              <option value="experienced">{t('jobs.filter.experienced')}</option>
            </select>
            <ChevronDownIcon width={14} height={14} className={h.floatingChevron} aria-hidden="true" />
          </span>

          <span className={h.floatingSelectWrap}>
            <select
              className={h.floatingSelect}
              aria-label={t('jobs.filter.employment')}
              data-active={employment ? 'true' : undefined}
              value={employment}
              onChange={(e) => updateFilter('employment', e.target.value)}
            >
              <option value="">{t('jobs.filter.employment')}</option>
              {EMPLOYMENT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {employmentLabel(value)}
                </option>
              ))}
            </select>
            <ChevronDownIcon width={14} height={14} className={h.floatingChevron} aria-hidden="true" />
          </span>

          {(filtered || query) && (
            <button type="button" className={h.floatingReset} onClick={reset}>
              {t('jobs.filter.reset')}
            </button>
          )}
        </div>

        <span className={h.floatingCount} style={{ visibility: state.status === 'ok' ? 'visible' : 'hidden' }}>
          {t('jobs.count', { n: state.status === 'ok' ? state.data.total : 0 })}
        </span>
      </form>
      <div className={sidebar ? h.discovery : undefined}>
        <div className={h.discoveryResults}>
          {state.status === 'loading' && <Loading />}
          {state.status === 'error' && <ErrorPanel error={state.error} onRetry={reload} />}
          {state.status === 'ok' && (
            <section className={h.results} aria-label={t('jobs.title')}>
              {visibleJobs.length === 0 ? (
                query || filtered ? (
                  <Empty
                    panel
                    title={filtered ? t('jobs.filter.empty') : t('jobs.noResult', { q: query })}
                    body={t('jobs.noResultHint')}
                    action={
                      <button type="button" className={cx(ui.btn, ui.secondary, ui.small)} onClick={reset}>
                        {t(filtered ? 'jobs.filter.reset' : 'jobs.clear')}
                      </button>
                    }
                  />
                ) : (
                  <Empty panel title={t('jobs.empty')} />
                )
              ) : (
                <>
                  {scores && scoresShown && prefs === 'unset' && (
                    <div className={s.resultHead}>
                      <PreferenceUnsetNote />
                    </div>
                  )}
                  <JobCards jobs={visibleJobs} scores={scores} />
                </>
              )}
              <Pager
                total={state.data.total}
                limit={LIMIT}
                offset={offset}
                onChange={(next) => {
                  updateFilter('page', next > 0 ? String(next / LIMIT + 1) : '');
                  window.scrollTo({ top: 0 });
                }}
              />
            </section>
          )}
        </div>
        {sidebar && <aside className={h.discoveryAside}>{sidebar}</aside>}
      </div>
      {scores && scoresShown && (
        <footer style={{ marginTop: 20 }}>
          <ScoreNote notice={scores.notice} />
        </footer>
      )}
    </>
  );
}

function JobCards({ jobs, scores }: { jobs: JobListItem[]; scores: JobScoreList | null }) {
  // Malformed or missing items only leave the scores out (the row checks each score itself)
  const items = Array.isArray(scores?.items) ? scores.items : [];
  const byId = new Map(items.filter((item) => item != null).map((item) => [item.job_id, item]));
  return (
    <JobCardList grid count={jobs.length} label={t('jobs.title')}>
      {jobs.map((job) => (
        <JobCard key={job.id} to={generatePath(paths.jobDetail, { jobId: String(job.id) })} job={job} browse scores={byId.get(job.id)} />
      ))}
    </JobCardList>
  );
}

/**
 * Scores of the listed jobs for a seeker, read from evaluations that already exist (D43). Most jobs have none; a
 * failed request only leaves the scores out.
 */
/**
 * The seeker's preferences, asked for once — the first time scores are shown, not again on each search — so the
 * list can say when the scores count an unset preference score as 100 (D15, D46). Never for guests or companies;
 * `null` until asked. Loading and failure come back as `loading` / `unknown`, which show no note.
 */
function useListPreferences(scoresShown: boolean, seeker: boolean, userId: number | undefined): PreferenceStatus | null {
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (scoresShown) setWanted(true);
  }, [scoresShown]);
  const ask = wanted && seeker;
  const { state } = useApi<PreferenceOut | null>(() => (ask ? api.myPreferences() : Promise.resolve(null)), [ask, userId]);
  if (!ask) return null;
  return state.status === 'ok' && state.data === null ? 'loading' : preferenceStatus(state);
}

function useListScores(jobs: JobListItem[] | null, seeker: boolean): JobScoreList | null {
  const ids = jobs?.map((job) => job.id) ?? [];
  const key = ids.join(',');
  const { state } = useApi(() => (seeker && ids.length > 0 ? api.recommendationMatches(ids) : Promise.resolve(null)), [key, seeker]);
  return seeker && state.status === 'ok' ? state.data : null;
}
