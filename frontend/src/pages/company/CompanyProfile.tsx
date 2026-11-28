import { useState, type Ref } from 'react';
import { generatePath, Link } from 'react-router';
import { api } from '@/api/client';
import { errorText } from '@/api/errors';
import { useApi } from '@/api/useApi';
import { aiConsentWithdrawn, consentPath, useAuth } from '@/auth/AuthContext';
import AccountSettingsSection from '@/components/common/AccountSettingsSection';
import { designStyles, SegmentedTabPill, StatusPill } from '@/components/common/DesignBlocks';
import { ArrowRightIcon, CheckIcon, ExternalIcon, PencilIcon, PlusIcon, ShieldLockIcon, SparkleIcon, TrashIcon, XIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import { ErrorPanel, InlineError, Loading } from '@/components/common/States';
import { useConfirmFocus } from '@/components/common/useConfirmFocus';
import ui from '@/components/common/ui.module.css';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import w from '@/styles/workspace.module.css';
import { MAX_PROJECTS, PROJECT_MAX_TECHS, type CompanyOut, type CompanyProjectIn, type CompanyProjectOut } from '@/types/company';

type SettingsTab = 'company' | 'projects' | 'account' | 'privacy';

const RECRUITER_PRIVACY_FEATURES = [
  { titleKey: 'm6.cProf.privacyFeat1Title' as const, descKey: 'm6.cProf.privacyFeat1Desc' as const },
  { titleKey: 'm6.cProf.privacyFeat2Title' as const, descKey: 'm6.cProf.privacyFeat2Desc' as const },
  { titleKey: 'm6.cProf.privacyFeat3Title' as const, descKey: 'm6.cProf.privacyFeat3Desc' as const },
  { titleKey: 'm6.cProf.privacyFeat4Title' as const, descKey: 'm6.cProf.privacyFeat4Desc' as const },
];

/**
 * Recruiter Settings & Company Profile: horizontal segmented tabs synced with Seeker Settings
 * (Company profile | Running projects | Account | Privacy & AI consent).
 */
export default function CompanyProfile() {
  const { user, setUser } = useAuth();
  const company = useApi(() => api.myCompany(), []);
  const projects = useApi(() => api.myProjects(), []);
  const [tab, setTab] = useState<SettingsTab>('company');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawError, setWithdrawError] = useState<unknown>(null);
  const [justWithdrew, setJustWithdrew] = useState(false);
  const withdrawFocus = useConfirmFocus<HTMLButtonElement, HTMLDivElement, HTMLDivElement>(confirmWithdraw);

  const withdrawn = user ? aiConsentWithdrawn(user) : false;

  const withdrawConsent = async () => {
    setWithdrawBusy(true);
    setWithdrawError(null);
    try {
      setUser(await api.withdrawAiConsent());
      setConfirmWithdraw(false);
      setJustWithdrew(true);
    } catch (e) {
      setWithdrawError(e);
    } finally {
      setWithdrawBusy(false);
    }
  };

  return (
    <div className={w.page}>
      <div className={w.rowBetween} style={{ gap: 12 }}>
        <div className={designStyles.segmented} role="tablist" aria-label={t('m6.settings.navAria')}>
          {(
            [
              ['company', t('m6.cProf.tabCompany')],
              ['projects', t('m6.cProf.tabProjects')],
              ['account', t('m6.cProf.tabAccount')],
              ['privacy', t('m6.cProf.tabPrivacy')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={designStyles.segBtn}
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {tab === key && <SegmentedTabPill layoutId="company-settings-tabs" />}
              <span className={designStyles.segLabel}>{label}</span>
            </button>
          ))}
        </div>

        {company.state.status === 'ok' && (
          <Link
            to={generatePath(paths.companyPublic, { companyId: String(company.state.data.id) })}
            state={{ back: 'companyProfile' }}
            className={`${w.btnOutline} ${w.btnSm}`}
          >
            <ExternalIcon width={14} height={14} />
            {t('cprof.preview')}
          </Link>
        )}
      </div>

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

      {tab === 'account' && user && (
        <AccountSettingsSection
          roleLabel={t('m6.cProf.roleRecruiter')}
          workspaceLabel={t('m6.cProf.workspaceLabel')}
          displayNameHint={t('m6.cProf.displayNameHint')}
          emailHint={t('m6.cProf.emailHint')}
          headerActions={
            company.state.status === 'ok' ? (
              <button type="button" className={`${w.btnOutline} ${w.btnSm}`} onClick={() => setTab('company')}>
                {t('m6.cProf.tabCompany')}
              </button>
            ) : undefined
          }
        />
      )}

      {tab === 'privacy' && user && (
        <div className={w.stackMd}>
          <section className={w.card} style={{ padding: '22px 26px', display: 'grid', gap: 18 }}>
            <div className={w.rowBetween} style={{ gap: 12 }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('m6.cProf.aiConsent')}</h2>
                  <StatusPill tone={withdrawn ? 'red' : 'emerald'}>
                    {withdrawn ? t('account.withdrawn') : `${t('account.aiAgreed')} · v${user.consent_version ?? '—'}`}
                  </StatusPill>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ds-muted)' }}>
                  {withdrawn ? t('m6.cProf.consentWithdrawn') : t('m6.cProf.consentActive')}
                </p>
              </div>
              <span
                aria-hidden="true"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: withdrawn ? 'var(--color-danger-soft)' : 'var(--ds-emerald-soft)',
                  color: withdrawn ? 'var(--color-danger)' : 'var(--ds-emerald-text)',
                  display: 'grid',
                  placeItems: 'center',
                  flex: 'none',
                }}
              >
                <ShieldLockIcon width={18} height={18} />
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {RECRUITER_PRIVACY_FEATURES.map((feat) => (
                <div
                  key={feat.titleKey}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 14,
                    background: 'var(--ds-sunken)',
                    border: '1px solid var(--ds-line-soft)',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 600, color: 'var(--ds-ink)' }}>
                    {withdrawn ? (
                      <ShieldLockIcon width={14} height={14} style={{ color: 'var(--ds-muted)', flex: 'none' }} />
                    ) : (
                      <SparkleIcon width={14} height={14} style={{ color: 'var(--ds-emerald-text)', flex: 'none' }} />
                    )}
                    {t(feat.titleKey)}
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--ds-muted)' }}>
                    {t(feat.descKey)}
                  </p>
                </div>
              ))}
            </div>

            {withdrawn ? (
              <div
                ref={withdrawFocus.fallbackRef}
                tabIndex={-1}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  background: 'var(--ds-sunken)',
                  border: '1px solid var(--ds-line)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                {justWithdrew && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ds-emerald-text)', fontSize: 13.5, fontWeight: 600 }}>
                    <CheckIcon width={16} height={16} />
                    {t('account.withdrawnDone')}
                  </span>
                )}
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ds-ink-2)', lineHeight: 1.55 }}>{t('m6.cProf.consentWithdrawn')}</p>
                <div>
                  <Link to={consentPath(paths.company.profile)} className={w.btnEmerald}>
                    {t('m6.cProf.grantConsent')}
                    <ArrowRightIcon width={14} height={14} />
                  </Link>
                </div>
              </div>
            ) : confirmWithdraw ? (
              <div
                ref={withdrawFocus.regionRef}
                tabIndex={-1}
                role="group"
                aria-label={t('account.withdrawTitle')}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  border: '1px solid var(--color-gap-line)',
                  background: 'var(--color-gap-soft)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <strong style={{ fontSize: 14.5 }}>{t('account.withdrawTitle')}</strong>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ds-ink-2)', lineHeight: 1.55 }}>{t('m6.cProf.consentWithdrawn')}</p>
                {withdrawError != null && <InlineError>{errorText(withdrawError)}</InlineError>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button type="button" className={w.btnDanger} disabled={withdrawBusy} onClick={withdrawConsent}>
                    {t('m6.cProf.confirmWithdraw')}
                  </button>
                  <button type="button" className={w.btnOutline} disabled={withdrawBusy} onClick={() => setConfirmWithdraw(false)}>
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  paddingTop: 16,
                  borderTop: '1px solid var(--ds-line)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ maxWidth: 520 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ds-ink)' }}>{t('m6.settings.withdrawSectionTitle')}</div>
                  <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--ds-muted)', lineHeight: 1.5 }}>
                    {t('m6.settings.withdrawSectionDesc')}
                  </p>
                </div>
                <button
                  ref={withdrawFocus.triggerRef}
                  type="button"
                  className={`${w.btnOutline} ${w.btnSm}`}
                  style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger-line)' }}
                  onClick={() => setConfirmWithdraw(true)}
                >
                  {t('m6.cProf.withdrawConsent')}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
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
