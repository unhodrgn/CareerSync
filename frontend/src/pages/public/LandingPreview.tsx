import { useId, useState } from 'react';
import { AlertIcon, CheckCircleIcon, ShieldLockIcon, SparkleIcon, VideoIcon } from '@/components/common/icons';
import { onTabListKey } from '@/components/common/tabKeys';
import { t } from '@/i18n';
import { PREVIEW_CANDIDATES, PREVIEW_CRITERIA, SEEKER_PREVIEW_CATEGORIES, SEEKER_PREVIEW_MATCH_SCORE } from './landingData';
import s from './Home.module.css';

type PreviewPerspective = 'teams' | 'seekers';

export default function LandingPreview() {
  const [perspective, setPerspective] = useState<PreviewPerspective>('teams');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>(PREVIEW_CANDIDATES[0].id);
  const baseId = useId();

  const selectedCandidate = PREVIEW_CANDIDATES.find((c) => c.id === selectedCandidateId) ?? PREVIEW_CANDIDATES[0];

  const teamsTabId = `${baseId}-tab-teams`;
  const seekersTabId = `${baseId}-tab-seekers`;
  const teamsPanelId = `${baseId}-panel-teams`;
  const seekersPanelId = `${baseId}-panel-seekers`;

  return (
    <section className={s.previewWrap} aria-label={t('landingSaas.preview.regionLabel')}>
      <div className={s.browser}>
        <div className={s.browserBar}>
          <div className={s.dots} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className={s.urlPill}>{t('landingSaas.preview.url')}</div>
          <div className={s.tabBar} role="tablist" onKeyDown={onTabListKey} aria-label={t('landingSaas.preview.regionLabel')}>
            <button
              id={teamsTabId}
              type="button"
              role="tab"
              aria-selected={perspective === 'teams'}
              tabIndex={perspective === 'teams' ? 0 : -1}
              aria-controls={teamsPanelId}
              className={perspective === 'teams' ? s.tabBtnActive : s.tabBtn}
              onClick={() => setPerspective('teams')}
            >
              {t('landingSaas.preview.tabTeams')}
            </button>
            <button
              id={seekersTabId}
              type="button"
              role="tab"
              aria-selected={perspective === 'seekers'}
              tabIndex={perspective === 'seekers' ? 0 : -1}
              aria-controls={seekersPanelId}
              className={perspective === 'seekers' ? s.tabBtnActive : s.tabBtn}
              onClick={() => setPerspective('seekers')}
            >
              {t('landingSaas.preview.tabSeekers')}
            </button>
          </div>
        </div>

        <div className={s.browserBody}>
          <div className={s.previewHeader}>
            <div className={s.mockHead}>
              <span className={s.mockTitle}>{t('landingSaas.preview.roleTitle')}</span>
            </div>
            {perspective === 'teams' && (
              <div className={s.criteriaStrip} aria-label={t('landingSaas.preview.criteriaLabel')}>
                {PREVIEW_CRITERIA.map((criterion) => (
                  <span key={criterion.id} className={s.criteriaChip}>
                    <span>{t(criterion.labelKey)}</span>
                    <span className={s.criteriaWeight}>{criterion.weight}%</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {perspective === 'teams' ? (
            <div id={teamsPanelId} role="tabpanel" aria-labelledby={teamsTabId} className={s.teamsSplit}>
              <div className={s.candList}>
                {PREVIEW_CANDIDATES.map((candidate) => {
                  const isSelected = candidate.id === selectedCandidate.id;
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      aria-pressed={isSelected}
                      className={isSelected ? s.candRowActive : s.candRow}
                      onClick={() => setSelectedCandidateId(candidate.id)}
                    >
                      <span className={s.rankTag}>{candidate.rank}</span>
                      <span className={s.avatarChip} aria-hidden="true">
                        {candidate.initials}
                      </span>
                      <div className={s.candIdentity}>
                        <div className={s.candName}>{t(candidate.nameKey)}</div>
                        <div className={s.candSub}>{t(candidate.metaKey)}</div>
                      </div>
                      <div className={s.forestScore}>{candidate.fitScore}</div>
                    </button>
                  );
                })}
              </div>

              <div className={s.inspectorPane}>
                <div className={s.inspectorTop}>
                  <div>
                    <div className={s.inspectorName}>{t(selectedCandidate.nameKey)}</div>
                    <div className={s.inspectorMeta}>{t(selectedCandidate.metaKey)}</div>
                  </div>
                  <div className={s.inspectorScoreBox}>
                    <span className={s.inspectorScoreLabel}>{t('landingSaas.preview.fitLabel')}</span>
                    <span className={s.inspectorScoreVal}>{selectedCandidate.fitScore}</span>
                  </div>
                </div>

                <div className={s.inspectorBlock}>
                  {PREVIEW_CRITERIA.map((criterion) => {
                    const score = selectedCandidate.scores[criterion.id] ?? 0;
                    return (
                      <div key={criterion.id} className={s.lightBarRow}>
                        <span className={s.lightBarLabel}>{t(criterion.labelKey)}</span>
                        <div className={s.lightBarTrack}>
                          <div className={s.lightBarFill} style={{ transform: `scaleX(${score / 100})` }} />
                        </div>
                        <span className={s.lightBarVal}>{score}</span>
                      </div>
                    );
                  })}
                </div>

                <div className={s.quoteCallout}>
                  <span className={s.calloutTag}>
                    <CheckCircleIcon width={14} height={14} />
                    <span>{t('landingSaas.preview.evidenceLabel')}</span>
                  </span>
                  <p className={s.calloutText}>“{t(selectedCandidate.quoteKey)}”</p>
                </div>

                <div className={s.verifyCallout}>
                  <span className={s.verifyTag}>
                    <AlertIcon width={14} height={14} />
                    <span>{t('landingSaas.preview.verifyLabel')}</span>
                  </span>
                  <p className={s.verifyText}>{t(selectedCandidate.verifyKey)}</p>
                </div>

                <p className={s.previewFootnote}>
                  <ShieldLockIcon width={14} height={14} />
                  <span>{t('landingSaas.preview.humanNote')}</span>
                </p>
              </div>
            </div>
          ) : (
            <div id={seekersPanelId} role="tabpanel" aria-labelledby={seekersTabId} className={s.seekerSplit}>
              <div className={s.matchForestBox}>
                <div className={s.matchBoxLabel}>{t('landingSaas.preview.seeker.matchTitle')}</div>
                <div className={s.matchBoxScoreRow}>
                  <span className={s.matchBoxNum}>{SEEKER_PREVIEW_MATCH_SCORE}</span>
                  <span className={s.matchBoxUnit}>{t('landingSaas.preview.seeker.pointsUnit')}</span>
                </div>
                <span className={s.matchBandPill}>{t('landingSaas.preview.seeker.band')}</span>
              </div>

              <div className={s.seekerDetailPane}>
                <div className={s.seekerSectionHead}>
                  <SparkleIcon width={15} height={15} />
                  <span>{t('landingSaas.preview.seeker.categoriesTitle')}</span>
                </div>

                <div className={s.inspectorBlock}>
                  {SEEKER_PREVIEW_CATEGORIES.map((category) => (
                    <div key={category.id} className={s.lightBarRow}>
                      <span className={s.lightBarLabel}>{t(category.labelKey)}</span>
                      <div className={s.lightBarTrack}>
                        <div className={s.lightBarFill} style={{ transform: `scaleX(${category.score / 100})` }} />
                      </div>
                      <span className={s.lightBarVal}>{category.score}</span>
                    </div>
                  ))}
                </div>

                <div className={s.verifyCallout}>
                  <span className={s.verifyTag}>
                    <AlertIcon width={14} height={14} />
                    <span>{t('landingSaas.preview.seeker.gapLabel')}</span>
                  </span>
                  <p className={s.verifyText}>{t('landingSaas.preview.seeker.gapValue')}</p>
                </div>

                <div className={s.prepRow}>
                  <VideoIcon width={16} height={16} className={s.prepIcon} />
                  <div>
                    <div className={s.prepTitle}>{t('landingSaas.preview.seeker.prepTitle')}</div>
                    <div className={s.prepDesc}>{t('landingSaas.preview.seeker.prepDesc')}</div>
                  </div>
                </div>

                <p className={s.previewFootnote}>
                  <ShieldLockIcon width={14} height={14} />
                  <span>{t('landingSaas.preview.seeker.privacyNote')}</span>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
