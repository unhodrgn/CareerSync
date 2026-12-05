import { cloneElement, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement, type RefObject } from 'react';
import { generatePath, Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError, api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { AlertIcon, ArrowRightIcon, CheckIcon, ChevronLeftIcon, PlusIcon, ShieldLockIcon, TrashIcon } from '@/components/common/icons';
import { CategoryTag, ImportanceTag } from '@/components/common/Labels';
import { cx, PageHead } from '@/components/common/Page';
import { ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import { AiBusy, AiMark } from '@/components/common/Ai';
import CriteriaSuggestions from '@/components/company/CriteriaSuggestions';
import SourceImportPanel from '@/components/company/SourceImportPanel';
import JdDraftPanel from '@/components/company/JdDraftPanel';
import JobHeader from '@/components/company/JobHeader';
import s from '@/components/company/company.module.css';
import { t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import { useDocumentTitle } from '@/routes/title';
import w from '@/styles/workspace.module.css';
import { CATEGORIES, type Category, type CriteriaSetOut, type GuardrailHit, type Importance } from '@/types/criteria';
import { EMPLOYMENT_TYPES, type EmploymentType, type CriteriaPreviewOut, type JobCreate, type JobListItem, type JobOut } from '@/types/job';

const MAX_CRITERIA = 10;
const WEIGHT_TOTAL = 100;
// After publish only these job fields may change (backend EDITABLE_AFTER_PUBLISH)
const EDITABLE_AFTER_PUBLISH: (keyof JobCreate)[] = ['deadline', 'location', 'salary_note'];

interface Form {
  title: string;
  employment_type: EmploymentType;
  min_experience_years: string;
  location: string;
  salary_note: string;
  deadline: string;
  description: string;
}

interface Row {
  key: number;
  id?: number;
  name: string;
  description: string;
  category: Category;
  weight: string;
}

/** What the new-job page hands to the edit page after creating the job (the route changes, the page remounts). */
interface Handoff {
  rows?: Row[];
  criteriaError?: unknown;
  saved?: boolean;
  /** What the recruiter asked for on the new-job page, to finish once the job exists. */
  then?: 'draft' | 'analyze' | 'publish';
}

let nextKey = 1;
const blankForm: Form = {
  title: '',
  employment_type: 'full_time',
  min_experience_years: '',
  location: '',
  salary_note: '',
  deadline: '',
  description: '',
};

const formOf = (job: JobOut): Form => ({
  title: job.title,
  employment_type: job.employment_type,
  min_experience_years: job.min_experience_years == null ? '' : String(job.min_experience_years),
  location: job.location,
  salary_note: job.salary_note,
  deadline: job.deadline ?? '',
  description: job.description,
});

const rowsOf = (set: CriteriaSetOut): Row[] =>
  set.items.map((c) => ({
    key: nextKey++,
    id: c.id,
    name: c.name,
    description: c.description,
    category: c.category,
    weight: String(c.weight),
  }));

const bodyOf = (f: Form): JobCreate => ({
  title: f.title.trim(),
  description: f.description,
  employment_type: f.employment_type,
  min_experience_years: f.min_experience_years === '' ? null : Number(f.min_experience_years),
  location: f.location.trim(),
  salary_note: f.salary_note.trim(),
  deadline: f.deadline || null,
});

const sameRows = (a: Row[], b: Row[]) =>
  JSON.stringify(a.map(({ key: _k, ...r }) => r)) === JSON.stringify(b.map(({ key: _k, ...r }) => r));

const SEGMENT_COLORS = ['#19c38d', '#093126', '#2563eb', '#d97706', '#0ea5e9', '#8b5cf6', '#ec4899', '#14b8a6', '#f59e0b', '#64748b'];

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

interface StudioBarProps {
  items: JobListItem[];
  selectedId: number | null;
  onSelect: (id: number) => void;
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

function Editor({
  initial,
  inStudio = false,
  studioBar,
}: {
  initial: { job: JobOut; criteria: CriteriaSetOut } | null;
  inStudio?: boolean;
  studioBar?: StudioBarProps;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const handoff = (location.state as { handoff?: Handoff } | null)?.handoff;

  const [job, setJob] = useState<JobOut | null>(initial?.job ?? null);
  const [savedForm, setSavedForm] = useState<Form>(initial ? formOf(initial.job) : blankForm);
  const [form, setForm] = useState<Form>(savedForm);
  const [savedCriteria, setSavedCriteria] = useState<CriteriaSetOut | null>(initial?.criteria ?? null);
  const [savedRows, setSavedRows] = useState<Row[]>(() => (initial ? rowsOf(initial.criteria) : []));
  const [rows, setRows] = useState<Row[]>(() => handoff?.rows ?? savedRows);

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [hits, setHits] = useState<Record<number, GuardrailHit[]>>({});
  const [totalError, setTotalError] = useState(false);
  const [pageError, setPageError] = useState<unknown>(handoff?.criteriaError ?? null);
  const [notice, setNotice] = useState<MessageKey | null>(handoff?.saved ? 'editor.saved' : null);
  const [busy, setBusy] = useState<'save' | 'publish' | 'close' | 'delete' | 'analyze' | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  // The confirm last opened: its trigger gets focus back when the confirm closes (useConfirmFocus has one trigger)
  const [lastConfirm, setLastConfirm] = useState<Confirm | null>(null);
  // Where focus goes once a publish attempt has finished (applied when the action bar is no longer busy)
  const [publishOutcome, setPublishOutcome] = useState<'success' | 'error' | null>(null);
  const successRef = useRef<HTMLSpanElement>(null);
  const publishButtonRef = useRef<HTMLButtonElement | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  // A new job's first save moves to its own page and publishes there: not a failure
  const handedOff = useRef(false);
  const [draftOpen, setDraftOpen] = useState(handoff?.then === 'draft');
  const [analysis, setAnalysis] = useState<CriteriaPreviewOut | null>(null);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLParagraphElement>(confirm !== null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  // The latest rows, for answers that arrive after the user typed on (live guardrail check)
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const status = job?.status ?? 'draft';
  const closed = status === 'closed';
  const published = status === 'published';
  // Basics, JD and criteria content are fixed once applicants are scored against them
  const basicsLocked = published || closed;
  // 2-step progressive flow: drafts start on Step 1 (details & JD), studio / published jobs start on Step 2 (criteria & weights)
  const [step, setStep] = useState<'details' | 'criteria'>(() =>
    handoff?.criteriaError || handoff?.then === 'analyze' || inStudio || published ? 'criteria' : 'details',
  );
  const dirty = JSON.stringify(form) !== JSON.stringify(savedForm) || !sameRows(rows, savedRows);
  const analyzed = useAnalyzedApplicants(published ? job : null);
  // A saved weight that now differs, matched by criterion id (order never counts). Fit is computed from the stored
  // per-criterion scores and the current weights when it is read, so saving new weights re-ranks analyzed applicants
  // at once and changes seekers' match scores; the per-criterion scores stay
  const weightsChanged =
    published && rows.some((r) => r.id != null && savedRows.some((o) => o.id === r.id && Number(o.weight) !== Number(r.weight)));
  // Warn and confirm unless the applications request confirmed that no applicant has a Fit; loading or a failed
  // request is never read as zero
  const reweighRisk = weightsChanged && analyzed !== 0;
  const total = rows.reduce((sum, r) => sum + (Number(r.weight) || 0), 0);

  const setField = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFieldErrors((e) => ({ ...e, [k]: undefined }));
    setNotice(null);
  };
  const updateRow = (key: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setRowErrors((e) => ({ ...e, [key]: '' }));
    if ('name' in patch || 'description' in patch) setHits((h) => ({ ...h, [key]: [] }));
    setTotalError(false);
    setNotice(null);
  };
  const addRow = (r?: Partial<Row>) => {
    if (rows.length >= MAX_CRITERIA) return;
    setRows((rs) => [...rs, { key: nextKey++, name: '', description: '', category: 'skill', weight: '', ...r }]);
    setNotice(null);
  };
  /** Add unique suggestions and normalize all in-editor weights to 100, retaining the recruiter's ability to edit. */
  const addAll = (suggestions: { name: string; description: string; category: string; weight: number }[]) => {
    setRows((old) => {
      const seen = new Set(old.map((r) => r.name.trim().toLowerCase()));
      const fresh = suggestions
        .filter((s) => {
          const name = s.name.trim().toLowerCase();
          if (!name || seen.has(name)) return false;
          seen.add(name);
          return true;
        })
        .slice(0, MAX_CRITERIA - old.length)
        .map((s) => ({
          key: nextKey++,
          name: s.name,
          description: s.description,
          category: (CATEGORIES.includes(s.category as Category) ? s.category : 'other') as Category,
          weight: String(s.weight),
        }));
      if (fresh.length === 0) return old;
      const combined = [...old, ...fresh];
      const raw = combined.map((r) => Math.max(1, Number(r.weight) || 1));
      const total = raw.reduce((a, b) => a + b, 0);
      const exact = raw.map((v) => (v / total) * (WEIGHT_TOTAL - combined.length));
      const units = exact.map(Math.floor);
      const remain = WEIGHT_TOTAL - combined.length - units.reduce((a, b) => a + b, 0);
      const order = exact.map((v, i) => ({ i, rem: v - units[i] })).sort((a, b) => b.rem - a.rem || a.i - b.i);
      for (let j = 0; j < remain; j++) units[order[j].i] += 1;
      return combined.map((r, i) => ({ ...r, weight: String(1 + units[i]) }));
    });
    setTotalError(false);
    setNotice(null);
  };
  const removeRow = (key: number) => (setRows((rs) => rs.filter((r) => r.key !== key)), setNotice(null));

  const discardChanges = () => {
    setForm(savedForm);
    setRows(savedRows.map((r) => ({ ...r, key: nextKey++ })));
    setFieldErrors({});
    setRowErrors({});
    setHits({});
    setTotalError(false);
    setPageError(null);
    setNotice(null);
    setConfirm(null);
  };

  /** Proportionally scale all current row weights so they sum cleanly to 100. */
  const balanceWeights = () => {
    setRows((old) => {
      if (old.length === 0) return old;
      const raw = old.map((r) => Math.max(1, Number(r.weight) || 1));
      const sum = raw.reduce((a, b) => a + b, 0);
      const exact = raw.map((v) => (v / sum) * (WEIGHT_TOTAL - old.length));
      const units = exact.map(Math.floor);
      const remain = WEIGHT_TOTAL - old.length - units.reduce((a, b) => a + b, 0);
      const order = exact.map((v, i) => ({ i, rem: v - units[i] })).sort((a, b) => b.rem - a.rem || a.i - b.i);
      for (let j = 0; j < remain; j++) units[order[j].i] += 1;
      return old.map((r, i) => ({ ...r, weight: String(1 + units[i]) }));
    });
    setTotalError(false);
    setNotice(null);
  };

  // Live legal-guardrail check when a criterion's field loses focus (saves nothing; the save checks again)
  const checkRow = async (row: Row) => {
    if (!row.name.trim() || basicsLocked) return;
    try {
      const res = await api.checkCriterion(row.name.trim(), row.description.trim());
      const now = rowsRef.current.find((r) => r.key === row.key);
      // Typed on meanwhile: this answer is for older text
      if (now && now.name === row.name && now.description === row.description) setHits((h) => ({ ...h, [row.key]: res.hits }));
    } catch {
      // The save checks again; a failed live check is not worth an error here
    }
  };

  /** Client checks that mirror PUT /criteria, so most errors show before the request. */
  const validateRows = (): boolean => {
    if (rows.length === 0) {
      if (savedRows.length > 0) {
        setPageError(t('error.criteriaCount'));
        setStep('criteria');
        return false;
      }
      return true;
    }
    const errs: Record<number, string> = {};
    for (const r of rows) {
      const w = Number(r.weight);
      if (!r.name.trim()) errs[r.key] = t('editor.nameRequired');
      else if (!Number.isInteger(w) || w < 1 || w > 100) errs[r.key] = t('editor.weightRange');
    }
    setRowErrors(errs);
    const totalOff = total !== WEIGHT_TOTAL;
    setTotalError(totalOff);
    return Object.keys(errs).length === 0 && !totalOff;
  };

  /** Server errors spread over the form: fields, criterion rows, the total, or the page. */
  const showError = (e: unknown) => {
    const code = errorCode(e);
    const body = e instanceof ApiError ? e.body : null;
    const byIndex = (index: number) => rows[index]?.key;
    if (code === 'CRITERIA_BLOCKED' && Array.isArray(body?.items)) {
      const next: Record<number, GuardrailHit[]> = {};
      for (const hit of body.items as GuardrailHit[]) {
        const key = hit.index == null ? undefined : byIndex(hit.index);
        if (key !== undefined) next[key] = [...(next[key] ?? []), hit];
      }
      setHits(next);
      setStep('criteria');
    } else if (code === 'CRITERIA_MAJOR_REQUIRED' && Array.isArray(body?.items)) {
      const errs: Record<number, string> = {};
      for (const item of body.items as { index: number }[]) {
        const key = byIndex(item.index);
        if (key !== undefined) errs[key] = t('editor.majorRequired');
      }
      setRowErrors(errs);
      setStep('criteria');
    } else if (code === 'CRITERIA_DUPLICATE_NAME' && Array.isArray(body?.names)) {
      const names = (body.names as string[]).map((n) => n.toLowerCase());
      const errs: Record<number, string> = {};
      for (const r of rows) if (names.includes(r.name.trim().toLowerCase())) errs[r.key] = t('error.criteriaDuplicate');
      setRowErrors(errs);
      setStep('criteria');
    } else if (code === 'WEIGHT_SUM_INVALID') {
      setTotalError(true);
      setStep('criteria');
    } else if (code === 'DEADLINE_IN_PAST') {
      setFieldErrors({ deadline: errorText(e) });
      setStep('details');
      return;
    } else if (code === 'JOB_INCOMPLETE') {
      setFieldErrors({ description: errorText(e) });
      setStep('details');
      descriptionRef.current?.focus();
      return;
    } else if (code === 'VALIDATION' && e instanceof ApiError) {
      const errs: Partial<Record<keyof Form, string>> = {};
      for (const name of Object.keys(e.fields)) if (name in blankForm) errs[name as keyof Form] = t('error.validation');
      setFieldErrors(errs);
      if (Object.keys(errs).length > 0) setStep('details');
    }
    setPageError(e);
  };

  /**
   * Create or update the job and its criteria; resolves to the saved job, or null when something failed. A new job
   * moves to its own edit page (`then` says what to finish there).
   */
  const save = async (then?: Handoff['then']): Promise<JobOut | null> => {
    setPageError(null);
    setNotice(null);
    if (!job && !form.title.trim()) {
      setFieldErrors({ title: t('editor.titleRequired') });
      setStep('details');
      return null;
    }
    if (!sameRows(rows, savedRows) && !validateRows()) {
      setStep('criteria');
      return null;
    }

    let current = job;
    try {
      if (!current) {
        current = await api.createJob(bodyOf(form));
      } else if (JSON.stringify(form) !== JSON.stringify(savedForm)) {
        const body = bodyOf(form);
        const before = bodyOf(savedForm);
        const fields = (published ? EDITABLE_AFTER_PUBLISH : (Object.keys(body) as (keyof JobCreate)[])).filter(
          (k) => body[k] !== before[k],
        );
        if (fields.length) current = await api.updateJob(current.id, Object.fromEntries(fields.map((k) => [k, body[k]])));
      }
    } catch (e) {
      showError(e);
      return null;
    }

    // A new job gets its own page; the criteria (and any error with them) travel along
    if (!job) {
      const handoffRows = rows.length ? rows : undefined;
      let criteriaError: unknown = null;
      if (rows.length) {
        try {
          await api.saveCriteria(
            current.id,
            rows.map((r) => ({ name: r.name.trim(), description: r.description.trim(), category: r.category, weight: Number(r.weight) })),
          );
        } catch (e) {
          criteriaError = e;
        }
      }
      handedOff.current = true;
      navigate(generatePath(paths.company.jobEdit, { jobId: String(current.id) }), {
        replace: true,
        state: {
          handoff: {
            rows: criteriaError ? handoffRows : undefined,
            criteriaError,
            saved: !criteriaError,
            then: criteriaError ? undefined : then,
          } satisfies Handoff,
        },
      });
      return null;
    }

    if (!sameRows(rows, savedRows) && rows.length) {
      try {
        const set = await api.saveCriteria(
          current.id,
          rows.map((r) => ({
            ...(published && r.id ? { id: r.id } : {}),
            name: r.name.trim(),
            description: r.description.trim(),
            category: r.category,
            weight: Number(r.weight),
          })),
        );
        const fresh = rowsOf(set);
        setSavedCriteria(set);
        setSavedRows(fresh);
        setRows(fresh);
        setHits({});
      } catch (e) {
        setJob(current);
        setSavedForm(form);
        showError(e);
        return null;
      }
    }
    setJob(current);
    setSavedForm(formOf(current));
    setForm(formOf(current));
    return current;
  };

  const run = async (kind: 'save' | 'publish' | 'close' | 'delete', action: () => Promise<void>) => {
    setBusy(kind);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  const openConfirm = (kind: Confirm) => {
    setLastConfirm(kind);
    setConfirm(kind);
  };
  const triggerFor = (kind: Confirm) => (lastConfirm === kind ? focus.triggerRef : undefined);

  const onSave = () =>
    run('save', async () => {
      if (await save()) setNotice('editor.saved');
    });

  // Save on a published job whose weights changed asks first while analyzed applicants may exist
  const askSave = () => (reweighRisk ? openConfirm('weights') : onSave());

  // Publish asks first; the checks the save would run come before the question, so it is not asked in vain
  const askPublish = () => {
    setPageError(null);
    if (!job && !form.title.trim()) {
      setFieldErrors({ title: t('editor.titleRequired') });
      setStep('details');
      return;
    }
    if (!sameRows(rows, savedRows) && !validateRows()) {
      setStep('criteria');
      return;
    }
    openConfirm('publish');
  };

  const confirmed = (action: () => Promise<void>) => () => {
    setConfirm(null);
    void action();
  };

  const onConfirmKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setConfirm(null);
    }
  };

  const onPublish = () =>
    run('publish', async () => {
      handedOff.current = false;
      const current = dirty || !job ? await save('publish') : job;
      if (!current) {
        // The save failed (its error is shown), unless a new job moved to its own page to publish there
        if (!handedOff.current) setPublishOutcome('error');
        return;
      }
      try {
        setJob(await api.publishJob(current.id));
        setNotice('editor.published');
        setPublishOutcome('success');
      } catch (e) {
        showError(e);
        setPublishOutcome('error');
      }
    });

  // After a publish attempt, once the bar is enabled again. Success: the success message (the Publish button is gone),
  // read once on focus. Failure: focus the error handling already moved stays; else the first field marked invalid
  // (its error is its description); else Publish, back and enabled, with the error announced by its alert.
  useEffect(() => {
    if (!publishOutcome || busy !== null) return;
    setPublishOutcome(null);
    if (publishOutcome === 'success') {
      successRef.current?.focus({ preventScroll: true });
      return;
    }
    const active = document.activeElement;
    if (active && active !== document.body && active !== publishButtonRef.current) return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) invalid.focus();
    else publishButtonRef.current?.focus({ preventScroll: true });
  }, [publishOutcome, busy]);

  const onClose = () =>
    run('close', async () => {
      if (!job) return;
      try {
        const closedJob = await api.closeJob(job.id);
        setJob(closedJob);
        setSavedForm(formOf(closedJob));
        setForm(formOf(closedJob));
        setRows(savedRows);
        setConfirm(null);
        setNotice('editor.closedDone');
      } catch (e) {
        setConfirm(null);
        showError(e);
      }
    });

  const onDelete = () =>
    run('delete', async () => {
      if (!job) return;
      try {
        await api.deleteJob(job.id);
        navigate(paths.company.jobs, { replace: true });
      } catch (e) {
        setConfirm(null);
        showError(e);
      }
    });

  // AI draft and suggestions read the saved job: a new or changed job is saved first
  const ensureSaved = async (then: 'draft' | 'analyze'): Promise<JobOut | null> => {
    if (!job) {
      if (!form.title.trim()) {
        setFieldErrors({ title: t('editor.titleRequired') });
        return null;
      }
      setBusy('save');
      try {
        const created = await api.createJob(bodyOf(form));
        navigate(generatePath(paths.company.jobEdit, { jobId: String(created.id) }), {
          replace: true,
          state: { handoff: { rows: rows.length ? rows : undefined, then } satisfies Handoff },
        });
      } catch (e) {
        showError(e);
      } finally {
        setBusy(null);
      }
      return null;
    }
    return dirty ? save() : job;
  };

  const onAnalyze = async () => {
    setBusy('analyze');
    setPageError(null);
    try {
      const current = await ensureSaved('analyze');
      if (current) setAnalysis(await api.analyzeJob(current.id));
    } catch (e) {
      setPageError(e);
    } finally {
      setBusy(null);
    }
  };

  // Arrived from the new-job page: show what failed there, or finish the step that needed a saved job. The state is
  // consumed once, so a reload does not repeat it.
  const handoffRun = useRef(false);
  useEffect(() => {
    if (handoffRun.current || !handoff) return;
    handoffRun.current = true;
    navigate(location.pathname, { replace: true, state: null });
    if (handoff.criteriaError) showError(handoff.criteriaError);
    else if (handoff.then === 'analyze') void onAnalyze();
    else if (handoff.then === 'publish') void onPublish();
  }, []);

  const importanceByName = new Map<string, Importance>((savedCriteria?.items ?? []).map((c) => [`${c.name}|${c.weight}`, c.importance]));

  return (
    <div className={w.page}>
      {!inStudio &&
        (job ? (
          <JobHeader job={job} />
        ) : (
          <PageHead title={t('editor.newTitle')} back={{ to: paths.company.jobs, label: t('jobTabs.back') }} />
        ))}

      {/* Unified Studio Control Bar: Job Switcher + Stepper + Weight Distribution */}
      <section className={w.filterCard} aria-label={t('editor.weights.title')}>
        <div className={`${w.rowBetween} ${w.filterCardHead}`}>
          {studioBar && studioBar.items.length > 0 && (
            <select
              className={w.jobSelect}
              aria-label={t('m6.editor.selectJobAria')}
              value={studioBar.selectedId ?? ''}
              onChange={(e) => studioBar.onSelect(Number(e.target.value))}
            >
              {studioBar.items.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} ({t(`jobStatus.${j.status}`)})
                </option>
              ))}
            </select>
          )}

          <div className={w.stepper} role="tablist" aria-label={t('m6.editor.stepAria')}>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'details'}
              className={step === 'details' ? w.stepBtnActive : w.stepBtn}
              onClick={() => setStep('details')}
            >
              {t('m6.editor.step1')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'criteria'}
              className={step === 'criteria' ? w.stepBtnActive : w.stepBtn}
              onClick={() => setStep('criteria')}
            >
              {t('m6.editor.step2')}
              <span className={total === WEIGHT_TOTAL && rows.length > 0 ? w.pillMetaTag : w.pillMetaGray}>{total}%</span>
            </button>
          </div>

          {studioBar && (
            <Link to={paths.company.jobNew} className={w.btnEmerald}>
              <PlusIcon width={15} height={15} /> {t('m6.editor.newDraft')}
            </Link>
          )}
        </div>

        <div className={w.stackSm}>
          <div className={w.rowBetween}>
            <div className={w.flexRow}>
              <strong className={w.sectionTitleSm}>{t('m6.editor.weightBarTitle')}</strong>
              <span className={w.mutedCaption}>{t('m6.editor.weightCount', { n: rows.length, max: MAX_CRITERIA })}</span>
            </div>
            <span className={total === WEIGHT_TOTAL ? w.pillMetaTag : w.pillMetaBlue}>
              {total}% / {WEIGHT_TOTAL}%
            </span>
          </div>
          {rows.length > 0 && (
            <div className={w.weightTrackBar}>
              {rows.map((r, idx) => {
                const pct = Math.max(0, Number(r.weight) || 0);
                if (pct === 0) return null;
                return (
                  <div
                    key={r.key}
                    title={`C${idx + 1} ${r.name || t('m6.editor.criterionFallback', { n: idx + 1 })}: ${pct}%`}
                    style={{
                      width: `${pct}%`,
                      background: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
                      transition: 'width 160ms ease',
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
      </section>

      <div className={s.editor}>
        <div className={ui.stack} ref={formRef}>
          {basicsLocked && (
            // After Close job the confirm's trigger is gone: focus lands here
            <p ref={focus.fallbackRef} tabIndex={-1} className={s.lockBanner}>
              <ShieldLockIcon width={16} height={16} />
              <span>{closed ? t('editor.closed') : t('editor.lockedHint')}</span>
            </p>
          )}

          {step === 'details' && (
            <>
              <section className={w.card} aria-labelledby="basics-title">
                <h2 id="basics-title" className={ui.panelTitle} style={{ marginBottom: 16 }}>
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
                    // The required criteria gate (D50): how the minimum is used in AI recommendations
                    hint={`${t('editor.minExperienceHint')} ${t('editor.minExperienceGate')}`}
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
                  <Field label={t('editor.salary')} hint={t('editor.salaryHint')} error={fieldErrors.salary_note} className={s.span2}>
                    <input
                      className={ui.input}
                      value={form.salary_note}
                      maxLength={100}
                      readOnly={closed}
                      onChange={(e) => setField('salary_note', e.target.value)}
                    />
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
          )}

          {step === 'criteria' && (
            <>
              <section className={w.card} aria-labelledby="criteria-title">
                <div className={s.sectionHead}>
                  <div>
                    <h2 id="criteria-title" className={ui.panelTitle}>
                      {t('editor.criteria')}
                      <span className={ui.count}>
                        {rows.length}/{MAX_CRITERIA}
                      </span>
                    </h2>
                    <p className={ui.caption} style={{ marginTop: 4 }}>
                      {t('editor.criteriaLead')}
                    </p>
                    {/* Always in the DOM so the warning is announced when it appears */}
                    <div role="status" className={s.reweighNote}>
                      {reweighRisk && (
                        <p className={ui.notice}>
                          <AlertIcon width={16} height={16} />
                          {reweighText(analyzed, 'warning')}
                        </p>
                      )}
                    </div>
                  </div>
                  {!basicsLocked && (
                    <div className={w.flexRow}>
                      <button
                        type="button"
                        className={cx(ui.btn, ui.secondary, ui.small)}
                        onClick={() => addRow()}
                        disabled={rows.length >= MAX_CRITERIA}
                      >
                        <PlusIcon width={15} height={15} />
                        {t('editor.criterion.add')}
                      </button>
                      {!analysis && (
                        <button type="button" className={cx(ui.btn, ui.secondary, ui.small)} disabled={busy !== null} onClick={onAnalyze}>
                          {/* The button asks the AI for criteria */}
                          <AiMark />
                          {busy === 'analyze' ? t('editor.suggest.running') : t('editor.suggest')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {busy === 'analyze' && (
                  <div style={{ marginBottom: 12 }}>
                    <AiBusy>{t('ai.working.suggest')}</AiBusy>
                  </div>
                )}

                {rows.length === 0 ? (
                  <p className={ui.caption}>{t('editor.criteriaEmpty')}</p>
                ) : (
                  <>
                    <div className={s.critHeader} data-locked={basicsLocked ? 'true' : undefined} aria-hidden="true">
                      <span>#</span>
                      <span>{t('editor.criterion.name')}</span>
                      <span>{t('editor.criterion.category')}</span>
                      <span className={s.critHeaderWeight}>{t('editor.criterion.weight')}</span>
                      {!basicsLocked && <span />}
                    </div>
                    <ul className={s.critList}>
                      {rows.map((r, i) => (
                        <CriterionRow
                          key={r.key}
                          index={i}
                          color={SEGMENT_COLORS[i % SEGMENT_COLORS.length]}
                          row={r}
                          locked={basicsLocked}
                          weightLocked={closed}
                          error={rowErrors[r.key]}
                          hits={hits[r.key] ?? []}
                          onChange={(patch) => updateRow(r.key, patch)}
                          onBlurCheck={() => checkRow(r)}
                          onRemove={() => removeRow(r.key)}
                        />
                      ))}
                    </ul>
                  </>
                )}

                <div className={s.critFoot}>
                  {closed ? (
                    <span />
                  ) : (
                    <div className={w.flexRow}>
                      <button
                        ref={triggerFor('weights')}
                        type="button"
                        className={cx(ui.btn, published ? ui.primary : ui.secondary, ui.small)}
                        disabled={busy !== null || (!dirty && !!job)}
                        onClick={askSave}
                      >
                        {busy === 'save' ? t('editor.saving') : t('editor.save')}
                      </button>
                      <button
                        type="button"
                        className={cx(ui.btn, ui.quiet, ui.small)}
                        disabled={busy !== null || !dirty}
                        onClick={discardChanges}
                      >
                        {t('common.cancel')}
                      </button>
                      {notice && (
                        <span
                          className={ui.done}
                          ref={notice === 'editor.published' ? successRef : undefined}
                          tabIndex={notice === 'editor.published' ? -1 : undefined}
                          role={notice === 'editor.published' ? undefined : 'status'}
                        >
                          <CheckIcon width={15} height={15} />
                          {t(notice)}
                          {notice === 'editor.published' && job && (
                            <Link to={generatePath(paths.company.applicants, { jobId: String(job.id) })} className={ui.linkTone}>
                              {t('editor.toApplicants')}
                            </Link>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                  <div className={s.total}>
                    {!closed && rows.length > 0 && total !== WEIGHT_TOTAL && (
                      <button type="button" className={cx(ui.btn, ui.secondary, ui.small)} onClick={balanceWeights}>
                        {t('m6.editor.balance100')}
                      </button>
                    )}
                    <span>{t('editor.total')}</span>
                    <span className={s.totalValue} data-off={rows.length > 0 && total !== WEIGHT_TOTAL ? true : undefined}>
                      {total} / {WEIGHT_TOTAL}
                    </span>
                  </div>
                </div>
                {totalError && (
                  <div style={{ marginTop: 10 }}>
                    <InlineError>{t('editor.totalError', { n: total })}</InlineError>
                  </div>
                )}

                {analysis && (
                  <CriteriaSuggestions
                    result={analysis}
                    existing={rows.map((r) => r.name)}
                    full={rows.length >= MAX_CRITERIA}
                    onClose={() => setAnalysis(null)}
                    onAdd={(c) => addRow({ name: c.name, description: c.description, category: c.category, weight: String(c.weight) })}
                    onAddAll={addAll}
                  />
                )}
              </section>

              <div className={w.stepFoot}>
                <button type="button" className={w.btnOutline} onClick={() => setStep('details')}>
                  <ChevronLeftIcon width={15} height={15} />
                  {t('m6.editor.prevStep')}
                </button>
                {!closed && (
                  <div className={w.flexRow}>
                    {job && status === 'draft' && (
                      <button
                        ref={triggerFor('delete')}
                        type="button"
                        className={cx(ui.btn, ui.quiet, ui.small)}
                        disabled={busy !== null}
                        onClick={() => openConfirm('delete')}
                      >
                        {t('editor.delete')}
                      </button>
                    )}
                    {published && (
                      <button
                        ref={triggerFor('close')}
                        type="button"
                        className={cx(ui.btn, ui.quiet, ui.small)}
                        disabled={busy !== null}
                        onClick={() => openConfirm('close')}
                      >
                        {t('editor.close')}
                      </button>
                    )}
                    {!published && (
                      <button
                        ref={(el) => {
                          publishButtonRef.current = el;
                          if (lastConfirm === 'publish') focus.triggerRef.current = el;
                        }}
                        type="button"
                        className={cx(ui.btn, ui.primary, ui.small)}
                        disabled={busy !== null}
                        onClick={askPublish}
                      >
                        {busy === 'publish' ? t('editor.publishing') : t('editor.publish')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {pageError != null && <InlineError>{errorText(pageError)}</InlineError>}

          {!closed && (step === 'details' || confirm !== null) && (
            <div className={cx(ui.actionBar, (confirm === 'publish' || confirm === 'weights') && s.actionBarConfirm)}>
              {confirm === 'publish' ? (
                <PublishConfirm
                  regionRef={focus.regionRef}
                  unsaved={dirty || !job}
                  busy={busy !== null}
                  onConfirm={confirmed(onPublish)}
                  onCancel={() => setConfirm(null)}
                  onKeyDown={onConfirmKey}
                />
              ) : confirm === 'weights' ? (
                <div
                  ref={focus.regionRef}
                  tabIndex={-1}
                  role="group"
                  aria-labelledby="reweigh-title"
                  className={s.confirmBlock}
                  onKeyDown={onConfirmKey}
                >
                  <p className={s.confirmTitle} id="reweigh-title">
                    {t('editor.reweighTitle')}
                  </p>
                  <p className={s.confirmText}>{reweighText(analyzed, 'confirm')}</p>
                  <div className={s.confirmActions}>
                    <button type="button" className={cx(ui.btn, ui.quiet)} disabled={busy !== null} onClick={() => setConfirm(null)}>
                      {t('common.cancel')}
                    </button>
                    <button type="button" className={cx(ui.btn, ui.primary)} disabled={busy !== null} onClick={confirmed(onSave)}>
                      {t('editor.reweighConfirm')}
                    </button>
                  </div>
                </div>
              ) : confirm ? (
                <div
                  ref={focus.regionRef}
                  tabIndex={-1}
                  role="group"
                  aria-label={t(confirm === 'close' ? 'editor.closeTitle' : 'editor.deleteTitle')}
                  className={s.confirmBar}
                  onKeyDown={onConfirmKey}
                >
                  <span className={ui.actionBarText}>
                    <strong>{t(confirm === 'close' ? 'editor.closeTitle' : 'editor.deleteTitle')}</strong>{' '}
                    {t(confirm === 'close' ? 'editor.closeBody' : 'editor.deleteBody')}
                  </span>
                  <button
                    type="button"
                    className={cx(ui.btn, ui.secondary)}
                    disabled={busy !== null}
                    onClick={confirm === 'close' ? onClose : onDelete}
                  >
                    {t(confirm === 'close' ? 'editor.close' : 'editor.deleteConfirm')}
                  </button>
                  <button type="button" className={cx(ui.btn, ui.quiet)} disabled={busy !== null} onClick={() => setConfirm(null)}>
                    {t('common.cancel')}
                  </button>
                </div>
              ) : (
                <>
                  {/* A live region for every notice except Published, which takes focus and is read once that way */}
                  <span className={ui.actionBarText} role={notice === 'editor.published' ? undefined : 'status'}>
                    {notice ? (
                      <span
                        className={ui.done}
                        ref={notice === 'editor.published' ? successRef : undefined}
                        tabIndex={notice === 'editor.published' ? -1 : undefined}
                      >
                        <CheckIcon width={16} height={16} />
                        {t(notice)}
                        {notice === 'editor.published' && job && (
                          <Link to={generatePath(paths.company.applicants, { jobId: String(job.id) })} className={ui.linkTone}>
                            {t('editor.toApplicants')}
                          </Link>
                        )}
                      </span>
                    ) : dirty ? (
                      t('editor.unsaved')
                    ) : published ? (
                      ''
                    ) : (
                      t('editor.publishHint', { max: MAX_CRITERIA, total: WEIGHT_TOTAL })
                    )}
                  </span>
                  {job && status === 'draft' && (
                    <button
                      ref={triggerFor('delete')}
                      type="button"
                      className={cx(ui.btn, ui.quiet)}
                      disabled={busy !== null}
                      onClick={() => openConfirm('delete')}
                    >
                      {t('editor.delete')}
                    </button>
                  )}
                  {published && (
                    <button
                      ref={triggerFor('close')}
                      type="button"
                      className={cx(ui.btn, ui.quiet)}
                      disabled={busy !== null}
                      onClick={() => openConfirm('close')}
                    >
                      {t('editor.close')}
                    </button>
                  )}
                  <button
                    ref={triggerFor('weights')}
                    type="button"
                    className={cx(ui.btn, published ? ui.primary : ui.secondary)}
                    disabled={busy !== null || (!dirty && !!job)}
                    onClick={askSave}
                  >
                    {busy === 'save' ? t('editor.saving') : t('editor.save')}
                  </button>
                  {!published && (
                    <button
                      ref={(el) => {
                        publishButtonRef.current = el;
                        if (lastConfirm === 'publish') focus.triggerRef.current = el;
                      }}
                      type="button"
                      className={cx(ui.btn, ui.primary)}
                      disabled={busy !== null}
                      onClick={askPublish}
                    >
                      {busy === 'publish' ? t('editor.publishing') : t('editor.publish')}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <TwoWayPreview rows={rows} total={total} importance={(r) => importanceByName.get(`${r.name.trim()}|${Number(r.weight)}`)} />
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  className,
  hideLabel = false,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  hideLabel?: boolean;
  /** One control (input, select or textarea). */
  children: ReactElement<{ 'aria-labelledby'?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>;
}) {
  const id = useId();
  const message = error ?? hint;
  // The label alone names the control; the error, or else the hint, describes it, so the error is read with the field
  // without being repeated in its name
  const control = cloneElement(children, {
    'aria-labelledby': `${id}-label`,
    'aria-describedby': message ? `${id}-message` : undefined,
    'aria-invalid': error ? true : undefined,
  });
  return (
    <label className={cx(ui.field, className)}>
      <span id={`${id}-label`} className={hideLabel ? ui.visuallyHidden : ui.label}>
        {label}
      </span>
      {control}
      {error && (
        <span id={`${id}-message`} className={ui.error}>
          <AlertIcon width={14} height={14} />
          {error}
        </span>
      )}
      {hint && !error && (
        <span id={`${id}-message`} className={ui.hint}>
          {hint}
        </span>
      )}
    </label>
  );
}

type Confirm = 'close' | 'delete' | 'publish' | 'weights';

/**
 * How many applicants of a published job already have a Fit (analysis done), from the applicant list the company
 * already reads: a number when the request answered, 'unknown' when it failed, null while it loads or for other jobs.
 * Only a confirmed 0 means "no one to re-rank".
 */
function useAnalyzedApplicants(job: JobOut | null): number | 'unknown' | null {
  const [count, setCount] = useState<number | 'unknown' | null>(null);
  const jobId = job?.id ?? null;
  useEffect(() => {
    setCount(null);
    if (jobId == null) return;
    let current = true;
    api.applicants(jobId).then(
      (list) => current && setCount(Array.isArray(list.items) ? list.items.filter((r) => r.fit !== null).length : 'unknown'),
      () => current && setCount('unknown'),
    );
    return () => {
      current = false;
    };
  }, [jobId]);
  return count;
}

/** The re-ranking text: with the count when it is known, as a condition while loading or after a failed request. */
function reweighText(analyzed: number | 'unknown' | null, kind: 'warning' | 'confirm'): string {
  if (typeof analyzed === 'number') return t(kind === 'warning' ? 'editor.reweigh.known' : 'editor.reweighBody.known', { n: analyzed });
  if (analyzed === 'unknown') return t(kind === 'warning' ? 'editor.reweigh.unknown' : 'editor.reweighBody.unknown');
  return t(kind === 'warning' ? 'editor.reweigh.maybe' : 'editor.reweighBody.unknown');
}

/**
 * The confirm before Publish: what publishing does, the fields that lock and those that stay editable (the form's own
 * labels, so the lists follow the form; backend EDITABLE_AFTER_PUBLISH and the criteria lock), that it cannot be
 * undone, and that unsaved changes are saved with it.
 */
function PublishConfirm({
  regionRef,
  unsaved,
  busy,
  onConfirm,
  onCancel,
  onKeyDown,
}: {
  regionRef: RefObject<HTMLDivElement | null>;
  unsaved: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}) {
  const id = useId();
  const locked = [
    t('editor.titleLabel'),
    t('editor.employment'),
    t('editor.minExperience'),
    t('editor.jd'),
    t('editor.publishLockedCriteria'),
  ];
  const editable = [t('editor.location'), t('editor.deadline'), t('editor.salary'), t('editor.publishEditableWeights')];
  return (
    <div ref={regionRef} tabIndex={-1} role="group" aria-labelledby={`${id}-title`} className={s.confirmBlock} onKeyDown={onKeyDown}>
      <p className={s.confirmTitle} id={`${id}-title`}>
        {t('editor.publishTitle')}
      </p>
      <p className={s.confirmText}>{t('editor.publishBody')}</p>
      <dl className={s.confirmFields}>
        <dt>{t('editor.publishLocked')}</dt>
        <dd>
          <ul className={s.inlineList}>
            {locked.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </dd>
        <dt>{t('editor.publishEditable')}</dt>
        <dd>
          <ul className={s.inlineList}>
            {editable.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </dd>
      </dl>
      <p className={s.confirmText}>
        <strong>{t('editor.publishFinal')}</strong>
        {unsaved && <> {t('editor.publishUnsaved')}</>}
      </p>
      <div className={s.confirmActions}>
        <button type="button" className={cx(ui.btn, ui.quiet)} disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="button" className={cx(ui.btn, ui.primary)} disabled={busy} onClick={onConfirm}>
          {t('editor.publish')}
        </button>
      </div>
    </div>
  );
}

function CriterionRow({
  index,
  color,
  row,
  locked,
  weightLocked,
  error,
  hits,
  onChange,
  onBlurCheck,
  onRemove,
}: {
  index: number;
  color: string;
  row: Row;
  /** Published: name, category and description are fixed; only the weight changes. */
  locked: boolean;
  weightLocked: boolean;
  error?: string;
  hits: GuardrailHit[];
  onChange: (patch: Partial<Row>) => void;
  onBlurCheck: () => void;
  onRemove: () => void;
}) {
  const invalid = Boolean(error) || hits.length > 0;
  const pct = Math.max(0, Math.min(100, Number(row.weight) || 0));

  if (weightLocked) {
    return (
      <li className={s.crit} data-locked="true">
        <span className={s.critIdxCol}>
          <span className={s.critDot} style={{ background: color }} aria-hidden="true" />
          <span className={s.critIndex}>{index + 1}</span>
        </span>
        <div style={{ minWidth: 0 }}>
          <div className={s.critReadOnlyName}>{row.name}</div>
          {row.description.trim() && (
            <p className={ui.caption} style={{ margin: '2px 0 0' }}>
              {row.description}
            </p>
          )}
        </div>
        <div>
          <CategoryTag category={row.category} quiet />
        </div>
        <div className={s.critReadOnlyBar}>
          <span className={s.critReadOnlyTrack} aria-hidden="true">
            <span className={s.critReadOnlyFill} style={{ width: `${pct}%`, background: color }} />
          </span>
          <strong className={s.critReadOnlyPct}>{pct}%</strong>
        </div>
      </li>
    );
  }

  return (
    <li className={s.crit} data-locked={locked ? 'true' : undefined}>
      <span className={s.critIdxCol}>
        <span className={s.critDot} style={{ background: color }} aria-hidden="true" />
        <span className={s.critIndex}>{index + 1}</span>
      </span>
      <label className={ui.field}>
        <span className={ui.visuallyHidden}>{t('editor.criterion.name')}</span>
        <input
          className={ui.input}
          value={row.name}
          maxLength={50}
          readOnly={locked}
          placeholder={locked ? undefined : t('editor.criterion.name')}
          aria-invalid={invalid || undefined}
          aria-describedby={!hits.length && error ? `crit-error-${row.key}` : undefined}
          onChange={(e) => onChange({ name: e.target.value })}
          onBlur={onBlurCheck}
        />
      </label>
      <label className={ui.field}>
        <span className={ui.visuallyHidden}>{t('editor.criterion.category')}</span>
        <select
          className={ui.select}
          value={row.category}
          disabled={locked}
          onChange={(e) => onChange({ category: e.target.value as Category })}
        >
          {CATEGORIES.map((x) => (
            <option key={x} value={x}>
              {t(`category.${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label className={cx(ui.field, s.weight)}>
        <span className={ui.visuallyHidden}>{t('editor.criterion.weight')}</span>
        <input
          type="range"
          min={1}
          max={100}
          value={Math.max(1, Math.min(100, Number(row.weight) || 1))}
          disabled={weightLocked}
          aria-label={t('m6.editor.weightSliderAria', {
            name: row.name || t('m6.editor.criterionFallback', { n: index + 1 }),
          })}
          onChange={(e) => onChange({ weight: e.target.value })}
          className={w.weightRange}
        />
        <span className={s.weightInputWrap}>
          <input
            className={ui.input}
            type="number"
            min={1}
            max={100}
            value={row.weight}
            readOnly={weightLocked}
            onChange={(e) => onChange({ weight: e.target.value })}
          />
          <span aria-hidden="true">%</span>
        </span>
      </label>
      {!locked && (
        <button
          type="button"
          className={cx(ui.btn, ui.quiet, ui.small, ui.iconOnly)}
          aria-label={t('editor.criterion.remove', { name: row.name || String(index + 1) })}
          onClick={onRemove}
          style={{ marginTop: 4 }}
        >
          <TrashIcon width={16} height={16} />
        </button>
      )}
      {(!locked || row.description.trim()) && (
        <label className={cx(ui.field, s.critWide)}>
          <span className={ui.visuallyHidden}>{t('editor.criterion.description')}</span>
          <input
            className={ui.input}
            value={row.description}
            maxLength={500}
            readOnly={locked}
            placeholder={locked ? undefined : t('editor.criterion.descriptionPlaceholder')}
            onChange={(e) => onChange({ description: e.target.value })}
            onBlur={onBlurCheck}
          />
          {row.category === 'education' && !error && !locked && <span className={ui.hint}>{t('editor.criterion.educationHint')}</span>}
        </label>
      )}
      {hits.length > 0 && (
        <div className={cx(ui.blocked, s.critWide)} role="alert">
          <strong>
            <AlertIcon width={15} height={15} />
            {t('editor.blocked')}
          </strong>
          {hits.map((h, i) => (
            <span key={i}>
              {h.reason} {t('editor.blockedMatched', { text: h.matched })}
              {h.law_ref && <span className={ui.blockedLaw}> · {t('editor.blockedLaw', { law: h.law_ref })}</span>}
            </span>
          ))}
        </div>
      )}
      {!hits.length && error && (
        <span className={s.critWide} id={`crit-error-${row.key}`}>
          <InlineError>{error}</InlineError>
        </span>
      )}
    </li>
  );
}

/**
 * One criteria set, two directions: what signed-in seekers read (name, category, importance; no weights, D30, D42)
 * and what the applicant ranking uses (weights). Importance comes from the last saved set.
 */
function TwoWayPreview({ rows, total, importance }: { rows: Row[]; total: number; importance: (r: Row) => Importance | undefined }) {
  return (
    <aside className={cx(ui.panel, s.preview)} aria-labelledby="weight-chart-title">
      <WeightChart rows={rows} total={total} />
      <section className={s.previewSide}>
        <h3 className={s.previewHead}>
          <span className={s.dot} />
          {t('editor.preview.seeker')}
        </h3>
        {rows.length === 0 ? (
          <p className={ui.caption}>{t('editor.preview.empty')}</p>
        ) : (
          <ul className={ui.list}>
            {rows.map((r) => {
              const level = importance(r);
              return (
                <li key={r.key} className={ui.listRow}>
                  <span className={ui.listName}>{r.name || '—'}</span>
                  <span className={ui.listEnd}>
                    <CategoryTag category={r.category} quiet />
                    {level ? <ImportanceTag level={level} /> : <span className={ui.categoryText}>—</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className={ui.caption} style={{ marginTop: 8 }}>
          {t('editor.preview.seekerNote')}
        </p>
      </section>
    </aside>
  );
}

function WeightChart({ rows, total }: { rows: Row[]; total: number }) {
  const groups = CATEGORIES.map((category) => {
    const items = rows
      .filter((row) => row.category === category)
      .map((row) => ({ ...row, value: Number(row.weight) || 0 }))
      .sort((a, b) => b.value - a.value);
    return { category, items, weight: items.reduce((sum, item) => sum + item.value, 0) };
  })
    .filter((group) => group.items.length > 0)
    .sort((a, b) => b.weight - a.weight);

  return (
    <section className={s.previewSide}>
      <h2 className={s.weightHeading} id="weight-chart-title">
        {t('editor.weights.title')}
      </h2>
      <p className={s.weightTotal} data-off={rows.length > 0 && total !== WEIGHT_TOTAL ? true : undefined} aria-live="polite">
        {t('editor.weights.total')} <strong>{total}%</strong>
      </p>
      {groups.length === 0 ? (
        <p className={ui.caption}>{t('editor.preview.empty')}</p>
      ) : (
        <>
          <div className={s.weightScale} aria-hidden="true">
            <div>
              <span>0%</span>
              <span>50%</span>
              <span>100%</span>
            </div>
          </div>
          <ul className={s.weightGroups}>
            {groups.map(({ category, items, weight }) => (
              <li key={category}>
                <h3 className={s.weightGroup}>
                  {t(`category.${category}`)} <strong>{weight}%</strong>
                </h3>
                <ul className={s.weightCriteria}>
                  {items.map((item) => (
                    <li key={item.key} className={s.weightCriterion}>
                      <span>{item.name.trim() || t('editor.weights.untitled')}</span>
                      <span className={s.weightTrack} aria-hidden="true">
                        <span style={{ width: `${Math.max(0, Math.min(100, item.value))}%` }} />
                      </span>
                      <strong>{item.value}%</strong>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
