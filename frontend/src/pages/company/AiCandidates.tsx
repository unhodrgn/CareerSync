import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { designStyles, SegmentedTabPill } from '@/components/common/DesignBlocks';
import { Empty, ErrorPanel, Loading } from '@/components/common/States';
import { onTabListKey } from '@/components/common/tabKeys';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import { SentOffersBoard } from './SentOffers';
import { TalentBoard } from './Talent';

/**
 * Recruiter · Talent Pool (Hướng 1 unified workspace): Discover anonymous opted-in talent (D19)
 * and track Sent offers (D20) in one cohesive two-tab workspace.
 */
export default function AiCandidates({ initialTab }: { initialTab?: 'discover' | 'offers' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const isOffersRoute = location.pathname === paths.company.offers;
  const tabParam = params.get('tab');
  const [localTab, setLocalTab] = useState<'discover' | 'offers'>(
    initialTab ?? (isOffersRoute || tabParam === 'offers' ? 'offers' : 'discover'),
  );
  const activeTab = isOffersRoute ? 'offers' : tabParam === 'offers' ? 'offers' : localTab;

  const initialJobId = Number(params.get('jobId')) || null;
  const jobs = useApi(() => api.myJobs(), [], { cacheKey: 'myJobs' });
  const [selectedJobId, setSelectedJobId] = useState<number | null>(initialJobId);

  const publishedJobs = useMemo(
    () => (jobs.state.status === 'ok' ? jobs.state.data.filter((j) => j.status === 'published') : []),
    [jobs.state],
  );
  const activeTalentJobId = publishedJobs.some((j) => j.id === selectedJobId) ? selectedJobId : (publishedJobs[0]?.id ?? null);

  const onChangeJob = (nextId: number) => {
    setSelectedJobId(nextId);
    const next = new URLSearchParams(params);
    next.set('jobId', String(nextId));
    setParams(next, { replace: true });
  };

  const switchTab = (nextTab: 'discover' | 'offers') => {
    setLocalTab(nextTab);
    const next = new URLSearchParams(params);
    if (nextTab === 'offers') next.set('tab', 'offers');
    else next.delete('tab');
    if (isOffersRoute && nextTab === 'discover') {
      const qs = next.toString();
      navigate(qs ? `${paths.company.candidates}?${qs}` : paths.company.candidates, { replace: true });
      return;
    }
    setParams(next, { replace: true });
  };

  return (
    <div className={w.page}>
      <div className={w.rowBetween}>
        <div className={designStyles.segmented} role="tablist" onKeyDown={onTabListKey} aria-label={t('m6.talentPool.title')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'discover'}
            tabIndex={activeTab === 'discover' ? 0 : -1}
            className={designStyles.segBtn}
            data-active={activeTab === 'discover'}
            onClick={() => switchTab('discover')}
          >
            {activeTab === 'discover' && <SegmentedTabPill layoutId="talent-pool-tabs" />}
            <span className={designStyles.segLabel}>{t('m6.talentPool.tabDiscover')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'offers'}
            tabIndex={activeTab === 'offers' ? 0 : -1}
            className={designStyles.segBtn}
            data-active={activeTab === 'offers'}
            onClick={() => switchTab('offers')}
          >
            {activeTab === 'offers' && <SegmentedTabPill layoutId="talent-pool-tabs" />}
            <span className={designStyles.segLabel}>{t('m6.talentPool.tabOffers')}</span>
          </button>
        </div>

        {activeTab === 'discover' && jobs.state.status === 'ok' && publishedJobs.length > 0 && (
          <select
            className={w.talentJobSelect}
            aria-label={t('m6.talentPool.matchRole')}
            value={activeTalentJobId ?? ''}
            onChange={(e) => onChangeJob(Number(e.target.value))}
          >
            {publishedJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {activeTab === 'offers' ? (
        <SentOffersBoard />
      ) : (
        <>
          {jobs.state.status === 'loading' && <Loading rows={6} />}
          {jobs.state.status === 'error' && <ErrorPanel error={jobs.state.error} onRetry={jobs.reload} />}

          {jobs.state.status === 'ok' && (
            <div className={w.stackLg}>
              {publishedJobs.length === 0 ? (
                <Empty
                  title={t('m6.talentPool.noRoleTitle')}
                  body={t('m6.talentPool.noRoleBody')}
                  action={
                    <Link to={paths.company.jobNew} className={w.btnInk}>
                      {t('m6.cJobs.createJob')}
                    </Link>
                  }
                />
              ) : (
                activeTalentJobId !== null && <TalentBoard key={activeTalentJobId} jobId={activeTalentJobId} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
