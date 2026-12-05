import { useState } from 'react';
import { api } from '@/api/client';
import type { ResearchCondition, ResearchResult, ResearchState } from '@/types/research';
import w from '@/styles/workspace.module.css';

const gate: Record<ResearchCondition, string> = {
  met: 'Met',
  not_met: 'Not met',
  unknown: 'Needs verification',
  no_required: 'No required criteria',
};
// Presentation-only labels; never change recorded criterion IDs or LLM inputs.
const criterionLabels: Record<string, string> = {
  'NestJS 활용 능력': 'NestJS proficiency',
  'PostgreSQL 활용 능력': 'PostgreSQL proficiency',
  'Next.js 활용 능력': 'Next.js proficiency',
  '실무 경력 1년 이상': 'At least 1 year of professional experience',
  '커머스 서비스 및 결제 연동': 'Commerce and payment integration',
  '컴퓨터 비전 및 측정 AI 연동': 'Computer vision and measurement AI integration',
  'AI 코딩 에이전트 활용': 'AI coding agent proficiency',
  '외부 개발 파트너 연동 조율': 'External development partner coordination',
};
const criterionName = (name: string) => criterionLabels[name] ?? name;
const reviewLabels: Record<string, string> = {
  '원문에 없는 인용': 'Quotation not found in the source',
  '충족 판단의 원문 근거 부족': 'Insufficient source evidence for a met judgment',
  '정성적 주장: 확인 필요': 'Qualitative claim: verification needed',
  '미기재와 미충족의 구분 검토 필요': 'Review missing information versus unmet condition',
  '난이도 2/2/2 배분 미충족': 'Required 2/2/2 difficulty distribution not met',
  '중복 질문 검토 필요': 'Review duplicate questions',
  '중간 인용 불일치 제거': 'Non-matching intermediate quotations removed',
};
const reviewLabel = (label: string) => {
  const separator = label.indexOf(': ');
  const prefix = separator >= 0 ? label.slice(0, separator) : '';
  if (/^C\d+$/.test(prefix)) {
    const detail = label.slice(separator + 2);
    return prefix + ': ' + (reviewLabels[detail] ?? detail);
  }
  return reviewLabels[label] ?? label;
};
const section = { background: 'var(--ds-surface, #fff)', border: '1px solid #d5dce3', borderRadius: 12, padding: 18, marginBottom: 16 };
const cell = { padding: '9px 10px', borderBottom: '1px solid #d5dce3', verticalAlign: 'top' as const };
const table = { width: '100%', borderCollapse: 'collapse' as const, fontSize: 14 };
const number = (x: number) => x.toFixed(2);
const depth = { 1: 'Introductory', 2: 'Applied', 3: 'Deep-dive' };
const rank = (all: ResearchResult[], r: ResearchResult) => 1 + all.filter((x) => x.fit > r.fit).length;

function Score({ value }: { value: number }) {
  return (
    <div style={{ minWidth: 130, display: 'flex', alignItems: 'center', gap: 8 }}>
      <div aria-hidden="true" style={{ background: '#e4e9ee', height: 12, width: 100, borderRadius: 3 }}>
        <div style={{ background: '#176d60', height: 12, width: value + '%', borderRadius: 3 }} />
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
      setError(e instanceof Error ? e.message : 'Could not load research data');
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
      setError(e instanceof Error ? e.message : 'LLM run failed');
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
  const tag = mode === 'recorded' ? 'Recorded v14 LLM results · No new API calls' : 'New LLM run · Separate from v14 results';
  return (
    <section aria-label="Research LLM assessment" style={section}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: '0 0 6px', fontSize: 23 }}>CareerSync · LLM Research Case</h2>
          <p style={{ margin: 0 }}>
            IT01: five fixed fictional candidates. These are not assessments of the current job or its applicants.
          </p>
        </div>
        <button type="button" className={w.btnOutline} onClick={() => void load()} disabled={busy}>
          {busy ? 'Loading…' : data ? 'Reload records' : 'Load research results (free)'}
        </button>
      </div>
      {error && (
        <p role="alert" style={{ color: '#a33' }}>
          {error}
        </p>
      )}
      {!data && <p>Local research mode is disabled by default. Development settings and a hash-verified private bundle are required.</p>}
      {data && (
        <>
          <div style={{ padding: 12, margin: '16px 0', background: '#edf6f4', color: '#164d45', borderRadius: 8 }}>
            <strong>{tag}</strong>
            <br />
            IT01 · Full-stack web developer (NestJS, Next.js) · Reference date {data.reference_date} · JD usage permission {data.permission}{' '}
            · Human review pending
            <br />
            Required-condition status covers only criteria marked required in this eight-criterion study, not overall hiring eligibility.
          </div>
          <details style={{ marginBottom: 12 }}>
            <summary>Original job description and weights (private, local only)</summary>
            <p>Original title: {data.title}</p>
            <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 350, overflow: 'auto' }}>{data.jd}</pre>
            <table style={table}>
              <thead>
                <tr>
                  <th style={cell}>Criterion</th>
                  <th style={cell}>Weight</th>
                  <th style={cell}>Required</th>
                  <th style={cell}>Original description</th>
                </tr>
              </thead>
              <tbody>
                {data.criteria.map((c) => (
                  <tr key={c.id}>
                    <td style={cell}>{criterionName(c.name)}</td>
                    <td style={cell}>{c.weight}%</td>
                    <td style={cell}>{c.required ? 'Yes' : 'No'}</td>
                    <td style={cell}>{c.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
            <button
              type="button"
              aria-pressed={mode === 'recorded'}
              className={mode === 'recorded' ? w.btnInk : w.btnOutline}
              onClick={() => setMode('recorded')}
            >
              Recorded v14 results (5 candidates)
            </button>
            <button
              type="button"
              aria-pressed={mode === 'live'}
              className={mode === 'live' ? w.btnInk : w.btnOutline}
              onClick={() => setMode('live')}
            >
              New run ({data.live.length}/5 candidates)
            </button>
          </div>
          {mode === 'live' && (
            <div style={{ ...section, marginTop: 12 }}>
              {!data.live_allowed ? (
                <p>New API runs are disabled. Confirm JD usage permission and enable the separate server settings.</p>
              ) : (
                <>
                  <label>
                    Fictional candidate{' '}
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
                          {data.attempted.includes(r.id) ? ' (attempted)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Three logical calls per candidate: structuring, assessment and question generation. No fallback on failure. One attempt
                    per candidate per server process.
                  </p>
                  <label>
                    <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} disabled={busy} /> I confirm
                    that the candidate data is fictional and agree to additional API charges.
                  </label>
                  <button
                    type="button"
                    className={w.btnOutline}
                    disabled={busy || !confirm || data.attempted.includes(liveId)}
                    onClick={() => void live()}
                    style={{ marginLeft: 12 }}
                  >
                    Run 3 LLM calls
                  </button>
                </>
              )}
              <p>The full ranking appears only after all five new assessments are complete. Recorded and new scores are never mixed.</p>
            </div>
          )}
          <h3>Candidate Fit and required conditions · {tag}</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={table}>
              <thead>
                <tr>
                  <th style={cell}>Rank</th>
                  <th style={cell}>Fictional candidate</th>
                  <th style={cell}>Fit / 100</th>
                  <th style={cell}>Required conditions</th>
                  <th style={cell}>Model</th>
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
                    <td style={cell}>{gate[r.qualification]}</td>
                    <td style={cell}>{r.model}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pair.length === 2 && (
            <div style={{ ...section, marginTop: 16 }}>
              <h3>
                Top two candidates · {pair[0].id} vs {pair[1].id}
              </h3>
              <p>
                Fit difference: {number(pair[0].fit - pair[1].fit)} points. Each contribution equals the criterion score × weight ÷ 100.
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={table}>
                  <thead>
                    <tr>
                      <th style={cell}>Criterion</th>
                      <th style={cell}>{pair[0].id} Contribution</th>
                      <th style={cell}>{pair[1].id} Contribution</th>
                      <th style={cell}>Difference</th>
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
                <h3>
                  {current.id} · Detailed assessment ({tag})
                </h3>
                <p>
                  Fit <strong>{number(current.fit)}</strong> / 100 · Required conditions <strong>{gate[current.qualification]}</strong> ·{' '}
                  {current.model} · {current.effort}
                </p>
                <details>
                  <summary>Original CV (fictional candidate)</summary>
                  <pre style={{ whiteSpace: 'pre-wrap' }}>{current.cv}</pre>
                </details>
                <div style={{ overflowX: 'auto' }}>
                  <table style={table}>
                    <thead>
                      <tr>
                        <th style={cell}>Criterion</th>
                        <th style={cell}>Weight</th>
                        <th style={cell}>Score</th>
                        <th style={cell}>Contribution</th>
                        <th style={cell}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {current.assessment.map((r) => (
                        <tr key={r.criterion_id}>
                          <td style={cell}>
                            {criterionName(r.name)}
                            {r.required ? ' (required)' : ''}
                          </td>
                          <td style={cell}>{r.weight}%</td>
                          <td style={cell}>{r.score}</td>
                          <td style={cell}>{number(r.contribution)}</td>
                          <td style={cell}>{gate[r.condition]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h4>Evidence links and verification targets (original responses)</h4>
                {current.assessment.map((r) => {
                  const s = current.structure.find((x) => x.criterion_id === r.criterion_id);
                  return (
                    <article key={r.criterion_id} style={{ borderTop: '1px solid #d5dce3', padding: '12px 0' }}>
                      <strong>
                        {criterionName(r.name)} · {r.score} points · Contribution {number(r.contribution)}
                      </strong>
                      <p>{r.reason}</p>
                      {r.related_months !== null && <p>Relevant experience: {r.related_months} months (LLM assessment)</p>}
                      {r.quotes.map((q, i) => (
                        <blockquote key={i} style={{ margin: '6px 0', padding: '8px 12px', borderLeft: '3px solid #176d60' }}>
                          {q.text} <small>({q.exact ? 'Exact source match' : 'Mismatch: review needed'})</small>
                        </blockquote>
                      ))}
                      {r.verify.length > 0 && (
                        <p>
                          <strong>Interview follow-up:</strong> {r.verify.join(' · ')}
                        </p>
                      )}
                      {r.flags.length > 0 && <p style={{ color: '#a33' }}>{r.flags.map(reviewLabel).join(' · ')}</p>}
                      {s && (
                        <details>
                          <summary>Job requirements and structured evidence</summary>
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
                {current.warnings.length > 0 && <p role="status">Review warnings: {current.warnings.map(reviewLabel).join(' · ')}</p>}
                <small>A literal source match does not establish factual truth or semantic validity.</small>
              </div>
              <div style={section}>
                <h3>{current.id} · Assessment-informed interview questions</h3>
                <p>
                  v14 Method C: job description + CV + preceding assessment. Questions are displayed in their original language and are
                  separate from the existing live voice interview engine.
                </p>
                {current.questions.map((q, i) => (
                  <article key={i} style={{ borderTop: '1px solid #d5dce3', padding: '12px 0' }}>
                    <strong>
                      {i + 1}. {depth[q.depth]} · {criterionName(q.criterion_name)}
                    </strong>
                    <p>{q.question}</p>
                    <p>Verification target: {q.target}</p>
                    <p>Assessment follow-up: {q.assessment_verify.join(' · ') || 'None'}</p>
                    {q.cv_quote && (
                      <blockquote>
                        {q.cv_quote} ({q.quote_exact ? 'Exact source match' : 'Mismatch: review needed'})
                      </blockquote>
                    )}
                  </article>
                ))}
                <details>
                  <summary>Experiment provenance</summary>
                  <p>
                    Mode: {current.mode} · {current.method} · {current.model} · {current.effort}
                  </p>
                  <p>
                    Input SHA-256: <code style={{ overflowWrap: 'anywhere' }}>{current.input_sha256}</code>
                  </p>
                  <p>
                    Assessment SHA-256: <code style={{ overflowWrap: 'anywhere' }}>{current.assessment_sha256}</code>
                  </p>
                  <p>
                    Source run: {data.source_run} · {data.source_archive_sha256}
                  </p>
                  <p>Protocol: {data.protocol_sha256}</p>
                  <p>Processing time: {number(current.elapsed_seconds)} s (structuring + assessment + questions)</p>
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
