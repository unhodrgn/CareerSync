import { useAuth } from '@/auth/AuthContext';
import { cx, PageHead } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';
import h from '@/styles/hiring.module.css';
import { t } from '@/i18n';
import { JobDiscovery } from './JobList';

export default function BrowseJobs() {
  const { user } = useAuth();
  return (
    <div className={cx(ui.page, h.page)}>
      {/* Signed-in users already see this title in the app header */}
      {!user && <PageHead title={t('jobs.title')} />}
      <JobDiscovery editorial />
    </div>
  );
}
