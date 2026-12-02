import { useId, useState } from 'react';
import { Link } from 'react-router';
import { homeFor, useAuth } from '@/auth/AuthContext';
import BrandLogo from '@/components/common/BrandLogo';
import LanguageSwitcher from '@/components/common/LanguageSwitcher';
import {
  AlertIcon,
  ArrowRightIcon,
  ChartIcon,
  CheckCircleIcon,
  CheckIcon,
  DocumentIcon,
  ListIcon,
  PlusIcon,
  ShieldLockIcon,
  UsersIcon,
  VideoIcon,
  XIcon,
} from '@/components/common/icons';
import { t, useLocale, type MessageKey } from '@/i18n';
import { paths } from '@/routes/paths';
import applicantRankingShot from '@/assets/landing/applicant-ranking.webp';
import cvEvidenceShot from '@/assets/landing/cv-evidence.webp';
import matchDetailShot from '@/assets/landing/match-detail.webp';
import recruiterWorkspaceShot from '@/assets/landing/recruiter-workspace.webp';
import seekerWorkspaceShot from '@/assets/landing/seeker-workspace.webp';
import LandingPreview from './LandingPreview';
import { COMPARE_ITEMS, LANDING_FAQS, PRODUCT_RULES, WALKTHROUGH_METRICS } from './landingData';
import {
  AnimatePresence,
  CountUp,
  EASE_OUT,
  HeroRise,
  LandingMotionProvider,
  Parallax,
  Reveal,
  ScrollFillText,
  TiltCard,
  WordCycler,
  WordReveal,
  m,
  useAutoAdvance,
} from './landingMotion';
import s from './Home.module.css';

const HERO_BADGES = [
  { key: 'landingSaas.trust.quotes', Icon: CheckCircleIcon },
  { key: 'landingSaas.trust.pii', Icon: ShieldLockIcon },
  { key: 'landingSaas.trust.human', Icon: UsersIcon },
] as const;

const TRUST_ITEMS = [
  { key: 'landingSaas.trust.pii', Icon: ShieldLockIcon },
  { key: 'landingSaas.trust.quotes', Icon: CheckCircleIcon },
  { key: 'landingSaas.trust.legal', Icon: AlertIcon },
  { key: 'landingSaas.trust.human', Icon: UsersIcon },
  { key: 'landingSaas.trust.interviews', Icon: VideoIcon },
] as const;

const BENTO_BARS = [
  { labelKey: 'landingSaas.preview.criterion1', score: 96 },
  { labelKey: 'landingSaas.preview.criterion2', score: 94 },
  { labelKey: 'landingSaas.preview.criterion3', score: 80 },
] as const;

const STEPS: { titleKey: MessageKey; descKey: MessageKey }[] = [
  { titleKey: 'landingSaas.steps.s1.title', descKey: 'landingSaas.steps.s1.desc' },
  { titleKey: 'landingSaas.steps.s2.title', descKey: 'landingSaas.steps.s2.desc' },
  { titleKey: 'landingSaas.steps.s3.title', descKey: 'landingSaas.steps.s3.desc' },
];

const COMPARE_SIDES = ['after', 'before'] as const;
const STEP_INTERVAL_MS = 4500;

function SectionLabel({ children }: { children: string }) {
  return <span className={s.sectionLabel}>{children}</span>;
}

function Shot({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return (
    <div className={className ? `${s.shotFrame} ${className}` : s.shotFrame}>
      <img src={src} alt={alt} className={s.shotImg} loading="lazy" decoding="async" />
    </div>
  );
}

function AutoPlayToggle({ running, onToggle }: { running: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={s.autoToggle}
      aria-label={running ? t('landingSaas.motion.pause') : t('landingSaas.motion.play')}
      aria-pressed={!running}
      onClick={onToggle}
    >
      <span className={running ? s.pauseGlyph : s.playGlyph} aria-hidden="true" />
    </button>
  );
}

function heroIn(delay: number) {
  return {
    initial: { opacity: 0, y: 24, filter: 'blur(8px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 0.8, delay, ease: EASE_OUT },
  };
}

export default function Home() {
  return (
    <LandingMotionProvider>
      <HomeContent />
    </LandingMotionProvider>
  );
}

function HomeContent() {
  useLocale();
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const faqBaseId = useId();
  const compare = useAutoAdvance(COMPARE_SIDES.length, 5000);
  const steps = useAutoAdvance(STEPS.length, STEP_INTERVAL_MS);

  const workspaceHref = user ? homeFor(user.role) : `${paths.register}?role=company`;
  const navPrimaryHref = user ? homeFor(user.role) : paths.register;
  const navPrimaryLabel = user
    ? t('landingSaas.nav.openWorkspace')
    : t('landingSaas.nav.getStarted');

  const closeMobileMenu = () => setMobileMenuOpen(false);
  const compareSide = COMPARE_SIDES[compare.index];
  const compareKeys = COMPARE_ITEMS[compareSide];
  const depthWords = [
    t('landingSaas.depth.intro'),
    t('landingSaas.depth.applied'),
    t('landingSaas.depth.deep'),
  ];

  return (
    <div className={s.landing}>
      <a href="#main-content" className={s.skipLink}>
        {t('shell.skip')}
      </a>

      <m.div
        className={s.navWrap}
        initial={{ opacity: 0, y: -24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: EASE_OUT }}
      >
        <header className={s.nav}>
          <Link to={paths.home} className={s.brand} aria-label={t('landing.home')}>
            <BrandLogo variant="full" height={24} decorative />
          </Link>

          <nav className={s.navLinks} aria-label={t('landingSaas.nav.aria')}>
            <a href="#product">{t('landingSaas.nav.product')}</a>
            <a href="#teams">{t('landingSaas.nav.teams')}</a>
            <a href="#candidates">{t('landingSaas.nav.candidates')}</a>
            <a href="#how-it-works">{t('landingSaas.nav.howItWorks')}</a>
            <a href="#faq">{t('landingSaas.nav.faq')}</a>
          </nav>

          <div className={s.navActions}>
            <LanguageSwitcher variant="landing" />
            {!user && (
              <Link to={paths.login} className={s.navLoginLink}>
                {t('shell.login')}
              </Link>
            )}
            <Link to={navPrimaryHref} className={s.navCta}>
              <span>{navPrimaryLabel}</span>
              <span className={s.btnArrow} aria-hidden="true">
                <ArrowRightIcon width={14} height={14} />
              </span>
            </Link>
            <button
              type="button"
              className={s.menuToggle}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-nav"
              aria-label={
                mobileMenuOpen
                  ? t('landingSaas.nav.menuClose')
                  : t('landingSaas.nav.menuOpen')
              }
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              {mobileMenuOpen ? <XIcon width={20} height={20} /> : <ListIcon width={20} height={20} />}
            </button>
          </div>

          <AnimatePresence>
            {mobileMenuOpen && (
              <m.nav
                key="mobile-nav"
                id="landing-mobile-nav"
                className={s.mobileNav}
                aria-label={t('landingSaas.nav.aria')}
                initial={{ opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
              >
                <a href="#product" onClick={closeMobileMenu}>
                  {t('landingSaas.nav.product')}
                </a>
                <a href="#teams" onClick={closeMobileMenu}>
                  {t('landingSaas.nav.teams')}
                </a>
                <a href="#candidates" onClick={closeMobileMenu}>
                  {t('landingSaas.nav.candidates')}
                </a>
                <a href="#how-it-works" onClick={closeMobileMenu}>
                  {t('landingSaas.nav.howItWorks')}
                </a>
                <a href="#faq" onClick={closeMobileMenu}>
                  {t('landingSaas.nav.faq')}
                </a>
                {!user && (
                  <Link to={paths.login} onClick={closeMobileMenu}>
                    {t('shell.login')}
                  </Link>
                )}
              </m.nav>
            )}
          </AnimatePresence>
        </header>
      </m.div>

      <main id="main-content" tabIndex={-1} className={s.mainContent}>
        {/* ── Hero ── */}
        <div className={s.heroStage}>
          <m.span
            className={s.heroBlobA}
            aria-hidden="true"
            animate={{ x: [0, 40, 0], y: [0, 24, 0] }}
            transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          />
          <m.span
            className={s.heroBlobB}
            aria-hidden="true"
            animate={{ x: [0, -36, 0], y: [0, -18, 0] }}
            transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
          />

          <section className={s.hero}>
            <h1 className={s.heroTitle}>
              <span className={s.heroWord}>
                <WordReveal text={t('landingSaas.hero.word1')} />
              </span>
              <m.span
                className={s.aiTile}
                initial={{ opacity: 0, scale: 0.4, rotate: -40 }}
                animate={{ opacity: 1, scale: 1, rotate: -8 }}
                transition={{ type: 'spring', stiffness: 160, damping: 12, delay: 0.25 }}
              >
                <m.span
                  className={s.aiTileInner}
                  animate={{ y: [0, -6, 0], rotate: [0, 4, 0] }}
                  transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut', delay: 1.2 }}
                >
                  {t('landingSaas.hero.aiTile')}
                </m.span>
              </m.span>
              <span className={s.heroWord}>
                <WordReveal text={t('landingSaas.hero.word2')} />
              </span>
            </h1>
            <m.p className={s.heroLead} {...heroIn(0.35)}>
              {t('landingSaas.hero.title')}
            </m.p>
            <m.p className={s.heroSub} {...heroIn(0.45)}>
              {t('landingSaas.hero.sub')}
            </m.p>
            <m.div className={s.heroActions} {...heroIn(0.55)}>
              <Link to={navPrimaryHref} className={s.ctaBtnLg}>
                <span>{navPrimaryLabel}</span>
                <span className={s.btnArrow} aria-hidden="true">
                  <ArrowRightIcon width={16} height={16} />
                </span>
              </Link>
              <Link to={paths.jobs} className={s.secondaryBtnLg}>
                {t('landingSaas.hero.ctaSecondary')}
              </Link>
            </m.div>
            <m.ul className={s.heroBadges} aria-label={t('landingSaas.trust.aria')} {...heroIn(0.65)}>
              {HERO_BADGES.map(({ key, Icon }) => (
                <li key={key} className={s.heroBadge}>
                  <Icon width={16} height={16} className={s.heroBadgeIcon} />
                  <span>{t(key)}</span>
                </li>
              ))}
            </m.ul>
          </section>

          <HeroRise className={s.heroPreview}>
            <LandingPreview />
          </HeroRise>
        </div>

        {/* ── Before / After ── */}
        <section id="product" className={s.section}>
          <Reveal className={s.sectionHead}>
            <SectionLabel>{t('landingSaas.label.compare')}</SectionLabel>
            <h2 className={s.sectionHeading}>
              <ScrollFillText text={t('landingSaas.compare.heading')} />
            </h2>
          </Reveal>

          <Reveal className={s.compareStage} delay={0.1}>
            <div {...compare.hoverProps} className={s.compareInner}>
              <div className={s.compareToggle} role="group" aria-label={t('landingSaas.compare.toggleAria')}>
                <button
                  type="button"
                  aria-pressed={compareSide === 'before'}
                  className={compareSide === 'before' ? s.toggleBtnActive : s.toggleBtn}
                  onClick={() => compare.choose(1)}
                >
                  {t('landingSaas.compare.beforeTitle')}
                </button>
                <m.span
                  className={s.toggleKnob}
                  aria-hidden="true"
                  animate={{ rotate: compareSide === 'after' ? 0 : -180 }}
                  transition={{ type: 'spring', stiffness: 140, damping: 14 }}
                >
                  <BrandLogo variant="brandmark" height={15} decorative />
                </m.span>
                <button
                  type="button"
                  aria-pressed={compareSide === 'after'}
                  className={compareSide === 'after' ? s.toggleBtnActive : s.toggleBtn}
                  onClick={() => compare.choose(0)}
                >
                  {t('landingSaas.compare.afterTitle')}
                </button>
              </div>

              <div className={s.compareCardSlot}>
                <AnimatePresence mode="wait" initial={false}>
                  <m.article
                    key={compareSide}
                    className={compareSide === 'after' ? s.compareCardAfter : s.compareCardBefore}
                    initial={{ opacity: 0, rotateX: -12, y: 24 }}
                    animate={{ opacity: 1, rotateX: 0, y: 0 }}
                    exit={{ opacity: 0, rotateX: 12, y: -24 }}
                    transition={{ duration: 0.45, ease: EASE_OUT }}
                    style={{ transformPerspective: 1200 }}
                  >
                    <h3 className={s.compareTitle}>
                      {compareSide === 'after'
                        ? t('landingSaas.compare.afterTitle')
                        : t('landingSaas.compare.beforeTitle')}
                    </h3>
                    <ul className={s.compareList}>
                      {compareKeys.map((key, idx) => (
                        <m.li
                          key={key}
                          initial={{ opacity: 0, x: -16 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.4, delay: 0.12 + idx * 0.08, ease: EASE_OUT }}
                        >
                          {compareSide === 'after' ? (
                            <CheckIcon width={18} height={18} className={s.iconAfter} />
                          ) : (
                            <XIcon width={18} height={18} className={s.iconBefore} />
                          )}
                          <span>{t(key)}</span>
                        </m.li>
                      ))}
                    </ul>
                  </m.article>
                </AnimatePresence>
                <div className={s.compareControls}>
                  <AutoPlayToggle running={compare.running} onToggle={compare.togglePaused} />
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── Feature bento ── */}
        <section id="teams" className={s.section}>
          <Reveal className={s.sectionHeadSplit}>
            <div>
              <SectionLabel>{t('landingSaas.label.features')}</SectionLabel>
              <h2 className={s.sectionHeadingLeft}>
                <ScrollFillText text={t('landingSaas.bento.heading')} />
              </h2>
            </div>
            <Link to={workspaceHref} className={s.darkPillBtn}>
              <span>{user ? t('landingSaas.nav.openWorkspace') : t('landingSaas.bottom.ctaPrimary')}</span>
              <span className={s.btnArrowLight} aria-hidden="true">
                <ArrowRightIcon width={14} height={14} />
              </span>
            </Link>
          </Reveal>

          <div className={s.bentoGrid}>
            <Reveal className={s.bentoWide}>
              <div className={s.bentoText}>
                <div className={s.bentoHead}>
                  <ChartIcon width={20} height={20} className={s.bentoIcon} />
                  <h3 className={s.bentoTitle}>{t('landingSaas.bento.card1.title')}</h3>
                </div>
                <p className={s.bentoDesc}>{t('landingSaas.bento.card1.desc')}</p>
              </div>
              <Parallax distance={18} className={s.bentoShot}>
                <Shot src={applicantRankingShot} alt={t('landingSaas.shot.ranking')} />
              </Parallax>
            </Reveal>

            <Reveal className={s.bentoNarrow} delay={0.1}>
              <div className={s.bentoHead}>
                <DocumentIcon width={20} height={20} className={s.bentoIcon} />
                <h3 className={s.bentoTitle}>{t('landingSaas.bento.card2.title')}</h3>
              </div>
              <p className={s.bentoDesc}>{t('landingSaas.bento.card2.desc')}</p>
              <div className={s.bentoBreakdown}>
                {BENTO_BARS.map((bar, idx) => (
                  <div key={bar.labelKey} className={s.barRow}>
                    <span className={s.barLabel}>{t(bar.labelKey)}</span>
                    <div className={s.barTrack}>
                      <m.div
                        className={s.barFill}
                        style={{ width: `${bar.score}%`, originX: 0 }}
                        initial={{ scaleX: 0 }}
                        whileInView={{ scaleX: 1 }}
                        viewport={{ once: true, amount: 0.8 }}
                        transition={{ duration: 1, delay: 0.2 + idx * 0.15, ease: EASE_OUT }}
                      />
                    </div>
                    <span className={s.barNum}>
                      <CountUp value={String(bar.score)} />
                    </span>
                  </div>
                ))}
              </div>
            </Reveal>

            <Reveal className={s.bentoDark}>
              <div className={s.bentoHead}>
                <VideoIcon width={20} height={20} className={s.bentoIconLight} />
                <h3 className={s.bentoTitleLight}>{t('landingSaas.bento.card3.title')}</h3>
              </div>
              <p className={s.bentoDescLight}>{t('landingSaas.bento.card3.desc')}</p>
              <WordCycler words={depthWords} />
              <span className={s.srOnly}>{t('landingSaas.rules.r4Label')}</span>
            </Reveal>

            <Reveal id="candidates" className={s.bentoWideAlt} delay={0.1}>
              <Parallax distance={18} className={s.bentoShot}>
                <Shot src={matchDetailShot} alt={t('landingSaas.shot.match')} />
              </Parallax>
              <div className={s.bentoText}>
                <div className={s.bentoHead}>
                  <UsersIcon width={20} height={20} className={s.bentoIcon} />
                  <h3 className={s.bentoTitle}>{t('landingSaas.bento.card4.title')}</h3>
                </div>
                <p className={s.bentoDesc}>{t('landingSaas.bento.card4.desc')}</p>
                <Link to={paths.jobs} className={s.emeraldLink}>
                  <span>{t('landingSaas.bento.card4.cta')}</span>
                  <ArrowRightIcon width={15} height={15} />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Two workspaces ── */}
        <section className={s.skyBand}>
          <div className={s.sectionInner}>
            <Reveal className={s.sectionHead}>
              <SectionLabel>{t('landingSaas.label.workspaces')}</SectionLabel>
              <h2 className={s.sectionHeading}>
                <ScrollFillText text={t('landingSaas.workspaces.heading')} />
              </h2>
              <p className={s.sectionSub}>{t('landingSaas.workspaces.sub')}</p>
            </Reveal>

            <div className={s.workspaceGrid}>
              <Reveal>
                <TiltCard className={s.workspaceCard}>
                  <Shot src={recruiterWorkspaceShot} alt={t('landingSaas.shot.recruiter')} />
                  <div className={s.workspaceText}>
                    <h3 className={s.workspaceTitle}>{t('landingSaas.footer.forTeams')}</h3>
                    <p className={s.bentoDesc}>{t('landingSaas.workspaces.teamsDesc')}</p>
                    <Link to={`${paths.register}?role=company`} className={s.emeraldLink}>
                      <span>{t('landingSaas.bottom.ctaPrimary')}</span>
                      <ArrowRightIcon width={15} height={15} />
                    </Link>
                  </div>
                </TiltCard>
              </Reveal>
              <Reveal delay={0.15}>
                <TiltCard className={s.workspaceCard}>
                  <Shot src={seekerWorkspaceShot} alt={t('landingSaas.shot.seeker')} />
                  <div className={s.workspaceText}>
                    <h3 className={s.workspaceTitle}>{t('landingSaas.footer.forSeekers')}</h3>
                    <p className={s.bentoDesc}>{t('landingSaas.workspaces.seekersDesc')}</p>
                    <Link to={`${paths.register}?role=seeker`} className={s.emeraldLink}>
                      <span>{t('landingSaas.nav.getStarted')}</span>
                      <ArrowRightIcon width={15} height={15} />
                    </Link>
                  </div>
                </TiltCard>
              </Reveal>
            </div>
          </div>
        </section>

        {/* ── How it works + demo scenario ── */}
        <section id="how-it-works" className={s.section}>
          <div className={s.stepsLayout}>
            <Reveal className={s.stepsIntro}>
              <SectionLabel>{t('landingSaas.steps.heading')}</SectionLabel>
              <h2 className={s.sectionHeadingLeft}>{t('landingSaas.walkthrough.title')}</h2>
              <p className={s.sectionSubLeft}>{t('landingSaas.walkthrough.desc')}</p>
              <div className={s.statsGrid}>
                {WALKTHROUGH_METRICS.map((metric) => (
                  <div key={metric.labelKey} className={s.statTile}>
                    <div className={s.statVal}>
                      <CountUp value={t(metric.valKey)} />
                    </div>
                    <div className={s.statLabel}>{t(metric.labelKey)}</div>
                  </div>
                ))}
              </div>
              <span className={s.scenarioPill}>{t('landingSaas.walkthrough.badge')}</span>
            </Reveal>

            <Reveal delay={0.1}>
              <div {...steps.hoverProps}>
                <ol className={s.stepsList}>
                  {STEPS.map((step, idx) => {
                    const active = steps.index === idx;
                    return (
                      <li key={step.titleKey}>
                        <button
                          type="button"
                          aria-pressed={active}
                          className={active ? s.stepCardActive : s.stepCard}
                          onClick={() => steps.choose(idx)}
                        >
                          <span className={s.stepBadge}>{String(idx + 1).padStart(2, '0')}</span>
                          <span className={s.stepBody}>
                            <span className={s.stepTitle}>{t(step.titleKey)}</span>
                            <span className={s.stepDesc}>{t(step.descKey)}</span>
                          </span>
                          {active && steps.running && !steps.hovered && (
                            <m.span
                              key={`progress-${idx}`}
                              className={s.stepProgress}
                              aria-hidden="true"
                              style={{ originX: 0 }}
                              initial={{ scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: STEP_INTERVAL_MS / 1000, ease: 'linear' }}
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <div className={s.stepsControls}>
                  <AutoPlayToggle running={steps.running} onToggle={steps.togglePaused} />
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ── Privacy & trust ── */}
        <section className={s.section}>
          <div className={s.trustLayout}>
            <Reveal>
              <SectionLabel>{t('landingSaas.label.trust')}</SectionLabel>
              <h2 className={s.sectionHeadingLeft}>
                <ScrollFillText text={t('landingSaas.trustSection.heading')} />
              </h2>
              <p className={s.sectionSubLeft}>{t('landingSaas.trustSection.sub')}</p>
              <ul className={s.trustList} aria-label={t('landingSaas.trust.aria')}>
                {TRUST_ITEMS.map(({ key, Icon }, idx) => (
                  <m.li
                    key={key}
                    className={s.trustItem}
                    initial={{ opacity: 0, x: -20 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.8 }}
                    transition={{ duration: 0.5, delay: idx * 0.08, ease: EASE_OUT }}
                  >
                    <span className={s.trustIconWrap}>
                      <Icon width={16} height={16} />
                    </span>
                    <span>{t(key)}</span>
                  </m.li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={0.15}>
              <Parallax distance={28}>
                <Shot src={cvEvidenceShot} alt={t('landingSaas.shot.evidence')} className={s.trustShot} />
              </Parallax>
            </Reveal>
          </div>
        </section>

        {/* ── Product rules: sticky stacked cards ── */}
        <section className={s.section}>
          <div className={s.rulesLayout}>
            <Reveal className={s.rulesIntro}>
              <SectionLabel>{t('landingSaas.label.rules')}</SectionLabel>
              <h2 className={s.sectionHeadingLeft}>
                <ScrollFillText text={t('landingSaas.rules.heading')} />
              </h2>
              <p className={s.sectionSubLeft}>{t('landingSaas.rules.sub')}</p>
            </Reveal>
            <div className={s.rulesStack}>
              {PRODUCT_RULES.map((rule, idx) => (
                <m.article
                  key={rule.labelKey}
                  className={idx === 1 ? s.ruleCardAccent : idx === 2 ? s.ruleCardDark : s.ruleCard}
                  style={{ top: `${120 + idx * 28}px` }}
                  initial={{ opacity: 0, y: 60, scale: 0.94 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.7, ease: EASE_OUT }}
                >
                  <div className={s.ruleVal}>
                    <CountUp value={t(rule.valKey)} />
                  </div>
                  <p className={s.ruleLabel}>{t(rule.labelKey)}</p>
                </m.article>
              ))}
            </div>
          </div>
        </section>

        {/* ── Quote ── */}
        <section className={s.quoteBand}>
          <p className={s.quoteText}>
            <WordReveal text={`“${t('landingSaas.quote')}”`} onView />
          </p>
        </section>

        {/* ── FAQ ── */}
        <section id="faq" className={s.section}>
          <div className={s.faqLayout}>
            <Reveal>
              <SectionLabel>{t('landingSaas.nav.faq')}</SectionLabel>
              <h2 className={s.faqHeading}>{t('landingSaas.faq.heading')}</h2>
            </Reveal>
            <Reveal className={s.faqList} delay={0.1}>
              {LANDING_FAQS.map((item, idx) => {
                const open = openFaq === idx;
                const answerId = `${faqBaseId}-ans-${idx}`;
                return (
                  <div key={item.qKey} className={open ? s.faqItemOpen : s.faqItem}>
                    <button
                      type="button"
                      className={s.faqBtn}
                      aria-expanded={open}
                      aria-controls={answerId}
                      onClick={() => setOpenFaq(open ? -1 : idx)}
                    >
                      <span>{t(item.qKey)}</span>
                      <m.span
                        className={open ? s.faqIconOpen : s.faqIcon}
                        aria-hidden="true"
                        animate={{ rotate: open ? 45 : 0 }}
                        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                      >
                        <PlusIcon width={16} height={16} />
                      </m.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {open && (
                        <m.div
                          key="answer"
                          id={answerId}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.3, ease: EASE_OUT }}
                          style={{ overflow: 'hidden' }}
                        >
                          <p className={s.faqAns}>{t(item.aKey)}</p>
                        </m.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </Reveal>
          </div>
        </section>
      </main>

      {/* ── Closing CTA + footer on one sky stage ── */}
      <div className={s.closingStage}>
        <m.span
          className={s.closingBlob}
          aria-hidden="true"
          animate={{ x: [0, 60, 0], scale: [1, 1.08, 1] }}
          transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        />
        <section className={s.bottomCta}>
          <h2 className={s.bottomTitle}>
            <WordReveal text={t('landingSaas.bottom.title')} onView />
          </h2>
          <Reveal delay={0.2}>
            <p className={s.bottomSub}>{t('landingSaas.bottom.sub')}</p>
            <div className={s.heroActions}>
              <Link to={workspaceHref} className={s.ctaBtnLg}>
                <span>
                  {user ? t('landingSaas.nav.openWorkspace') : t('landingSaas.bottom.ctaPrimary')}
                </span>
                <span className={s.btnArrow} aria-hidden="true">
                  <ArrowRightIcon width={16} height={16} />
                </span>
              </Link>
              <Link to={paths.jobs} className={s.secondaryBtnLg}>
                {t('landingSaas.bottom.ctaSecondary')}
              </Link>
            </div>
          </Reveal>
        </section>

        <Reveal className={s.footer}>
          <footer>
            <div className={s.footerGrid}>
              <div className={s.footerBrandCol}>
                <Link to={paths.home} className={s.brand} aria-label={t('landing.home')}>
                  <BrandLogo variant="full" height={24} decorative />
                </Link>
                <p className={s.footerDesc}>{t('landingSaas.footer.desc')}</p>
              </div>

              <div className={s.footerCol}>
                <h3 className={s.footerColTitle}>{t('landingSaas.footer.colProduct')}</h3>
                <a href="#product">{t('landingSaas.nav.product')}</a>
                <a href="#how-it-works">{t('landingSaas.nav.howItWorks')}</a>
                <a href="#faq">{t('landingSaas.nav.faq')}</a>
              </div>

              <div className={s.footerCol}>
                <h3 className={s.footerColTitle}>{t('landingSaas.footer.colWorkspaces')}</h3>
                <Link to={`${paths.register}?role=company`}>{t('landingSaas.footer.forTeams')}</Link>
                <Link to={`${paths.register}?role=seeker`}>{t('landingSaas.footer.forSeekers')}</Link>
                <Link to={paths.jobs}>{t('landingSaas.footer.browseJobs')}</Link>
                <Link to={paths.login}>{t('shell.login')}</Link>
              </div>

              <div className={s.footerCol}>
                <h3 className={s.footerColTitle}>{t('landingSaas.footer.colTrust')}</h3>
                <span className={s.footerPlain}>{t('landingSaas.footer.trust1')}</span>
                <span className={s.footerPlain}>{t('landingSaas.footer.trust2')}</span>
                <span className={s.footerPlain}>{t('landingSaas.footer.trust3')}</span>
              </div>
            </div>

            <div className={s.footerBottom}>
              <span>{t('landingSaas.footer.copyright')}</span>
            </div>
          </footer>
        </Reveal>
      </div>
    </div>
  );
}
