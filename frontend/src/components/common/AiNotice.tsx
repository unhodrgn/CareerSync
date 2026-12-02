import { AiMark } from '@/components/common/Ai';
import { t } from '@/i18n';
import ui from './ui.module.css';

/** `method` of an AI response: "rules", "rule:…", "llm:<model>" or "seeker". */
function methodLabel(method?: string): string | null {
  if (!method) return null;
  if (method === 'seeker') return t('common.method.seeker');
  if (method.startsWith('llm')) return t('common.method.llm');
  if (method.startsWith('rule')) return t('common.method.rules');
  return null;
}

const STANDARD_AI_NOTICE = 'AI analysis is for reference only. The company makes the final hiring decision.';

/** Localizes the standard backend `AI_NOTICE` for UI display while preserving any custom notice verbatim. */
export function localizeAiNotice(notice: string): string {
  return notice.includes(STANDARD_AI_NOTICE) ? notice.replaceAll(STANDARD_AI_NOTICE, t('ai.notice')) : notice;
}

/**
 * Shown wherever AI output appears (CLAUDE.md AI rule 6), in the AI style (the blue AI pill, DESIGN.md AI markers).
 */
export function AiNotice({ notice, method, inBox = false }: { notice: string; method?: string; inBox?: boolean }) {
  const label = methodLabel(method);
  const text = localizeAiNotice(notice);
  return (
    <p className={ui.aiNotice}>
      {/* Inside an AI box the box's own label (AI analysis / AI generated) already marks it */}
      {!inBox && (
        <AiMark />
      )}
      <span>{text}</span>
      {label && <span className={ui.aiMethod}>{label}</span>}
    </p>
  );
}
