import { errorText } from '@/api/errors';
import { ShieldLockIcon } from '@/components/common/icons';
import { cx, PageHead } from '@/components/common/Page';
import { InlineError } from '@/components/common/States';
import ui from '@/components/common/ui.module.css';
import { UnsavedGuard } from '@/components/common/UnsavedGuard';
import JobHeader from '@/components/company/JobHeader';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import type { CriteriaSetOut } from '@/types/criteria';
import type { JobOut } from '@/types/job';
import { ActionBar } from './ActionBar';
import { CriteriaStep } from './CriteriaStep';
import { DetailsStep } from './DetailsStep';
import css from './JobEditor.module.css';
import type { StudioBarProps } from './model';
import { TwoWayPreview } from './Preview';
import { StudioBar } from './StudioBar';
import { useJobEditor } from './useJobEditor';

/** The job editor: a new job, a draft, or a published / closed job (what may change follows the status). */
export function Editor({
  initial,
  inStudio = false,
  studioBar,
}: {
  initial: { job: JobOut; criteria: CriteriaSetOut } | null;
  inStudio?: boolean;
  studioBar?: StudioBarProps;
}) {
  const ed = useJobEditor(initial, inStudio);
  const { job, rows, total, step, closed, basicsLocked, confirm, pageError, focus, formRef, importanceOf } = ed;

  return (
    <div className={w.page}>
      <UnsavedGuard when={ed.dirty} leaving={ed.leaving} />
      {!inStudio &&
        (job ? (
          <JobHeader job={job} />
        ) : (
          // The top bar already names the page
          <PageHead back={{ to: paths.company.jobs, label: t('jobTabs.back') }} />
        ))}

      <StudioBar ed={ed} studioBar={studioBar} />

      <div className={s.editor}>
        <div className={cx(ui.stack, css.form)} ref={formRef}>
          {basicsLocked && (
            // After Close job the confirm's trigger is gone: focus lands here
            <p ref={focus.fallbackRef} tabIndex={-1} className={s.lockBanner}>
              <ShieldLockIcon width={16} height={16} />
              <span>{closed ? t('editor.closed') : t('editor.lockedHint')}</span>
            </p>
          )}

          {step === 'details' && <DetailsStep ed={ed} />}
          {step === 'criteria' && <CriteriaStep ed={ed} />}

          {pageError != null && <InlineError>{errorText(pageError)}</InlineError>}

          {!closed && (step === 'details' || confirm !== null) && <ActionBar ed={ed} />}
        </div>

        <TwoWayPreview rows={rows} total={total} importance={importanceOf} />
      </div>
    </div>
  );
}
