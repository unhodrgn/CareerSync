import { useState } from 'react';
import { api } from '@/api/client';
import type { ResearchCondition, ResearchResult, ResearchState } from '@/types/research';
import { t, type MessageKey } from '@/i18n';
import w from '@/styles/workspace.module.css';

const gateKeys: Record<ResearchCondition, MessageKey> = {
  met: 'research.gate.met',
  not_met: 'research.gate.notMet',
  unknown: 'research.gate.unknown',
  no_required: 'research.gate.noRequired',
};
const gate = (c: ResearchCondition) => t(gateKeys[c]);
// Presentation-only labels; never change recorded criterion IDs or LLM inputs.
const criterionLabels: Record<string, MessageKey> = {
  'NestJS 활용 능력': 'research.criterion.nestjs',
  'PostgreSQL 활용 능력': 'research.criterion.postgresql',
  'Next.js 활용 능력': 'research.criterion.nextjs',
  '실무 경력 1년 이상': 'research.criterion.experience',
  '커머스 서비스 및 결제 연동': 'research.criterion.commerce',
  '컴퓨터 비전 및 측정 AI 연동': 'research.criterion.vision',
  'AI 코딩 에이전트 활용': 'research.criterion.codingAgent',
  '외부 개발 파트너 연동 조율': 'research.criterion.partner',
};
const label = (keys: Record<string, MessageKey>, text: string) => (keys[text] ? t(keys[text]) : text);
const criterionName = (name: string) => label(criterionLabels, name);
const reviewLabels: Record<string, MessageKey> = {
  '원문에 없는 인용': 'research.review.quoteMissing',
  '충족 판단의 원문 근거 부족': 'research.review.weakEvidence',
  '정성적 주장: 확인 필요': 'research.review.qualitative',
  '미기재와 미충족의 구분 검토 필요': 'research.review.missingVsUnmet',
  '난이도 2/2/2 배분 미충족': 'research.review.difficulty',
  '중복 질문 검토 필요': 'research.review.duplicates',
  '중간 인용 불일치 제거': 'research.review.removedQuotes',
};
const reviewLabel = (text: string) => {
  const separator = text.indexOf(': ');
  const prefix = separator >= 0 ? text.slice(0, separator) : '';
  if (/^C\d+$/.test(prefix)) {
    const detail = text.slice(separator + 2);
    return prefix + ': ' + label(reviewLabels, detail);
  }
  return label(reviewLabels, text);
};
const section = { background: 'var(--ds-surface)', border: '1px solid var(--ds-line)', borderRadius: 12, padding: 18, marginBottom: 16 };
const cell = { padding: '9px 10px', borderBottom: '1px solid var(--ds-line)', verticalAlign: 'top' as const };
const table = { width: '100%', borderCollapse: 'collapse' as const, fontSize: 14, fontVariantNumeric: 'tabular-nums slashed-zero' };
const number = (x: number) => x.toFixed(2);
const depthKeys: Record<1 | 2 | 3, MessageKey> = { 1: 'research.depth.intro', 2: 'research.depth.applied', 3: 'research.depth.deep' };
const rank = (all: ResearchResult[], r: ResearchResult) => 1 + all.filter((x) => x.fit > r.fit).length;

function Score({ value }: { value: number }) {
  return (
    <div style={{ minWidth: 130, display: 'flex', alignItems: 'center', gap: 8 }}>
      <div aria-hidden="true" style={{ background: 'var(--ds-chip)', height: 12, width: 100, borderRadius: 3 }}>
        <div style={{ background: 'var(--ds-emerald-text)', height: 12, width: value + '%', borderRadius: 3 }} />
      </div>
      <strong>{number(value)}</strong>
    </div>
  );
}

export default function ResearchDemo({ jobId }: { jobId: number }) {
  const [data, setData] = useState<ResearchState | null>(null);
  const [mode, setMode] = useState<'recorded' | 'live'>('recorded');
  const [selected, setSelected] = useState('IT01-B');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [liveId, setLiveId] = useState('IT01-A');

  async function load() {
    setBusy(true);
    setError('');
    try {
      setData(await api.researchLlm(jobId));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('research.loadError'));
    } finally {
      setBusy(false);
    }
  }
  async function live() {
    if (!data?.live_allowed || !confirm || busy || data.attempted.includes(liveId)) return;
    setBusy(true);
    setError('');
    setConfirm(false);
    try {
      await api.runResearchLlm(jobId, liveId);
      setMode('live');
      setSelected(liveId);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('research.runError'));
    } finally {
      try {
        setData(await api.researchLlm(jobId));
      } catch {
        setData(null);
      }
      setBusy(false);
    }
  }

  const results = data ? [...data[mode]].sort((a, b) => b.fit - a.fit || a.id.localeCompare(b.id)) : [];
  const current = results.find((r) => r.id === selected) ?? results[0];
  const pair = results.length === 5 ? results.slice(0, 2) : [];
  const tag = mode === 'recorded' ? t('research.tagRecorded') : t('research.tagLive');
  return (
    <section aria-label={t('research.aria')} style={section}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 6px', fontSize: 23 }}>{t('research.title')}</h2>
          <p style={{ margin: 0 }}>{t('research.lead')}</p>
        </div>
        <button type="button" className={w.btnOutline} onClick={() => void load()} disabled={busy}>
          {busy ? t('research.loading') : data ? t('research.reload') : t('research.load')}
        </button>
      </div>
      {error && (
        <p role="alert" style={{ color: 'var(--color-danger)' }}>
          {error}
        </p>
      )}
      {!data && <p>{t('research.disabled')}</p>}
      {data && (
        <>
          <div
            style={{
              padding: 12,
              margin: '16px 0',
              background: 'var(--ds-emerald-soft)',
              color: 'var(--ds-emerald-text)',
              borderRadius: 8,
            }}
          >
            <strong>{tag}</strong>
            <br />
            {t('research.banner', { date: data.reference_date, permission: data.permission })}
            <br />
            {t('research.bannerScope')}
          </div>
          <details style={{ marginBottom: 12 }}>
            <summary>{t('research.jdSummary')}</summary>
            <p>{t('research.originalTitle', { title: data.title })}</p>
            <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 350, overflow: 'auto' }}>{data.jd}</pre>
            <div style={{ overflowX: 'auto' }}>
              <table style={table}>
                <thead>
                  <tr>
                    <th style={cell}>{t('research.col.criterion')}</th>
                    <th style={cell}>{t('research.col.weight')}</th>
                    <th style={cell}>{t('research.col.required')}</th>
                    <th style={cell}>{t('research.col.description')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.criteria.map((c) => (
                    <tr key={c.id}>
                      <td style={cell}>{criterionName(c.name)}</td>
                      <td style={cell}>{c.weight}%</td>
                      <td style={cell}>{c.required ? t('research.yes') : t('research.no')}</td>
                      <td style={cell}>{c.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
            <button
              type="button"
              aria-pressed={mode === 'recorded'}
              className={mode === 'recorded' ? w.btnInk : w.btnOutline}
              onClick={() => setMode('recorded')}
            >
              {t('research.recordedTab')}
            </button>
            <button
              type="button"
              aria-pressed={mode === 'live'}
              className={mode === 'live' ? w.btnInk : w.btnOutline}
              onClick={() => setMode('live')}
            >
              {t('research.liveTab', { n: data.live.length })}
            </button>
          </div>
          {mode === 'live' && (
            <div style={{ ...section, marginTop: 12 }}>
              {!data.live_allowed ? (
                <p>{t('research.liveDisabled')}</p>
              ) : (
                <>
                  <label>
                    {t('research.candidate')}{' '}
                    <select
                      value={liveId}
                      disabled={busy}
                      onChange={(e) => {
                        setLiveId(e.target.value);
                        setConfirm(false);
                      }}
                    >
                      {data.recorded.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id}
                          {data.attempted.includes(r.id) ? t('research.attempted') : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>{t('research.callsNote')}</p>
                  <label>
                    <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} disabled={busy} />{' '}
                    {t('research.confirm')}
                  </label>
                  <button
                    type="button"
                    className={w.btnOutline}
                    disabled={busy || !confirm || data.attempted.includes(liveId)}
                    onClick={() => void live()}
                    style={{ marginLeft: 12 }}
                  >
                    {t('research.run')}
                  </button>
                </>
              )}
              <p>{t('research.rankingNote')}</p>
            </div>
          )}
          <h3>{t('research.tableTitle', { tag })}</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={table}>
              <thead>
                <tr>
                  <th style={cell}>{t('research.col.rank')}</th>
                  <th style={cell}>{t('research.candidate')}</th>
                  <th style={cell}>{t('research.col.fit')}</th>
                  <th style={cell}>{t('research.conditions')}</th>
                  <th style={cell}>{t('research.col.model')}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id}>
                    <td style={cell}>{results.length === 5 ? rank(results, r) : '—'}</td>
                    <td style={cell}>
                      <button type="button" aria-pressed={current?.id === r.id} className={w.btnOutline} onClick={() => setSelected(r.id)}>
                        {r.id}
                      </button>
                    </td>
                    <td style={cell}>
                      <Score value={r.fit} />
                    </td>
                    <td style={cell}>{gate(r.qualification)}</td>
                    <td style={cell}>{r.model}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pair.length === 2 && (
            <div style={{ ...section, marginTop: 16 }}>
              <h3>{t('research.pairTitle', { a: pair[0].id, b: pair[1].id })}</h3>
              <p>{t('research.pairNote', { diff: number(pair[0].fit - pair[1].fit) })}</p>
              <div style={{ overflowX: 'auto' }}>
                <table style={table}>
                  <thead>
                    <tr>
                      <th style={cell}>{t('research.col.criterion')}</th>
                      <th style={cell}>{t('research.col.contributionOf', { id: pair[0].id })}</th>
                      <th style={cell}>{t('research.col.contributionOf', { id: pair[1].id })}</th>
                      <th style={cell}>{t('research.col.difference')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pair[0].assessment.map((a) => {
                      const b = pair[1].assessment.find((r) => r.criterion_id === a.criterion_id);
                      return (
                        b && (
                          <tr key={a.criterion_id}>
                            <td style={cell}>{criterionName(a.name)}</td>
                            <td style={cell}>{number(a.contribution)}</td>
                            <td style={cell}>{number(b.contribution)}</td>
                            <td style={cell}>{number(a.contribution - b.contribution)}</td>
                          </tr>
                        )
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {current && (
            <>
              <div style={{ ...section, marginTop: 16 }}>
                <h3>{t('research.detailTitle', { id: current.id, tag })}</h3>
                <p>
                  {t('research.fit')} <strong>{number(current.fit)}</strong> / 100 · {t('research.conditions')}{' '}
                  <strong>{gate(current.qualification)}</strong> · {current.model} · {current.effort}
                </p>
                <details>
                  <summary>{t('research.cvSummary')}</summary>
                  <pre style={{ whiteSpace: 'pre-wrap' }}>{current.cv}</pre>
                </details>
                <div style={{ overflowX: 'auto' }}>
                  <table style={table}>
                    <thead>
                      <tr>
                        <th style={cell}>{t('research.col.criterion')}</th>
                        <th style={cell}>{t('research.col.weight')}</th>
                        <th style={cell}>{t('research.col.score')}</th>
                        <th style={cell}>{t('research.col.contribution')}</th>
                        <th style={cell}>{t('research.col.status')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.assessment.map((r) => (
                        <tr key={r.criterion_id}>
                          <td style={cell}>
                            {criterionName(r.name)}
                            {r.required ? t('research.requiredSuffix') : ''}
                          </td>
                          <td style={cell}>{r.weight}%</td>
                          <td style={cell}>{r.score}</td>
                          <td style={cell}>{number(r.contribution)}</td>
                          <td style={cell}>{gate(r.condition)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h4>{t('research.evidenceTitle')}</h4>
                {current.assessment.map((r) => {
                  const s = current.structure.find((x) => x.criterion_id === r.criterion_id);
                  return (
                    <article key={r.criterion_id} style={{ borderTop: '1px solid var(--ds-line)', padding: '12px 0' }}>
                      <strong>
                        {t('research.evidenceLine', { name: criterionName(r.name), score: r.score, contribution: number(r.contribution) })}
                      </strong>
                      <p>{r.reason}</p>
                      {r.related_months !== null && <p>{t('research.months', { n: r.related_months })}</p>}
                      {r.quotes.map((q, i) => (
                        <blockquote
                          key={i}
                          style={{ margin: '6px 0', padding: '8px 12px', borderLeft: '3px solid var(--ds-emerald-text)' }}
                        >
                          {q.text} <small>({q.exact ? t('research.exact') : t('research.mismatch')})</small>
                        </blockquote>
                      ))}
                      {r.verify.length > 0 && (
                        <p>
                          <strong>{t('research.followUp')}</strong> {r.verify.join(' · ')}
                        </p>
                      )}
                      {r.flags.length > 0 && <p style={{ color: 'var(--color-danger)' }}>{r.flags.map(reviewLabel).join(' · ')}</p>}
                      {s && (
                        <details>
                          <summary>{t('research.requirementSummary')}</summary>
                          <p>{s.requirement}</p>
                          {s.jd_quotes.map((q, i) => (
                            <blockquote key={i}>{q}</blockquote>
                          ))}
                          {s.cv_evidence.map((e, i) => (
                            <p key={i}>
                              {e.quote} — {e.polarity}: {e.interpretation}
                            </p>
                          ))}
                          <p>{s.uncertainty}</p>
                        </details>
                      )}
                    </article>
                  );
                })}
                {current.warnings.length > 0 && (
                  <p role="status">{t('research.warnings', { list: current.warnings.map(reviewLabel).join(' · ') })}</p>
                )}
                <small>{t('research.literalNote')}</small>
              </div>
              <div style={section}>
                <h3>{t('research.questionsTitle', { id: current.id })}</h3>
                <p>{t('research.questionsNote')}</p>
                {current.questions.map((q, i) => (
                  <article key={i} style={{ borderTop: '1px solid var(--ds-line)', padding: '12px 0' }}>
                    <strong>
                      {i + 1}. {t(depthKeys[q.depth])} · {criterionName(q.criterion_name)}
                    </strong>
                    <p>{q.question}</p>
                    <p>{t('research.target', { target: q.target })}</p>
                    <p>{t('research.assessmentFollowUp', { list: q.assessment_verify.join(' · ') || t('research.none') })}</p>
                    {q.cv_quote && (
                      <blockquote>
                        {q.cv_quote} ({q.quote_exact ? t('research.exact') : t('research.mismatch')})
                      </blockquote>
                    )}
                  </article>
                ))}
                <details>
                  <summary>{t('research.provenance')}</summary>
                  <p>
                    {t('research.modeLabel')} {current.mode} · {current.method} · {current.model} · {current.effort}
                  </p>
                  <p>
                    {t('research.inputSha')}{' '}
                    <code style={{ overflowWrap: 'anywhere', fontVariantNumeric: 'slashed-zero' }}>{current.input_sha256}</code>
                  </p>
                  <p>
                    {t('research.assessmentSha')}{' '}
                    <code style={{ overflowWrap: 'anywhere', fontVariantNumeric: 'slashed-zero' }}>{current.assessment_sha256}</code>
                  </p>
                  <p>
                    {t('research.sourceRun')} {data.source_run} · {data.source_archive_sha256}
                  </p>
                  <p>{t('research.protocol', { sha: data.protocol_sha256 })}</p>
                  <p>{t('research.elapsed', { s: number(current.elapsed_seconds) })}</p>
                  {current.fingerprints.map((f) => (
                    <p key={f} style={{ overflowWrap: 'anywhere' }}>
                      {f}
                    </p>
                  ))}
                </details>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
