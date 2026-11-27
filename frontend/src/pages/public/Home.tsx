import { useId, useState } from 'react';
import { Link } from 'react-router';
import { homeFor, useAuth } from '@/auth/AuthContext';
import {
  AlertIcon,
  ArrowRightIcon,
  ChartIcon,
  CheckCircleIcon,
  CheckIcon,
  DocumentIcon,
  ListIcon,
  LogoMark,
  PlusIcon,
  ShieldLockIcon,
  UsersIcon,
  VideoIcon,
  XIcon,
} from '@/components/common/icons';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';
import LandingPreview from './LandingPreview';
import { LANDING_FAQS } from './landingData';
import s from './Home.module.css';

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

export default function Home() {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const faqBaseId = useId();

  const workspaceHref = user ? homeFor(user.role) : `${paths.register}?role=company`;
  const navPrimaryHref = user ? homeFor(user.role) : paths.register;
  const navPrimaryLabel = user
    ? t('landingSaas.nav.openWorkspace')
    : t('landingSaas.nav.getStarted');

  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <div className={s.landing}>
      <a href="#main-content" className={s.skipLink}>
        {t('shell.skip')}
      </a>

      <div className={s.navWrap}>
        <header className={s.nav}>
          <Link to={paths.home} className={s.brand}>
            <LogoMark width={28} height={28} />
            <span>{t('app.name')}</span>
          </Link>

          <nav className={s.navLinks} aria-label={t('landingSaas.nav.aria')}>
            <a href="#product">{t('landingSaas.nav.product')}</a>
            <a href="#teams">{t('landingSaas.nav.teams')}</a>
            <a href="#candidates">{t('landingSaas.nav.candidates')}</a>
            <a href="#how-it-works">{t('landingSaas.nav.howItWorks')}</a>
            <a href="#faq">{t('landingSaas.nav.faq')}</a>
          </nav>

          <div className={s.navActions}>
            {!user && (
              <Link to={paths.login} className={s.navLoginLink}>
                {t('shell.login')}
              </Link>
            )}
            <Link to={navPrimaryHref} className={s.ctaBtn}>
              {navPrimaryLabel}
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
        </header>

        {mobileMenuOpen && (
          <nav
            id="landing-mobile-nav"
            className={s.mobileNav}
            aria-label={t('landingSaas.nav.aria')}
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
          </nav>
        )}
      </div>

      <main id="main-content" tabIndex={-1} className={s.mainContent}>
        <div className={s.heroStage}>
          <section className={s.hero}>
            <h1 className={s.heroTitle}>{t('landingSaas.hero.title')}</h1>
            <p className={s.heroSub}>{t('landingSaas.hero.sub')}</p>
            <div className={s.heroActions}>
              <Link to={navPrimaryHref} className={s.ctaBtnLg}>
                <span>{navPrimaryLabel}</span>
                <ArrowRightIcon width={16} height={16} />
              </Link>
              <Link to={paths.jobs} className={s.secondaryBtnLg}>
                {t('landingSaas.hero.ctaSecondary')}
              </Link>
            </div>
            <p className={s.heroMeta}>{t('landingSaas.hero.trust')}</p>
          </section>

          <LandingPreview />
        </div>

        <section className={s.trustStripWrap} aria-label={t('landingSaas.trust.aria')}>
          <div className={s.trustStrip}>
            {TRUST_ITEMS.map(({ key, Icon }) => (
              <div key={key} className={s.trustItem}>
                <Icon width={16} height={16} className={s.trustIcon} />
                <span>{t(key)}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="product" className={s.section}>
          <h2 className={s.sectionHeading}>{t('landingSaas.compare.heading')}</h2>
          <div className={s.compareGrid}>
            <article className={s.darkCard}>
              <h3 className={s.compareTitleMuted}>{t('landingSaas.compare.beforeTitle')}</h3>
              <ul className={s.compareList}>
                <li>
                  <XIcon width={16} height={16} className={s.iconMuted} />
                  <span>{t('landingSaas.compare.before1')}</span>
                </li>
                <li>
                  <XIcon width={16} height={16} className={s.iconMuted} />
                  <span>{t('landingSaas.compare.before2')}</span>
                </li>
                <li>
                  <XIcon width={16} height={16} className={s.iconMuted} />
                  <span>{t('landingSaas.compare.before3')}</span>
                </li>
              </ul>
            </article>

            <article className={s.darkCardAccent}>
              <h3 className={s.compareTitleAccent}>{t('landingSaas.compare.afterTitle')}</h3>
              <ul className={s.compareList}>
                <li>
                  <CheckIcon width={16} height={16} className={s.iconEmerald} />
                  <span>{t('landingSaas.compare.after1')}</span>
                </li>
                <li>
                  <CheckIcon width={16} height={16} className={s.iconEmerald} />
                  <span>{t('landingSaas.compare.after2')}</span>
                </li>
                <li>
                  <CheckIcon width={16} height={16} className={s.iconEmerald} />
                  <span>{t('landingSaas.compare.after3')}</span>
                </li>
              </ul>
            </article>
          </div>
        </section>

        <section id="teams" className={s.section}>
          <h2 className={s.sectionHeading}>{t('landingSaas.bento.heading')}</h2>
          <div className={s.bentoGrid}>
            <article className={s.bentoWide}>
              <div className={s.bentoHead}>
                <ChartIcon width={20} height={20} className={s.bentoIcon} />
                <h3 className={s.bentoTitle}>{t('landingSaas.bento.card1.title')}</h3>
              </div>
              <p className={s.bentoDesc}>{t('landingSaas.bento.card1.desc')}</p>
              <div className={s.bentoBreakdown}>
                {BENTO_BARS.map((bar) => (
                  <div key={bar.labelKey} className={s.barRow}>
                    <span>{t(bar.labelKey)}</span>
                    <div className={s.barTrack}>
                      <div className={s.barFill} style={{ width: `${bar.score}%` }} />
                    </div>
                    <span className={s.barNum}>{bar.score}</span>
                  </div>
                ))}
              </div>
            </article>

            <article className={s.bentoNarrow}>
              <div className={s.bentoHead}>
                <DocumentIcon width={20} height={20} className={s.bentoIcon} />
                <h3 className={s.bentoTitle}>{t('landingSaas.bento.card2.title')}</h3>
              </div>
              <p className={s.bentoDesc}>{t('landingSaas.bento.card2.desc')}</p>
            </article>

            <article className={s.bentoNarrow}>
              <div className={s.bentoHead}>
                <VideoIcon width={20} height={20} className={s.bentoIcon} />
                <h3 className={s.bentoTitle}>{t('landingSaas.bento.card3.title')}</h3>
              </div>
              <p className={s.bentoDesc}>{t('landingSaas.bento.card3.desc')}</p>
            </article>

            <article id="candidates" className={s.bentoWide}>
              <div className={s.bentoHead}>
                <UsersIcon width={20} height={20} className={s.bentoIcon} />
                <h3 className={s.bentoTitle}>{t('landingSaas.bento.card4.title')}</h3>
              </div>
              <p className={s.bentoDesc}>{t('landingSaas.bento.card4.desc')}</p>
              <div className={s.bentoAction}>
                <Link to={paths.jobs} className={s.emeraldLink}>
                  <span>{t('landingSaas.bento.card4.cta')}</span>
                  <ArrowRightIcon width={15} height={15} />
                </Link>
              </div>
            </article>
          </div>
        </section>

        <section className={s.quoteBand}>
          <p className={s.quoteText}>{t('landingSaas.quote')}</p>
        </section>

        <section id="how-it-works" className={s.section}>
          <h2 className={s.sectionHeading}>{t('landingSaas.steps.heading')}</h2>
          <div className={s.stepsGrid}>
            <article className={s.stepCard}>
              <div className={s.stepBadge}>1</div>
              <h3 className={s.stepTitle}>{t('landingSaas.steps.s1.title')}</h3>
              <p className={s.bentoDesc}>{t('landingSaas.steps.s1.desc')}</p>
            </article>
            <article className={s.stepCard}>
              <div className={s.stepBadge}>2</div>
              <h3 className={s.stepTitle}>{t('landingSaas.steps.s2.title')}</h3>
              <p className={s.bentoDesc}>{t('landingSaas.steps.s2.desc')}</p>
            </article>
            <article className={s.stepCard}>
              <div className={s.stepBadge}>3</div>
              <h3 className={s.stepTitle}>{t('landingSaas.steps.s3.title')}</h3>
              <p className={s.bentoDesc}>{t('landingSaas.steps.s3.desc')}</p>
            </article>
          </div>

          <div id="case-study" className={s.caseStudy}>
            <div>
              <div className={s.walkthroughHead}>
                <h3 className={s.walkthroughTitle}>{t('landingSaas.walkthrough.title')}</h3>
                <span className={s.scenarioPill}>{t('landingSaas.walkthrough.badge')}</span>
              </div>
              <p className={s.bentoDesc}>{t('landingSaas.walkthrough.desc')}</p>
            </div>
            <div className={s.statsGrid}>
              <div className={s.statTile}>
                <div className={s.statLabel}>{t('landingSaas.walkthrough.m1Label')}</div>
                <div className={s.statVal}>{t('landingSaas.walkthrough.m1Val')}</div>
              </div>
              <div className={s.statTile}>
                <div className={s.statLabel}>{t('landingSaas.walkthrough.m2Label')}</div>
                <div className={s.statVal}>{t('landingSaas.walkthrough.m2Val')}</div>
              </div>
              <div className={s.statTile}>
                <div className={s.statLabel}>{t('landingSaas.walkthrough.m3Label')}</div>
                <div className={s.statVal}>{t('landingSaas.walkthrough.m3Val')}</div>
              </div>
              <div className={s.statTile}>
                <div className={s.statLabel}>{t('landingSaas.walkthrough.m4Label')}</div>
                <div className={s.statVal}>{t('landingSaas.walkthrough.m4Val')}</div>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className={s.section}>
          <div className={s.faqLayout}>
            <h2 className={s.faqHeading}>{t('landingSaas.faq.heading')}</h2>
            <div className={s.faqList}>
              {LANDING_FAQS.map((item, idx) => {
                const open = openFaq === idx;
                const answerId = `${faqBaseId}-ans-${idx}`;
                return (
                  <div key={item.qKey} className={s.faqItem}>
                    <button
                      type="button"
                      className={s.faqBtn}
                      aria-expanded={open}
                      aria-controls={answerId}
                      onClick={() => setOpenFaq(open ? -1 : idx)}
                    >
                      <span>{t(item.qKey)}</span>
                      <span className={open ? s.faqIconOpen : s.faqIcon} aria-hidden="true">
                        <PlusIcon width={16} height={16} />
                      </span>
                    </button>
                    {open && (
                      <p id={answerId} className={s.faqAns}>
                        {t(item.aKey)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className={s.section}>
          <div className={s.bottomCta}>
            <h2 className={s.bottomTitle}>{t('landingSaas.bottom.title')}</h2>
            <p className={s.bottomSub}>{t('landingSaas.bottom.sub')}</p>
            <div className={s.heroActions}>
              <Link to={workspaceHref} className={s.ctaBtnLg}>
                <span>
                  {user
                    ? t('landingSaas.nav.openWorkspace')
                    : t('landingSaas.bottom.ctaPrimary')}
                </span>
                <ArrowRightIcon width={16} height={16} />
              </Link>
              <Link to={paths.jobs} className={s.secondaryBtnLg}>
                {t('landingSaas.bottom.ctaSecondary')}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={s.footerGrid}>
          <div className={s.footerBrandCol}>
            <Link to={paths.home} className={s.brand}>
              <LogoMark width={26} height={26} />
              <span>{t('app.name')}</span>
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
    </div>
  );
}
