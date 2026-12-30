import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { generatePath, useLocation, useNavigate } from 'react-router';
import { ApiError, api } from '@/api/client';
import { errorCode, errorText } from '@/api/errors';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import { getLocale, t, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import { CATEGORIES, type Category, type CriteriaSetOut, type GuardrailHit, type Importance } from '@/types/criteria';
import type { CriteriaPreviewOut, JobCreate, JobOut } from '@/types/job';
import {
  blankForm,
  bodyOf,
  EDITABLE_AFTER_PUBLISH,
  formOf,
  MAX_CRITERIA,
  newKey,
  rowsOf,
  sameRows,
  toHundred,
  WEIGHT_TOTAL,
  type Confirm,
  type Form,
  type Handoff,
  type Row,
} from './model';

export type JobEditorState = ReturnType<typeof useJobEditor>;

/**
 * Everything the job editor holds and does: the job form and criteria rows against their saved copies, client checks that
 * mirror the API, saving (a new job moves to its own page with a handoff), publish/close/delete behind confirms, the AI
 * criteria suggestions, and where focus goes after each. The editor's parts render what this returns.
 */
export function useJobEditor(initial: { job: JobOut; criteria: CriteriaSetOut } | null, inStudio: boolean) {
  const navigate = useNavigate();
  const location = useLocation();
  const handoff = (location.state as { handoff?: Handoff } | null)?.handoff;

  const [job, setJob] = useState<JobOut | null>(initial?.job ?? null);
  const [savedForm, setSavedForm] = useState<Form>(initial ? formOf(initial.job) : { ...blankForm, language: getLocale() });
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
  // The editor moves on by itself (a first save, a delete): nothing is lost, so the unsaved-changes question stays away
  const leaving = useRef(false);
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
    setRows((rs) => [...rs, { key: newKey(), name: '', description: '', category: 'skill', weight: '', ...r }]);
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
          key: newKey(),
          name: s.name,
          description: s.description,
          category: (CATEGORIES.includes(s.category as Category) ? s.category : 'other') as Category,
          weight: String(s.weight),
        }));
      if (fresh.length === 0) return old;
      return toHundred([...old, ...fresh]);
    });
    setTotalError(false);
    setNotice(null);
  };
  const removeRow = (key: number) => (setRows((rs) => rs.filter((r) => r.key !== key)), setNotice(null));

  const discardChanges = () => {
    setForm(savedForm);
    setRows(savedRows.map((r) => ({ ...r, key: newKey() })));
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
    setRows(toHundred);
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
      leaving.current = true;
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
        leaving.current = true;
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
        leaving.current = true;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival, by design (the ref guards it too)
  }, []);

  const importanceByName = new Map<string, Importance>((savedCriteria?.items ?? []).map((c) => [`${c.name}|${c.weight}`, c.importance]));
  /** The importance seekers see for a row, from the last saved set (a changed name or weight has none yet). */
  const importanceOf = (r: Row) => importanceByName.get(`${r.name.trim()}|${Number(r.weight)}`);
  // The Publish button is the confirm's trigger when Publish asked last; it is rendered in two places
  const publishRef = (el: HTMLButtonElement | null) => {
    publishButtonRef.current = el;
    if (lastConfirm === 'publish') focus.triggerRef.current = el;
  };
  return {
    job,
    form,
    rows,
    fieldErrors,
    rowErrors,
    hits,
    totalError,
    pageError,
    notice,
    setNotice,
    busy,
    confirm,
    setConfirm,
    step,
    setStep,
    status,
    closed,
    published,
    basicsLocked,
    dirty,
    leaving,
    analyzed,
    reweighRisk,
    total,
    draftOpen,
    setDraftOpen,
    analysis,
    setAnalysis,
    focus,
    successRef,
    formRef,
    descriptionRef,
    publishRef,
    triggerFor,
    openConfirm,
    importanceOf,
    setField,
    updateRow,
    addRow,
    addAll,
    removeRow,
    discardChanges,
    balanceWeights,
    checkRow,
    askSave,
    askPublish,
    confirmed,
    onConfirmKey,
    onSave,
    onPublish,
    onClose,
    onDelete,
    ensureSaved,
    onAnalyze,
  };
}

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
export function reweighText(analyzed: number | 'unknown' | null, kind: 'warning' | 'confirm'): string {
  if (typeof analyzed === 'number') return t(kind === 'warning' ? 'editor.reweigh.known' : 'editor.reweighBody.known', { n: analyzed });
  if (analyzed === 'unknown') return t(kind === 'warning' ? 'editor.reweigh.unknown' : 'editor.reweighBody.unknown');
  return t(kind === 'warning' ? 'editor.reweigh.maybe' : 'editor.reweighBody.unknown');
}
