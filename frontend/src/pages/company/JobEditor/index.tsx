import { useEffect, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { useApi } from '@/api/useApi';
import { PageHead } from '@/components/common/Page';
import { ErrorPanel, Loading } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import { useDocumentTitle } from '@/routes/title';
import w from '@/styles/workspace.module.css';
import type { CriteriaSetOut } from '@/types/criteria';
import type { JobOut } from '@/types/job';
import { Editor } from './Editor';
import type { StudioBarProps } from './model';

/** Job editor for /company/criteria, /company/jobs/new, and /company/jobs/:jobId/edit; remounts per job. */
export default function JobEditor() {
  const { jobId } = useParams();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const isStudio = location.pathname === paths.company.criteria && !jobId;
  const jobs = useApi(() => (isStudio ? api.myJobs() : Promise.resolve(null)), [isStudio]);

  if (isStudio) {
    if (jobs.state.status === 'loading') {
      return (
        <div className={w.page}>
          <Loading rows={6} />
        </div>
      );
    }
    if (jobs.state.status === 'error') {
      return (
        <div className={w.page}>
          <ErrorPanel error={jobs.state.error} onRetry={jobs.reload} />
        </div>
      );
    }
    const items = jobs.state.data ?? [];
    const paramId = Number(params.get('jobId')) || null;
    const selectedId = items.some((j) => j.id === paramId) ? paramId : (items[0]?.id ?? null);
    return (
      <Loader
        key={selectedId ?? 'new'}
        jobId={selectedId}
        inStudio
        studioBar={{
          items,
          selectedId,
          onSelect: (nextId) => setParams({ jobId: String(nextId) }, { replace: true }),
        }}
      />
    );
  }

  return <Loader key={jobId ?? 'new'} jobId={jobId ? Number(jobId) : null} />;
}

function Loader({ jobId, inStudio = false, studioBar }: { jobId: number | null; inStudio?: boolean; studioBar?: StudioBarProps }) {
  const [state, setState] = useState<{ job: JobOut; criteria: CriteriaSetOut } | 'new' | 'loading' | { error: unknown }>(
    jobId == null ? 'new' : 'loading',
  );
  const [round, setRound] = useState(0);
  // An existing job names the tab (Backend developer – Edit job – CareerSync); a new one keeps New job
  useDocumentTitle(typeof state === 'object' && 'job' in state ? state.job.title : null);
  useEffect(() => {
    if (jobId == null) return;
    let current = true;
    setState('loading');
    Promise.all([api.job(jobId), api.ownCriteria(jobId)]).then(
      ([job, criteria]) => current && setState({ job, criteria }),
      (error: unknown) => current && setState({ error }),
    );
    return () => {
      current = false;
    };
  }, [jobId, round]);

  if (state === 'loading') {
    return (
      <div className={ui.page}>
        <Loading rows={8} />
      </div>
    );
  }
  if (typeof state === 'object' && 'error' in state) {
    return (
      <div className={ui.page}>
        <PageHead title={t('page.company.jobEditor.title')} back={{ to: paths.company.jobs, label: t('jobTabs.back') }} />
        <ErrorPanel error={state.error} onRetry={() => setRound((r) => r + 1)} />
      </div>
    );
  }
  return <Editor initial={state === 'new' ? null : state} inStudio={inStudio} studioBar={studioBar} />;
}
