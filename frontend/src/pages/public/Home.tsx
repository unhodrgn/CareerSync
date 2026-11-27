import { useState } from 'react';
import { Link } from 'react-router';
import { homeFor, useAuth } from '@/auth/AuthContext';
import { ChartIcon, DocumentIcon, LogoMark, UsersIcon, VideoIcon } from '@/components/common/icons';
import { paths } from '@/routes/paths';
import s from './Home.module.css';

const SAMPLE_RANKINGS = [
  {
    rank: '#1',
    initials: 'MA',
    name: 'Minh Anh Nguyen',
    meta: 'AI interview ready · Sample data',
    quote: 'Led the migration of a 140k-line React codebase to strict TypeScript',
    score: '92%',
  },
  {
    rank: '#2',
    initials: 'QB',
    name: 'Quoc Bao Tran',
    meta: '2 of 3 claims checked · Sample data',
    quote: 'Raised integration test coverage from 35% to 78%',
    score: '88%',
  },
  {
    rank: '#3',
    initials: 'SL',
    name: 'Sarah Lim',
    meta: 'Shortlisted · Sample data',
    quote: 'Led the design system used by 5 product teams',
    score: '84%',
  },
];

const FAQS = [
  {
    q: 'How is a candidate’s score calculated?',
    a: 'Each CV is scored against the criteria you confirmed for the role. Every criterion gets its own score, weighted by the percentages you set, and each one links directly to the CV lines it was based on.',
  },
  {
    q: 'Does the AI decide who gets hired?',
    a: 'No. CareerSync never accepts or rejects anyone. Only the recruiter changes an application status; AI provides criterion scores, quotes from the masked CV, and verification prompts.',
  },
  {
    q: 'What does the AI interview ask?',
    a: 'Practice interviews build a plan from the job’s criteria, ask one question at a time at the candidate’s chosen depth (Introductory, Applied, or Deep-dive), and verify candidate quotes without scoring or giving hiring verdicts.',
  },
  {
    q: 'Which tools power the interview?',
    a: 'Audio and optional visual avatar delivery run through LiveKit and Anam Avatar with audio-only fallback, while every utterance is masked for spoken PII before model analysis.',
  },
  {
    q: 'Can I change the criteria after scoring starts?',
    a: 'After a job is published, criterion weights can be rebalanced as long as they total 100%, and existing applicant rankings are recomputed deterministically without new LLM calls.',
  },
  {
    q: 'What do candidates see?',
    a: 'Seekers see their match score and band (Strong match, Good match, Possible match), unweighted category scores, and skill gaps for open roles—never company weights or internal evaluation evidence.',
  },
];

export default function Home() {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number>(0);
  const workspaceHref = user ? homeFor(user.role) : paths.jobs;
  const workspaceCta = user ? 'Open workspace' : 'Try the sample workspace';

  return (
    <div className={s.landing}>
      <div className={s.navWrap}>
        <header className={s.nav}>
          <Link to={paths.home} className={s.brand}>
            <LogoMark width={30} height={30} />
            <span>CareerSync</span>
          </Link>
          <nav className={s.navLinks} aria-label="Landing navigation">
            <a href="#product">Product</a>
            <a href="#how-it-works">How it works</a>
            <a href="#case-study">Case study</a>
            <a href="#faq">FAQ</a>
          </nav>
          <Link to={workspaceHref} className={s.ctaBtn}>
            {workspaceCta}
          </Link>
        </header>
      </div>

      <main>
        <section className={s.hero}>
          <h1 className={s.heroTitle}>Rank every applicant on evidence from their CV</h1>
          <p className={s.heroSub}>
            CareerSync turns your job description into weighted criteria, scores each CV with the exact line behind
            every point, and supports AI avatar practice and claim verification interviews.
          </p>
          <Link to={workspaceHref} className={s.ctaBtnLg}>
            {workspaceCta}
          </Link>
          <p className={s.heroMeta}>Local prototype · Seeded demo workspace available · No credit card needed</p>
        </section>

        <section className={s.previewWrap} aria-label="Illustrative product preview">
          <div className={s.browser}>
            <div className={s.browserBar}>
              <div className={s.dots} aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className={s.urlPill}>careersync.app / ai-candidates (illustrative sample)</div>
            </div>
            <div className={s.browserBody}>
              <div className={s.mockHead}>
                <span className={s.mockTitle}>AI Candidates</span>
                <span className={s.mockSub}>Senior Frontend Engineer · Illustrative example</span>
              </div>
              <div className={s.mockRows}>
                {SAMPLE_RANKINGS.map((row) => (
                  <div key={row.rank} className={s.mockRow}>
                    <span className={s.rankTag}>{row.rank}</span>
                    <span className={s.avatarChip}>{row.initials}</span>
                    <div>
                      <div className={s.candName}>{row.name}</div>
                      <div className={s.candSub}>{row.meta}</div>
                    </div>
                    <div className={s.mintLine}>{row.quote}</div>
                    <div className={s.forestScore}>{row.score}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="product" className={s.section}>
          <h2 className={s.sectionHeading}>Screening by gut feel misses people and wastes interviews</h2>
          <div className={s.compareGrid}>
            <article className={s.darkCard}>
              <p className={s.cardEyebrow}>Without CareerSync</p>
              <ul className={s.bulletList}>
                <li>Each reviewer weighs a CV differently, so rankings change with who reads them</li>
                <li>Strong claims go unchecked until late-stage technical interviews</li>
                <li>Candidates never learn which skills or evidence carried a role</li>
              </ul>
            </article>
            <article className={s.darkCardAccent}>
              <p className={s.cardEyebrow}>With CareerSync</p>
              <ul className={s.bulletList}>
                <li>One set of weighted criteria, confirmed by you, scores every CV the same way</li>
                <li>PII masking protects personal data before any language model evaluates text</li>
                <li>Seekers see their match band and exact skill gaps before applying</li>
              </ul>
            </article>
          </div>
        </section>

        <section className={s.section}>
          <h2 className={s.sectionHeading}>What changes for your hiring team</h2>
          <div className={s.bento}>
            <article className={s.bentoWide}>
              <ChartIcon width={20} height={20} className={s.bentoIcon} />
              <h3 className={s.bentoTitle}>A shortlist you can defend</h3>
              <p className={s.bentoDesc}>
                Every score breaks down by criterion, and every criterion points to the CV line behind it.
              </p>
              <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                <div className={s.barRow}>
                  <span>React &amp; TS</span>
                  <div className={s.barTrack}><div className={s.barFill} style={{ width: '96%' }} /></div>
                  <span>96</span>
                </div>
                <div className={s.barRow}>
                  <span>Architecture</span>
                  <div className={s.barTrack}><div className={s.barFill} style={{ width: '94%' }} /></div>
                  <span>94</span>
                </div>
                <div className={s.barRow}>
                  <span>Testing</span>
                  <div className={s.barTrack}><div className={s.barFillAmber} style={{ width: '80%' }} /></div>
                  <span>80</span>
                </div>
              </div>
            </article>

            <article className={s.bentoCard}>
              <DocumentIcon width={20} height={20} className={s.bentoIcon} />
              <h3 className={s.bentoTitle}>Criteria in minutes</h3>
              <p className={s.bentoDesc}>
                Paste a JD or poster image, get structured criteria drafted with a built-in legal guardrail, and balance
                weights to 100%.
              </p>
            </article>

            <article className={s.bentoCard}>
              <VideoIcon width={20} height={20} className={s.bentoIcon} />
              <h3 className={s.bentoTitle}>Interviews that verify</h3>
              <p className={s.bentoDesc}>
                Targeted verification questions surface unquantified CV claims while seekers practice in LiveKit + Anam
                sessions.
              </p>
            </article>
          </div>
          <article className={s.bentoCard} style={{ marginTop: 16 }}>
            <UsersIcon width={20} height={20} className={s.bentoIcon} />
            <h3 className={s.bentoTitle}>A fair read for candidates</h3>
            <p className={s.bentoDesc}>
              Applicants see match bands from their side, why a job fits, and what to improve before applying.
            </p>
            <div>
              <Link to={paths.jobs} className={s.emeraldLink}>
                See open jobs →
              </Link>
            </div>
          </article>
        </section>

        <section className={s.quoteBand}>
          <p className={s.quoteText}>Every score points to a line in the CV. Every gap becomes a question.</p>
        </section>

        <section id="how-it-works" className={s.section}>
          <h2 className={s.sectionHeading}>How it works</h2>
          <div className={s.stepsGrid}>
            <article className={s.darkCard}>
              <span className={s.stepLabel}>Step 1</span>
              <h3 className={s.bentoTitle} style={{ marginTop: 8 }}>Paste your job description</h3>
              <p className={s.bentoDesc} style={{ marginTop: 8 }}>
                Weighted criteria are drafted from the JD. Discriminatory criteria are blocked with the law cited.
              </p>
            </article>
            <article className={s.darkCard}>
              <span className={s.stepLabel}>Step 2</span>
              <h3 className={s.bentoTitle} style={{ marginTop: 8 }}>Review the ranking</h3>
              <p className={s.bentoDesc} style={{ marginTop: 8 }}>
                Open any candidate to inspect per-criterion scores and verbatim CV quotes verified against masked text.
              </p>
            </article>
            <article className={s.darkCard}>
              <span className={s.stepLabel}>Step 3</span>
              <h3 className={s.bentoTitle} style={{ marginTop: 8 }}>Verify, then decide</h3>
              <p className={s.bentoDesc} style={{ marginTop: 8 }}>
                Use verification questions in interviews, compare applicants, and set hiring status yourself.
              </p>
            </article>
          </div>

          <div id="case-study" className={s.caseStudy}>
            <div>
              <span className={s.stepLabel}>Illustrative walkthrough example</span>
              <h3 className={s.sectionHeading} style={{ marginTop: 10, marginBottom: 12, fontSize: 28 }}>
                Northwind’s senior frontend hire
              </h3>
              <p className={s.bentoDesc}>
                Fictional illustration of the end-to-end flow from JD criteria to evidence-backed shortlist. Live seed
                accounts let you test the workflow with NextCode &amp; CloudLab roles.
              </p>
            </div>
            <div className={s.statsGrid}>
              <div className={s.statTile}>
                <div className={s.statLabel}>Sample applicants scored</div>
                <div className={s.statVal}>48</div>
              </div>
              <div className={s.statTile}>
                <div className={s.statLabel}>Shortlisted at 75+ (sample)</div>
                <div className={s.statVal}>6</div>
              </div>
              <div className={s.statTile}>
                <div className={s.statLabel}>Claims flagged (sample)</div>
                <div className={s.statVal}>2 of 3</div>
              </div>
              <div className={s.statTile}>
                <div className={s.statLabel}>Top sample Fit score</div>
                <div className={s.statVal}>93</div>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className={s.section}>
          <div className={s.faqLayout}>
            <h2 className={s.sectionHeading} style={{ margin: 0 }}>Questions recruiters ask first</h2>
            <div className={s.faqList}>
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className={s.faqItem}>
                    <button
                      type="button"
                      className={s.faqBtn}
                      aria-expanded={open}
                      onClick={() => setOpenFaq(open ? -1 : idx)}
                    >
                      <span>{item.q}</span>
                      <span>{open ? '×' : '+'}</span>
                    </button>
                    {open && <p className={s.faqAns}>{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className={s.section}>
          <div className={s.bottomCta}>
            <h2 className={s.heroTitle} style={{ fontSize: 'clamp(28px, 3.5vw, 40px)' }}>
              See the evidence behind your next hire
            </h2>
            <p className={s.heroSub} style={{ marginBottom: 24 }}>
              Open the demo workspace and walk through one role from JD criteria to verified shortlist.
            </p>
            <Link to={workspaceHref} className={s.ctaBtnLg}>
              {workspaceCta}
            </Link>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <span>CareerSync · Soongsil University Capstone prototype</span>
        <div className={s.footerLinks}>
          <Link to={paths.jobs}>Looking for a job</Link>
          <Link to={paths.login}>Log in</Link>
          <Link to={paths.register}>Sign up</Link>
        </div>
      </footer>
    </div>
  );
}
