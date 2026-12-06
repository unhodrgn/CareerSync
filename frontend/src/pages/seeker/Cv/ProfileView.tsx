import { useState, type ReactNode, type Ref } from 'react';
import { InfoIcon, PlusIcon, XIcon } from '@/components/common/icons';
import { cx } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';
import s from '@/components/seeker/seeker.module.css';
import { t } from '@/i18n';
import w from '@/styles/workspace.module.css';
import type { CvProfile } from '@/types/cv';
import css from './Cv.module.css';

export function RuleCard() {
  return (
    <section className={s.ruleCard}>
      <h2>
        <InfoIcon width={16} height={16} />
        {t('cv.rule.title')}
      </h2>
      <p>{t('cv.rule.body')}</p>
    </section>
  );
}

function period(start: string | null, end: string | null) {
  const f = (d: string) => d.replace('-', '.');
  if (!start && !end) return '';
  return `${start ? f(start) : ''} – ${end ? f(end) : t('cv.present')}`;
}

function Source({ text, compare }: { text: string; compare?: string }) {
  const clean = text.trim();
  if (!clean || (compare && clean === compare.trim())) return null;
  return (
    <span className={s.sourceLine}>
      <span className={s.sourceLabel}>{t('cv.source')}</span>
      <span>{clean}</span>
    </span>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className={s.section}>
      <h2 className={s.sectionHead}>
        {title}
        {count !== undefined && <span className={ui.count}>{count}</span>}
      </h2>
      {children}
    </section>
  );
}

/** The structured CV (summary, skills, experience, projects, education, certificates), read-only or as an edit form. */
export function ProfileView({
  profile,
  editing,
  update,
  firstFieldRef,
}: {
  profile: CvProfile;
  editing: boolean;
  update: (p: Partial<CvProfile>) => void;
  firstFieldRef?: Ref<HTMLTextAreaElement>;
}) {
  const [newSkill, setNewSkill] = useState('');
  const addSkill = () => {
    const v = newSkill.trim().replace(/\s+/g, ' ');
    if (v && !profile.skills.some((x) => x.toLowerCase() === v.toLowerCase())) update({ skills: [...profile.skills, v] });
    setNewSkill('');
  };

  const nothing =
    !profile.summary &&
    !profile.skills.length &&
    !profile.experiences.length &&
    !profile.projects.length &&
    !profile.education.length &&
    !profile.certificates.length;
  if (nothing && !editing) return <p className={ui.caption}>{t('cv.emptySection')}</p>;

  return (
    <>
      {(editing || profile.summary) && (
        <Section title={t('cv.summary')}>
          {editing ? (
            <textarea
              ref={firstFieldRef}
              className={cx(ui.textarea, ui.autoGrow)}
              rows={2}
              maxLength={500}
              value={profile.summary}
              aria-label={t('cv.summary')}
              onChange={(e) => update({ summary: e.target.value })}
            />
          ) : (
            <p className={ui.body}>{profile.summary}</p>
          )}
        </Section>
      )}

      {(editing || profile.skills.length > 0) && (
        <Section title={t('cv.skills')} count={profile.skills.length}>
          {profile.skills.length > 0 && (
            <div className={ui.chips}>
              {profile.skills.map((x) => (
                <span key={x} className={editing ? s.skillChip : ui.tag}>
                  {x}
                  {editing && (
                    <button
                      type="button"
                      aria-label={t('common.remove', { name: x })}
                      onClick={() => update({ skills: profile.skills.filter((y) => y !== x) })}
                    >
                      <XIcon width={14} height={14} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          {editing && (
            <div className={cx(ui.chipInput, css.skillAdd)}>
              <input
                className={ui.input}
                value={newSkill}
                maxLength={100}
                placeholder={t('cv.skillAddPlaceholder')}
                aria-label={t('cv.skillAdd')}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSkill())}
              />
              <button type="button" className={w.btnOutline} onClick={addSkill}>
                <PlusIcon width={15} height={15} />
                {t('common.add')}
              </button>
            </div>
          )}
        </Section>
      )}

      {profile.experiences.length > 0 && (
        <Section title={t('cv.experiences')}>
          {profile.experiences.map((x, i) => {
            const p = period(x.start, x.end);
            const heading = [x.org, x.role].filter(Boolean).join(' · ');
            return (
              <div key={i} className={cx(s.entry, !p && s.entrySingle)}>
                {p && <span className={s.entryPeriod}>{p}</span>}
                <div className={s.entryBody}>
                  {editing ? (
                    <div className={s.editGrid}>
                      <label className={ui.field}>
                        <span className={ui.label}>{t('cv.org')}</span>
                        <input className={ui.input} value={x.org} readOnly />
                      </label>
                      <label className={ui.field}>
                        <span className={ui.label}>{t('cv.role')}</span>
                        <input
                          className={ui.input}
                          value={x.role}
                          maxLength={100}
                          onChange={(e) =>
                            update({ experiences: profile.experiences.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)) })
                          }
                        />
                      </label>
                      <label className={cx(ui.field, css.fullRow)}>
                        <span className={ui.label}>{t('cv.descriptionLabel')}</span>
                        <textarea
                          className={cx(ui.textarea, ui.autoGrow)}
                          rows={2}
                          maxLength={2000}
                          value={x.description}
                          onChange={(e) =>
                            update({
                              experiences: profile.experiences.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)),
                            })
                          }
                        />
                      </label>
                    </div>
                  ) : (
                    <>
                      <span className={s.entryTitle}>{heading}</span>
                      {x.description && <p className={ui.body}>{x.description}</p>}
                    </>
                  )}
                  <Source text={x.source} compare={x.description || heading} />
                </div>
              </div>
            );
          })}
        </Section>
      )}

      {profile.projects.length > 0 && (
        <Section title={t('cv.projects')}>
          {profile.projects.map((x, i) => (
            <div key={i} className={cx(s.entry, !x.role && s.entrySingle)}>
              {x.role && <span className={s.entryPeriod}>{x.role}</span>}
              <div className={s.entryBody}>
                <span className={s.entryTitle}>{x.name}</span>
                {editing ? (
                  <textarea
                    className={cx(ui.textarea, ui.autoGrow)}
                    rows={2}
                    maxLength={2000}
                    value={x.description}
                    aria-label={t('cv.descriptionLabel')}
                    onChange={(e) =>
                      update({ projects: profile.projects.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)) })
                    }
                  />
                ) : (
                  x.description && <p className={ui.body}>{x.description}</p>
                )}
                {x.tech.length > 0 && (
                  <span className={s.tagRow}>
                    {x.tech.map((tech) => (
                      <span key={tech} className={ui.tag}>
                        {tech}
                      </span>
                    ))}
                  </span>
                )}
                <Source text={x.source} compare={x.description || x.name} />
              </div>
            </div>
          ))}
        </Section>
      )}

      {profile.education.length > 0 && (
        <Section title={t('cv.education')}>
          {profile.education.map((x, i) => {
            const heading = [x.school, x.major].filter(Boolean).join(' · ');
            return (
              <div key={i} className={cx(s.entry, !x.degree && s.entrySingle)}>
                {x.degree && <span className={s.entryPeriod}>{x.degree}</span>}
                <div className={s.entryBody}>
                  {editing ? (
                    <div className={s.editGrid}>
                      <label className={ui.field}>
                        <span className={ui.label}>{t('cv.major')}</span>
                        <input
                          className={ui.input}
                          value={x.major}
                          maxLength={100}
                          onChange={(e) =>
                            update({ education: profile.education.map((y, j) => (j === i ? { ...y, major: e.target.value } : y)) })
                          }
                        />
                      </label>
                    </div>
                  ) : (
                    <span className={s.entryTitle}>{heading}</span>
                  )}
                  <Source text={x.source} compare={heading} />
                </div>
              </div>
            );
          })}
        </Section>
      )}

      {profile.certificates.length > 0 && (
        <Section title={t('cv.certificates')}>
          {profile.certificates.map((x, i) => {
            const dateStr = x.date?.replace('-', '') ? x.date.replace('-', '.') : '';
            return (
              <div key={i} className={cx(s.entry, !dateStr && s.entrySingle)}>
                {dateStr && <span className={s.entryPeriod}>{dateStr}</span>}
                <div className={s.entryBody}>
                  <span className={s.entryTitle}>{x.name}</span>
                  <Source text={x.source} compare={x.name} />
                </div>
              </div>
            );
          })}
        </Section>
      )}
    </>
  );
}
