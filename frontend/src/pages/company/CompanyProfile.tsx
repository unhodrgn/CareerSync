import { useState, type Ref } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import { CheckIcon, PencilIcon, PlusIcon, TrashIcon, XIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import { MAX_PROJECTS, PROJECT_MAX_TECHS, type CompanyOut, type CompanyProjectIn, type CompanyProjectOut } from '@/types/company';

type SettingsTab = 'account' | 'company' | 'projects';

/**
 * Recruiter Settings & Company Profile matching ui-design/Recruiter · Settings.png.
 * Vertical sidebar tabs: Account | Company profile | Running projects (D23).
 */
export default function CompanyProfile() {
  const { user, setUser } = useAuth();
  const company = useApi(() => api.myCompany(), []);
  const projects = useApi(() => api.myProjects(), []);
  const [tab, setTab] = useState<SettingsTab>('company');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawError, setWithdrawError] = useState<unknown>(null);

  const withdrawn = user ? aiConsentWithdrawn(user) : false;

  const withdrawConsent = async () => {
    setWithdrawBusy(true);
    setWithdrawError(null);
    try {
      setUser(await api.withdrawAiConsent());
      setConfirmWithdraw(false);
    } catch (e) {
      setWithdrawError(e);
    } finally {
      setWithdrawBusy(false);
    }
  };

  return (
    <div className={w.page}>
      {company.state.status === 'ok' && (
        <div className={w.pageToolbar}>
          <Link
            to={generatePath(paths.companyPublic, { companyId: String(company.state.data.id) })}
            state={{ back: 'companyProfile' }}
            className={w.btnOutline}
          >
            {t('cprof.preview')}
          </Link>
        </div>
      )}

      <div className={w.settingsLayout}>
        <div className={w.settingsNav} role="tablist" aria-label={t('m6.settings.navAria')}>
          {(
            [
              ['account', t('m6.cProf.tabAccount')],
              ['company', t('m6.cProf.tabCompany')],
              ['projects', t('m6.cProf.tabProjects')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={w.settingsTab}
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          {tab === 'account' && user && (
            <section className={w.card} style={{ padding: '24px 28px', display: 'grid', gap: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('m6.cProf.tabAccount')}</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                  {t('m6.cProf.accountSub')}
                </p>
              </div>
              <dl className={w.dlList}>
                <div className={w.settingRow}>
                  <dt>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{t('account.name')}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>{t('m6.cProf.displayNameHint')}</div>
                  </dt>
                  <dd className={w.dlValue}>{user.display_name}</dd>
                </div>
                <div className={w.settingRow}>
                  <dt>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{t('account.email')}</div>
                  </dt>
                  <dd className={w.dlValue}>{user.email}</dd>
                </div>
                <div className={w.settingRow}>
                  <dt>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{t('m6.cProf.aiConsent')}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--ds-muted)' }}>
                      {withdrawn ? t('m6.cProf.consentWithdrawn') : t('m6.cProf.consentActive')}
                    </div>
                  </dt>
                  <dd style={{ margin: 0 }}>
                    {withdrawn ? (
                      <Link to={consentPath(paths.company.profile)} className={w.btnEmerald}>
                        {t('m6.cProf.grantConsent')}
                      </Link>
                    ) : !confirmWithdraw ? (
                      <button type="button" className={w.btnOutline} onClick={() => setConfirmWithdraw(true)}>
                        {t('m6.cProf.withdrawConsent')}
                      </button>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                        <button type="button" className={w.btnInk} disabled={withdrawBusy} onClick={withdrawConsent}>
                          {t('m6.cProf.confirmWithdraw')}
                        </button>
                        <button type="button" className={w.btnOutline} disabled={withdrawBusy} onClick={() => setConfirmWithdraw(false)}>
                          {t('common.cancel')}
                        </button>
                      </div>
                    )}
                    {withdrawError != null && <InlineError>{errorText(withdrawError)}</InlineError>}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {tab === 'company' && (
            <>
              {company.state.status === 'loading' && <Loading rows={6} />}
              {company.state.status === 'error' && <ErrorPanel error={company.state.error} onRetry={company.reload} />}
              {company.state.status === 'ok' && <InfoForm initial={company.state.data} onSaved={company.setData} />}
            </>
          )}

          {tab === 'projects' && (
            <>
              {projects.state.status === 'loading' && <Loading rows={4} />}
              {projects.state.status === 'error' && <ErrorPanel error={projects.state.error} onRetry={projects.reload} />}
              {projects.state.status === 'ok' && <Projects items={projects.state.data} onChange={projects.setData} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoForm({ initial, onSaved }: { initial: CompanyOut; onSaved: (c: CompanyOut) => void }) {
  const [name, setName] = useState(initial.name);
  const [intro, setIntro] = useState(initial.intro);
  const [talent, setTalent] = useState(initial.talent_profile);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [nameError, setNameError] = useState(false);

  const save = async () => {
    if (!name.trim()) return setNameError(true);
    setBusy(true);
    setError(null);
    try {
      const saved = await api.updateMyCompany({ name: name.trim(), intro, talent_profile: talent });
      onSaved(saved);
      setDone(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const dirty = () => setDone(false);

  return (
    <section className={w.card} style={{ padding: '24px 28px' }} aria-labelledby="company-info">
      <h2 id="company-info" style={{ margin: '0 0 16px', fontSize: 18, fontWeight: 700 }}>
        {t('cprof.info')}
      </h2>
      <div className={ui.stack} style={{ gap: 16 }}>
        <label className={ui.field}>
          <span className={ui.label}>{t('cprof.name')}</span>
          <input
            className={ui.input}
            value={name}
            maxLength={100}
            aria-invalid={nameError || undefined}
            onChange={(e) => (setName(e.target.value), setNameError(false), dirty())}
          />
          {nameError && <InlineError>{t('cprof.nameRequired')}</InlineError>}
        </label>
        <label className={ui.field}>
          <span className={ui.label}>{t('cprof.intro')}</span>
          <textarea className={ui.textarea} rows={4} maxLength={1000} value={intro} onChange={(e) => (setIntro(e.target.value), dirty())} />
          <span className={s.counter}>{t('cprof.count', { n: intro.length })}</span>
        </label>
        <label className={ui.field}>
          <span className={ui.label}>{t('cprof.talentProfile')}</span>
          <textarea className={ui.textarea} rows={4} maxLength={1000} value={talent} onChange={(e) => (setTalent(e.target.value), dirty())} />
          <span className={s.counter}>{t('cprof.count', { n: talent.length })}</span>
        </label>
      </div>
      <div className={ui.actions} style={{ marginTop: 18, justifyContent: 'flex-start' }}>
        <button type="button" className={w.btnInk} disabled={busy} onClick={save}>
          {busy ? t('editor.saving') : t('cprof.save')}
        </button>
        {done && (
          <span className={ui.done} role="status">
            <CheckIcon width={16} height={16} />
            {t('common.saved')}
          </span>
        )}
        {error != null && <InlineError>{errorText(error)}</InlineError>}
      </div>
    </section>
  );
}

function Projects({ items, onChange }: { items: CompanyProjectOut[]; onChange: (p: CompanyProjectOut[]) => void }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const addFocus = useConfirmFocus<HTMLButtonElement, HTMLDivElement>(editing === 'new');

  return (
    <section className={w.card} style={{ padding: '24px 28px' }} aria-labelledby="projects-title">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <h2 id="projects-title" style={{ margin: 0, fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          {t('cprof.projects')}
          <span className={w.pillMetaGray}>
            {items.length}/{MAX_PROJECTS}
          </span>
        </h2>
      </div>
      <p className={ui.caption} style={{ margin: '0 0 14px' }}>
        {t('cprof.projectsLead')}
      </p>
      {items.length === 0 && editing !== 'new' && <p className={ui.caption}>{t('cprof.projectsEmpty')}</p>}
      <ul className={cx(s.critList, ui.stagger)}>
        {items.map((p) =>
          editing === p.id ? (
            <li key={p.id} className={s.projectRow}>
              <ProjectForm
                project={p}
                onCancel={() => setEditing(null)}
                onSaved={(saved) => (onChange(items.map((x) => (x.id === saved.id ? saved : x))), setEditing(null))}
              />
            </li>
          ) : (
            <ProjectRow key={p.id} project={p} onEdit={() => setEditing(p.id)} onDeleted={() => onChange(items.filter((x) => x.id !== p.id))} />
          ),
        )}
        {editing === 'new' && (
          <li className={s.projectRow}>
            <ProjectForm
              regionRef={addFocus.regionRef}
              onCancel={() => setEditing(null)}
              onSaved={(saved) => (onChange([...items, saved]), setEditing(null))}
            />
          </li>
        )}
      </ul>
      {editing !== 'new' && (
        <button
          ref={addFocus.triggerRef}
          type="button"
          className={w.btnOutline}
          style={{ marginTop: 14 }}
          disabled={items.length >= MAX_PROJECTS}
          onClick={() => setEditing('new')}
        >
          <PlusIcon width={15} height={15} />
          {t('cprof.addProject')}
        </button>
      )}
    </section>
  );
}

function ProjectRow({ project: p, onEdit, onDeleted }: { project: CompanyProjectOut; onEdit: () => void; onDeleted: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const focus = useConfirmFocus<HTMLButtonElement, HTMLDivElement>(confirm);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.deleteProject(p.id);
      onDeleted();
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <li className={s.projectRow}>
      <span className={s.projectName}>{p.name}</span>
      <span className={ui.actions}>
        {!confirm && (
          <>
            <button type="button" className={cx(ui.btn, ui.quiet, ui.small, ui.iconOnly)} aria-label={t('cprof.editProject', { name: p.name })} onClick={onEdit}>
              <PencilIcon width={15} height={15} />
            </button>
            <button
              ref={focus.triggerRef}
              type="button"
              className={cx(ui.btn, ui.quiet, ui.small, ui.iconOnly)}
              aria-label={t('cprof.deleteProject', { name: p.name })}
              onClick={() => setConfirm(true)}
            >
              <TrashIcon width={15} height={15} />
            </button>
          </>
        )}
      </span>
      {p.description && <p className={cx(ui.caption, s.projectWide)}>{p.description}</p>}
      {p.techs.length > 0 && (
        <span className={cx(ui.chips, s.projectWide)} style={{ gap: 4 }}>
          {p.techs.map((x) => (
            <span key={x} className={ui.tag}>
              {x}
            </span>
          ))}
        </span>
      )}
      {confirm && (
        <div ref={focus.regionRef} tabIndex={-1} role="group" aria-label={t('cprof.deleteConfirm')} className={cx(ui.inlineConfirm, s.projectWide)}>
          <strong>{t('cprof.deleteConfirm')}</strong>
          {error != null && <InlineError>{errorText(error)}</InlineError>}
          <div className={ui.actions} style={{ justifyContent: 'flex-start' }}>
            <button type="button" className={w.btnInk} disabled={busy} onClick={remove}>
              {t('common.delete')}
            </button>
            <button type="button" className={w.btnOutline} disabled={busy} onClick={() => setConfirm(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function ProjectForm({
  project,
  regionRef,
  onSaved,
  onCancel,
}: {
  project?: CompanyProjectOut;
  regionRef?: Ref<HTMLDivElement>;
  onSaved: (p: CompanyProjectOut) => void;
  onCancel: () => void;
}) {
  const [p, setP] = useState<CompanyProjectIn>({ name: project?.name ?? '', description: project?.description ?? '', techs: project?.techs ?? [] });
  const [tech, setTech] = useState('');
  const [nameError, setNameError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const addTech = () => {
    const v = tech.trim().replace(/\s+/g, ' ');
    if (v && v.length <= 100 && p.techs.length < PROJECT_MAX_TECHS && !p.techs.some((x) => x.toLowerCase() === v.toLowerCase())) setP({ ...p, techs: [...p.techs, v] });
    setTech('');
  };

  const save = async () => {
    if (!p.name.trim()) return setNameError(true);
    setBusy(true);
    setError(null);
    try {
      const body = { ...p, name: p.name.trim() };
      onSaved(project ? await api.updateProject(project.id, body) : await api.createProject(body));
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  return (
    <div ref={regionRef} tabIndex={-1} className={cx(ui.inlineConfirm, s.projectWide)} role="group" aria-label={project ? t('cprof.editProject', { name: project.name }) : t('cprof.addProject')}>
      <label className={ui.field}>
        <span className={ui.label}>{t('cprof.projectName')}</span>
        <input
          className={ui.input}
          value={p.name}
          maxLength={200}
          aria-invalid={nameError || undefined}
          autoFocus={!regionRef}
          onChange={(e) => (setP({ ...p, name: e.target.value }), setNameError(false))}
        />
        {nameError && <InlineError>{t('cprof.projectNameRequired')}</InlineError>}
      </label>
      <label className={ui.field}>
        <span className={ui.label}>{t('cprof.projectDescription')}</span>
        <textarea className={ui.textarea} rows={2} maxLength={2000} value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} />
      </label>
      <div className={ui.field}>
        <span className={ui.label}>
          {t('cprof.projectTechs')}{' '}
          <span className={ui.muted}>
            {p.techs.length}/{PROJECT_MAX_TECHS}
          </span>
        </span>
        {p.techs.length > 0 && (
          <div className={ui.chips}>
            {p.techs.map((x) => (
              <span key={x} className={ui.chip}>
                {x}
                <button type="button" aria-label={t('common.remove', { name: x })} onClick={() => setP({ ...p, techs: p.techs.filter((y) => y !== x) })}>
                  <XIcon width={14} height={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className={ui.chipInput}>
          <input
            className={ui.input}
            value={tech}
            maxLength={100}
            placeholder={t('cprof.projectTechsPlaceholder')}
            aria-label={t('cprof.projectTechs')}
            onChange={(e) => setTech(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTech())}
          />
          <button type="button" className={w.btnOutline} style={{ height: 34, padding: '0 12px', fontSize: 12.5 }} onClick={addTech}>
            <PlusIcon width={14} height={14} />
            {t('common.add')}
          </button>
        </div>
      </div>
      {error != null && <InlineError>{errorText(error)}</InlineError>}
      <div className={ui.actions} style={{ justifyContent: 'flex-start' }}>
        <button type="button" className={w.btnInk} disabled={busy} onClick={save}>
          {t('cprof.projectSave')}
        </button>
        <button type="button" className={w.btnOutline} disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
