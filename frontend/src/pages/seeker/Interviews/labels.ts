import type { PillTone } from '@/components/common/DesignBlocks';
import { t, type MessageKey } from '@/i18n';

export const DEPTH_OPTIONS = [
  { value: 1 as const, titleKey: 'm6.sInt.depth1Title' as const, subKey: 'm6.sInt.depth1Sub' as const },
  { value: 2 as const, titleKey: 'm6.sInt.depth2Title' as const, subKey: 'm6.sInt.depth2Sub' as const },
  { value: 3 as const, titleKey: 'm6.sInt.depth3Title' as const, subKey: 'm6.sInt.depth3Sub' as const },
];

export const TOPIC_TONE: Record<string, PillTone> = {
  demonstrated: 'emerald',
  partial: 'amber',
  not_shown: 'red',
  skipped: 'neutral',
  asked: 'blue',
  not_asked: 'neutral',
};

export function topicLabel(tp: { criterion_name: string | null; kind: string; topic_id: string }): string {
  if (tp.criterion_name) return tp.criterion_name;
  const raw = tp.kind || tp.topic_id;
  return raw.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

export function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function isActiveSessionStatus(status: string): boolean {
  return status === 'planning' || status === 'created' || status === 'live';
}

const SESSION_STATUS_KEY: Record<string, MessageKey> = {
  planning: 'm6.sInt.status.planning',
  created: 'm6.sInt.status.created',
  live: 'm6.sInt.status.live',
  completed: 'm6.sInt.status.completed',
  aborted: 'm6.sInt.status.aborted',
};

const TOPIC_STATUS_KEY: Record<string, MessageKey> = {
  demonstrated: 'm6.sInt.topicStatus.demonstrated',
  partial: 'm6.sInt.topicStatus.partial',
  not_shown: 'm6.sInt.topicStatus.not_shown',
  skipped: 'm6.sInt.topicStatus.skipped',
  asked: 'm6.sInt.topicStatus.asked',
  not_asked: 'm6.sInt.topicStatus.not_asked',
};

export function sessionStatusLabel(status: string): string {
  const key = SESSION_STATUS_KEY[status];
  return key ? t(key) : status;
}

export function topicStatusLabel(status: string): string {
  const key = TOPIC_STATUS_KEY[status];
  return key ? t(key) : status.replace(/_/g, ' ');
}
