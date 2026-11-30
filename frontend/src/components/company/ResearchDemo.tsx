import { useState } from 'react';
import { api } from '@/api/client';
import type { ResearchCondition, ResearchResult, ResearchState } from '@/types/research';
import w from '@/styles/workspace.module.css';

const gate: Record<ResearchCondition, string> = {
  met: '충족', not_met: '미충족', unknown: '확인 필요', no_required: '필수 기준 없음',
};
const section = { background: 'var(--ds-surface, #fff)', border: '1px solid #d5dce3', borderRadius: 12, padding: 18, marginBottom: 16 };
const cell = { padding: '9px 10px', borderBottom: '1px solid #d5dce3', verticalAlign: 'top' as const };
const table = { width: '100%', borderCollapse: 'collapse' as const, fontSize: 14 };
const number = (x: number) => x.toFixed(2);
const depth = { 1: '기초', 2: '실무', 3: '심화' };
const rank = (all: ResearchResult[], r: ResearchResult) => 1 + all.filter(x => x.fit > r.fit).length;

function Score({ value }: { value: number }) {
  return <div style={{ minWidth: 130, display: 'flex', alignItems: 'center', gap: 8 }}>
    <div aria-hidden="true" style={{ background: '#e4e9ee', height: 12, width: 100, borderRadius: 3 }}>
      <div style={{ background: '#176d60', height: 12, width: value + '%', borderRadius: 3 }} />
    </div>
    <strong>{number(value)}</strong>
  </div>;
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
    setBusy(true); setError('');
    try { setData(await api.researchLlm(jobId)); }
    catch (e) { setError(e instanceof Error ? e.message : '연구 데이터 불러오기 실패'); }
    finally { setBusy(false); }
  }
  async function live() {
    if (!data?.live_allowed || !confirm || busy || data.attempted.includes(liveId)) return;
    setBusy(true); setError(''); setConfirm(false);
    try {
      await api.runResearchLlm(jobId, liveId);
      setMode('live'); setSelected(liveId);
    } catch (e) { setError(e instanceof Error ? e.message : 'LLM 재실행 실패'); }
    finally {
      try { setData(await api.researchLlm(jobId)); }
      catch { setData(null); }
      setBusy(false);
    }
  }

  const results = data ? [...data[mode]].sort((a, b) => b.fit - a.fit || a.id.localeCompare(b.id)) : [];
  const current = results.find(r => r.id === selected) ?? results[0];
  const pair = results.length === 5 ? results.slice(0, 2) : [];
  const tag = mode === 'recorded' ? '기존 v14 실측 응답 재현 · 신규 API 호출 없음' : '신규 LLM 실행 · v14 수치와 별도';
  return <section aria-label="연구용 LLM 평가" style={section}>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <div>
        <h2 style={{ margin: '0 0 6px', fontSize: 23 }}>CareerSync · LLM 연구 사례</h2>
        <p style={{ margin: 0 }}>IT01 고정 가상 지원자 5명 · 현재 공고/지원자 DB의 평가가 아닙니다.</p>
      </div>
      <button type="button" className={w.btnOutline} onClick={() => void load()} disabled={busy}>{busy ? '처리 중…' : data ? '기록 새로 읽기' : '연구 자료 불러오기 (무료)'}</button>
    </div>
    {error && <p role="alert" style={{ color: '#a33' }}>{error}</p>}
    {!data && <p>로컬 연구 기능은 기본 비활성화입니다. 개발용 설정 및 해시가 일치하는 비공개 자료가 필요합니다.</p>}
    {data && <>
      <div style={{ padding: 12, margin: '16px 0', background: '#edf6f4', color: '#164d45', borderRadius: 8 }}>
        <strong>{tag}</strong><br/>
        {data.title} · 기준일 {data.reference_date} · 공고 이용 권한 {data.permission} · 사람 검토 전
        <br/>필수조건 판정은 연구용 8개 평가기준 중 필수로 표시된 조건에 한정됩니다. 실제 채용 자격 전체가 아닙니다.
      </div>
      <details style={{ marginBottom: 12 }}><summary>입력 공고 원문 및 가중치 (로컬 비공개)</summary>
        <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 350, overflow: 'auto' }}>{data.jd}</pre>
        <table style={table}><thead><tr><th style={cell}>기준</th><th style={cell}>가중치</th><th style={cell}>필수</th><th style={cell}>설명</th></tr></thead>
          <tbody>{data.criteria.map(c => <tr key={c.id}><td style={cell}>{c.name}</td><td style={cell}>{c.weight}%</td><td style={cell}>{c.required ? '예' : '아니오'}</td><td style={cell}>{c.description}</td></tr>)}</tbody></table>
      </details>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        <button type="button" aria-pressed={mode === 'recorded'} className={mode === 'recorded' ? w.btnInk : w.btnOutline} onClick={() => setMode('recorded')}>v14 실측 기록 (5명)</button>
        <button type="button" aria-pressed={mode === 'live'} className={mode === 'live' ? w.btnInk : w.btnOutline} onClick={() => setMode('live')}>신규 실행 ({data.live.length}/5명)</button>
      </div>
      {mode === 'live' && <div style={{ ...section, marginTop: 12 }}>
        {!data.live_allowed ? <p>신규 API 실행은 비활성화되어 있습니다. 공고 이용 권한 확인과 별도 서버 설정이 필요합니다.</p> : <>
          <label>가상 지원자 <select value={liveId} disabled={busy} onChange={e => { setLiveId(e.target.value); setConfirm(false); }}>
            {data.recorded.map(r => <option key={r.id} value={r.id}>{r.id}{data.attempted.includes(r.id) ? ' (실행 시도됨)' : ''}</option>)}
          </select></label>
          <p>1명당 구조화·평가·면접 생성 3회 논리적 호출. 실패 시 다른 평가로 대체하지 않습니다. 서버 프로세스당 각 지원자 최대 1회 시도.</p>
          <label><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} disabled={busy}/> 가상 자료이며 신규 API 비용 발생에 동의합니다.</label>
          <button type="button" className={w.btnOutline} disabled={busy || !confirm || data.attempted.includes(liveId)} onClick={() => void live()} style={{ marginLeft: 12 }}>3회 호출 실행</button>
        </>}
        <p>신규 평가 5명이 모두 완료되기 전에는 전체 순위를 표시하지 않습니다. 실측 기록과 새 실행 점수는 혼합하지 않습니다.</p>
      </div>}
      <h3>지원자별 Fit 및 필수조건 · {tag}</h3>
      <div style={{ overflowX: 'auto' }}><table style={table}>
        <thead><tr><th style={cell}>순위</th><th style={cell}>가상 지원자</th><th style={cell}>Fit / 100</th><th style={cell}>필수조건</th><th style={cell}>모델</th></tr></thead>
        <tbody>{results.map(r => <tr key={r.id}>
          <td style={cell}>{results.length === 5 ? rank(results, r) : '—'}</td>
          <td style={cell}><button type="button" aria-pressed={current?.id === r.id} className={w.btnOutline} onClick={() => setSelected(r.id)}>{r.id}</button></td>
          <td style={cell}><Score value={r.fit}/></td><td style={cell}>{gate[r.qualification]}</td><td style={cell}>{r.model}</td>
        </tr>)}</tbody>
      </table></div>
      {pair.length === 2 && <div style={{ ...section, marginTop: 16 }}>
        <h3>상위 2명 · {pair[0].id} vs {pair[1].id}</h3>
        <p>Fit 차이 {number(pair[0].fit - pair[1].fit)}점. 기준별 점수 × 가중치 ÷ 100으로 산출합니다.</p>
        <div style={{ overflowX: 'auto' }}><table style={table}><thead><tr><th style={cell}>평가기준</th><th style={cell}>{pair[0].id} 기여도</th><th style={cell}>{pair[1].id} 기여도</th><th style={cell}>차이</th></tr></thead>
          <tbody>{pair[0].assessment.map(a => {
            const b = pair[1].assessment.find(r => r.criterion_id === a.criterion_id);
            return b && <tr key={a.criterion_id}><td style={cell}>{a.name}</td><td style={cell}>{number(a.contribution)}</td><td style={cell}>{number(b.contribution)}</td><td style={cell}>{number(a.contribution - b.contribution)}</td></tr>;
          })}</tbody></table></div>
      </div>}
      {current && <>
        <div style={{ ...section, marginTop: 16 }}>
          <h3>{current.id} · 상세 평가 ({tag})</h3>
          <p>Fit <strong>{number(current.fit)}</strong> / 100 · 필수조건 <strong>{gate[current.qualification]}</strong> · {current.model} · {current.effort}</p>
          <details><summary>이력서 원문 (가상 지원자)</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{current.cv}</pre></details>
          <div style={{ overflowX: 'auto' }}><table style={table}><thead><tr><th style={cell}>기준</th><th style={cell}>가중치</th><th style={cell}>점수</th><th style={cell}>기여도</th><th style={cell}>판정</th></tr></thead>
            <tbody>{current.assessment.map(r => <tr key={r.criterion_id}><td style={cell}>{r.name}{r.required ? ' (필수)' : ''}</td><td style={cell}>{r.weight}%</td><td style={cell}>{r.score}</td><td style={cell}>{number(r.contribution)}</td><td style={cell}>{gate[r.condition]}</td></tr>)}</tbody></table></div>
          <h4>근거 연결 및 확인 필요 사항</h4>
          {current.assessment.map(r => {
            const s = current.structure.find(x => x.criterion_id === r.criterion_id);
            return <article key={r.criterion_id} style={{ borderTop: '1px solid #d5dce3', padding: '12px 0' }}>
              <strong>{r.name} · {r.score}점 · 기여도 {number(r.contribution)}</strong>
              <p>{r.reason}</p>
              {r.related_months !== null && <p>관련 경력 {r.related_months}개월 (LLM 판단)</p>}
              {r.quotes.map((q, i) => <blockquote key={i} style={{ margin: '6px 0', padding: '8px 12px', borderLeft: '3px solid #176d60' }}>{q.text} <small>({q.exact ? '원문 문자열 일치' : '불일치: 검토 필요'})</small></blockquote>)}
              {r.verify.length > 0 && <p><strong>면접 확인:</strong> {r.verify.join(' · ')}</p>}
              {r.flags.length > 0 && <p style={{ color: '#a33' }}>{r.flags.join(' · ')}</p>}
              {s && <details><summary>공고 요구사항과 중간 구조화 근거</summary>
                <p>{s.requirement}</p>{s.jd_quotes.map((q, i) => <blockquote key={i}>{q}</blockquote>)}
                {s.cv_evidence.map((e, i) => <p key={i}>{e.quote} — {e.polarity}: {e.interpretation}</p>)}<p>{s.uncertainty}</p>
              </details>}
            </article>;
          })}
          {current.warnings.length > 0 && <p role="status">검토 경고: {current.warnings.join(' · ')}</p>}
          <small>원문 일치는 사실 확인이나 의미적 타당성의 보증이 아닙니다.</small>
        </div>
        <div style={section}>
          <h3>{current.id} · 평가 결과 기반 면접 질문</h3>
          <p>v14 C 방식: 공고 + 이력서 + 앞선 평가 결과. 기존 실시간 음성 면접 엔진과 별도인 질문 생성 결과입니다.</p>
          {current.questions.map((q, i) => <article key={i} style={{ borderTop: '1px solid #d5dce3', padding: '12px 0' }}>
            <strong>{i+1}. {depth[q.depth]} · {q.criterion_name}</strong><p>{q.question}</p>
            <p>확인 목적: {q.target}</p><p>평가 단계 확인 사항: {q.assessment_verify.join(' · ') || '없음'}</p>
            {q.cv_quote && <blockquote>{q.cv_quote} ({q.quote_exact ? '원문 일치' : '불일치: 검토 필요'})</blockquote>}
          </article>)}
          <details><summary>실험 추적 정보</summary>
            <p>모드: {current.mode} · {current.method} · {current.model} · {current.effort}</p>
            <p>입력 SHA-256: <code style={{ overflowWrap: 'anywhere' }}>{current.input_sha256}</code></p>
            <p>평가 SHA-256: <code style={{ overflowWrap: 'anywhere' }}>{current.assessment_sha256}</code></p>
            <p>원본 실행: {data.source_run} · {data.source_archive_sha256}</p>
            <p>프로토콜: {data.protocol_sha256}</p>
            <p>처리시간: {number(current.elapsed_seconds)}초 (구조화+평가+질문)</p>
            {current.fingerprints.map(f => <p key={f} style={{ overflowWrap: 'anywhere' }}>{f}</p>)}
          </details>
        </div>
      </>}
    </>}
  </section>;
}
