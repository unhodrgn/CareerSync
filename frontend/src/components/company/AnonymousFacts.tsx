import ui from '@/components/common/ui.module.css';
import s from '@/components/company/company.module.css';
import { t } from '@/i18n';
import type { EmploymentType } from '@/types/job';
import type { AnonymousProfile } from '@/types/talent';

const EMPLOYMENT: EmploymentType[] = ['full_time', 'contract', 'intern'];

function Tags({ items }: { items: string[] }) {
  if (!items.length) return <span className={ui.muted}>{t('talent.none')}</span>;
  return (
    <span className={ui.chips} style={{ gap: 4 }}>
      {items.map((x) => (
        <span key={x} className={ui.tag}>
          {x}
        </span>
      ))}
    </span>
  );
}

/**
 * An anonymous seeker's verified facts (D19): only these fields exist in the type, so no name, email, school,
 * organisation, project names, dates or CV text can be shown here. Contact appears elsewhere, only after acceptance.
 */
export default function AnonymousFacts({ profile }: { profile: AnonymousProfile }) {
  const desired = [
    ...profile.desired.locations,
    ...profile.desired.employment_types.map((x) => (EMPLOYMENT.includes(x as EmploymentType) ? t(`employment.${x as EmploymentType}`) : x)),
    ...profile.desired.job_keywords,
  ];
  return (
    <dl className={s.factsGrid}>
      {profile.skills.length > 0 && (
        <div className={`${s.factCell} ${s.factsSpan}`}>
          <dt className={s.factLabel}>{t('talent.skills')}</dt>
          <dd className={s.factVal}>
            <Tags items={profile.skills} />
          </dd>
        </div>
      )}
      <div className={s.factCell}>
        <dt className={s.factLabel}>{t('talent.experience')}</dt>
        <dd className={s.factVal}>
          {profile.experience_years > 0 ? (
            t('talent.experienceValue', { n: profile.experience_years })
          ) : (
            <span className={ui.muted}>{t('talent.experienceUnverified')}</span>
          )}
        </dd>
      </div>
      {profile.education.length > 0 && (
        <div className={s.factCell}>
          <dt className={s.factLabel}>{t('talent.education')}</dt>
          <dd className={s.factVal}>{profile.education.map((e) => [e.degree, e.major].filter(Boolean).join(' · ')).join(', ')}</dd>
        </div>
      )}
      {desired.length > 0 && (
        <div className={s.factCell}>
          <dt className={s.factLabel}>{t('talent.desired')}</dt>
          <dd className={s.factVal}>{desired.join(' · ')}</dd>
        </div>
      )}
      {profile.project_techs.length > 0 && (
        <div className={s.factCell}>
          <dt className={s.factLabel}>{t('talent.projectTechs')}</dt>
          <dd className={s.factVal}>
            <Tags items={profile.project_techs} />
          </dd>
        </div>
      )}
      {profile.roles.length > 0 && (
        <div className={s.factCell}>
          <dt className={s.factLabel}>{t('talent.roles')}</dt>
          <dd className={s.factVal}>{profile.roles.join(', ')}</dd>
        </div>
      )}
      {profile.certificates.length > 0 && (
        <div className={s.factCell}>
          <dt className={s.factLabel}>{t('talent.certificates')}</dt>
          <dd className={s.factVal}>
            <Tags items={profile.certificates} />
          </dd>
        </div>
      )}
    </dl>
  );
}
