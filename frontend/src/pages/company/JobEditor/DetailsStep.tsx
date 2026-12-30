import { AiMark } from '@/components/common/Ai';
import { ArrowRightIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { LOCALE_META, SUPPORTED_LOCALES, type Locale } from '@/components/common/locale';
import ui from '@/components/common/ui.module.css';
import JdDraftPanel from '@/components/company/JdDraftPanel';
import SourceImportPanel from '@/components/company/SourceImportPanel';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import { EMPLOYMENT_TYPES, type EmploymentType } from '@/types/job';
import { Field } from './Field';
import css from './JobEditor.module.css';
import type { JobEditorState } from './useJobEditor';

/** Step 1: basics, the JD (with the AI draft) and the import of criteria from a source text. */
export function DetailsStep({ ed }: { ed: JobEditorState }) {
  const {
    job,
    form,
    fieldErrors,
    setNotice,
    busy,
    setStep,
    closed,
    basicsLocked,
    draftOpen,
    setDraftOpen,
    setAnalysis,
    descriptionRef,
    setField,
    ensureSaved,
  } = ed;
  return (
    <>
      <section className={w.card} aria-labelledby="basics-title">
        <h2 id="basics-title" className={cx(ui.panelTitle, css.basicsTitle)}>
          {t('editor.basics')}
        </h2>
        <div className={s.grid3}>
          <Field label={t('editor.titleLabel')} error={fieldErrors.title} className={s.span2}>
            <input
              className={ui.input}
              value={form.title}
              maxLength={200}
              readOnly={basicsLocked}
              // A locked field shows what it holds, never an instruction it cannot follow
              placeholder={basicsLocked ? undefined : t('editor.titlePlaceholder')}
              onChange={(e) => setField('title', e.target.value)}
            />
          </Field>
          <Field label={t('editor.employment')}>
            <select
              className={ui.select}
              value={form.employment_type}
              disabled={basicsLocked}
              onChange={(e) => setField('employment_type', e.target.value as EmploymentType)}
            >
              {EMPLOYMENT_TYPES.map((x) => (
                <option key={x} value={x}>
                  {t(`employment.${x}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={t('editor.minExperience')}
            hint={t('editor.minExperienceHint')}
            noteId="min-experience-gate"
            error={fieldErrors.min_experience_years}
          >
            <input
              className={ui.input}
              type="number"
              min={0}
              max={30}
              value={form.min_experience_years}
              readOnly={basicsLocked}
              onChange={(e) => setField('min_experience_years', e.target.value)}
            />
          </Field>
          <Field label={t('editor.location')} error={fieldErrors.location}>
            <input
              className={ui.input}
              value={form.location}
              maxLength={100}
              readOnly={closed}
              onChange={(e) => setField('location', e.target.value)}
            />
          </Field>
          <Field label={t('editor.deadline')} hint={t('editor.deadlineHint')} error={fieldErrors.deadline}>
            <input
              className={ui.input}
              type="date"
              value={form.deadline}
              readOnly={closed}
              onChange={(e) => setField('deadline', e.target.value)}
            />
          </Field>
          {/* The required criteria gate (D50): how the minimum is used in AI recommendations. Full width: too long for one column */}
          <p id="min-experience-gate" className={cx(ui.hint, s.spanAll, css.gateNote)}>
            {t('editor.minExperienceGate')}
          </p>
          <Field label={t('editor.salary')} hint={t('editor.salaryHint')} error={fieldErrors.salary_note} className={s.span2}>
            <input
              className={ui.input}
              value={form.salary_note}
              maxLength={100}
              readOnly={closed}
              onChange={(e) => setField('salary_note', e.target.value)}
            />
          </Field>
          <Field label={t('editor.language')} hint={t('editor.languageHint')}>
            <select
              className={ui.select}
              value={form.language}
              disabled={basicsLocked}
              onChange={(e) => setField('language', e.target.value as Locale)}
            >
              {SUPPORTED_LOCALES.map((x) => (
                <option key={x} value={x} lang={x}>
                  {LOCALE_META[x].nativeLabel}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      <section className={w.card} aria-labelledby="jd-title">
        <div className={s.sectionHead}>
          <h2 id="jd-title" className={ui.panelTitle}>
            {t('editor.jd')}
          </h2>
          {!basicsLocked && !draftOpen && (
            <button
              type="button"
              className={cx(ui.btn, ui.secondary, ui.small)}
              disabled={busy !== null}
              onClick={async () => (job ? setDraftOpen(true) : ensureSaved('draft'))}
            >
              <AiMark />
              {t('editor.aiDraft')}
            </button>
          )}
        </div>
        <Field label={t('editor.jd')} hideLabel error={fieldErrors.description}>
          <textarea
            ref={descriptionRef}
            className={ui.textarea}
            rows={11}
            maxLength={10000}
            value={form.description}
            readOnly={basicsLocked}
            placeholder={basicsLocked ? undefined : t('editor.jdPlaceholder')}
            onChange={(e) => setField('description', e.target.value)}
          />
        </Field>
        {draftOpen && job && !basicsLocked && (
          <JdDraftPanel
            jobId={job.id}
            onClose={() => setDraftOpen(false)}
            onApply={(text) => {
              setField('description', text);
              setDraftOpen(false);
              setNotice('editor.draft.applied');
              descriptionRef.current?.focus();
            }}
          />
        )}
      </section>

      {!basicsLocked && (
        <SourceImportPanel
          title={form.title}
          minExperienceYears={form.min_experience_years}
          onSuggested={(res) => {
            setAnalysis(res);
            setStep('criteria');
          }}
        />
      )}

      <div className={w.stepFoot}>
        <span />
        <button type="button" className={w.btnOutline} onClick={() => setStep('criteria')}>
          {t('m6.editor.nextStep')}
          <ArrowRightIcon width={15} height={15} />
        </button>
      </div>
    </>
  );
}
