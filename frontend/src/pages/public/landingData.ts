import type { MessageKey } from '@/i18n';

export interface PreviewCriterion {
  id: string;
  labelKey: MessageKey;
  weight: number;
}

export interface PreviewCandidate {
  id: string;
  rank: string;
  initials: string;
  nameKey: MessageKey;
  metaKey: MessageKey;
  quoteKey: MessageKey;
  verifyKey: MessageKey;
  fitScore: number;
  scores: Record<string, number>;
}

export interface SeekerCategoryScore {
  id: string;
  labelKey: MessageKey;
  score: number;
}

export const PREVIEW_CRITERIA: PreviewCriterion[] = [
  { id: 'react', labelKey: 'landingSaas.preview.criterion1', weight: 40 },
  { id: 'arch', labelKey: 'landingSaas.preview.criterion2', weight: 35 },
  { id: 'test', labelKey: 'landingSaas.preview.criterion3', weight: 25 },
];

export const PREVIEW_CANDIDATES: PreviewCandidate[] = [
  {
    id: 'minh-anh',
    rank: '#1',
    initials: 'MA',
    nameKey: 'landingSaas.preview.cand1.name',
    metaKey: 'landingSaas.preview.cand1.meta',
    quoteKey: 'landingSaas.preview.cand1.quote',
    verifyKey: 'landingSaas.preview.cand1.verify',
    fitScore: 92,
    scores: { react: 96, arch: 94, test: 80 },
  },
  {
    id: 'quoc-bao',
    rank: '#2',
    initials: 'QB',
    nameKey: 'landingSaas.preview.cand2.name',
    metaKey: 'landingSaas.preview.cand2.meta',
    quoteKey: 'landingSaas.preview.cand2.quote',
    verifyKey: 'landingSaas.preview.cand2.verify',
    fitScore: 88,
    scores: { react: 89, arch: 84, test: 93 },
  },
  {
    id: 'sarah-lim',
    rank: '#3',
    initials: 'SL',
    nameKey: 'landingSaas.preview.cand3.name',
    metaKey: 'landingSaas.preview.cand3.meta',
    quoteKey: 'landingSaas.preview.cand3.quote',
    verifyKey: 'landingSaas.preview.cand3.verify',
    fitScore: 84,
    scores: { react: 90, arch: 82, test: 76 },
  },
];

export const SEEKER_PREVIEW_CATEGORIES: SeekerCategoryScore[] = [
  { id: 'skill', labelKey: 'landingSaas.preview.seeker.catSkill', score: 91 },
  { id: 'exp', labelKey: 'landingSaas.preview.seeker.catExperience', score: 86 },
  { id: 'pref', labelKey: 'landingSaas.preview.seeker.catPreferences', score: 90 },
];

export const SEEKER_PREVIEW_MATCH_SCORE = 89;

export const LANDING_FAQS: { qKey: MessageKey; aKey: MessageKey }[] = [
  { qKey: 'landingSaas.faq.q1', aKey: 'landingSaas.faq.a1' },
  { qKey: 'landingSaas.faq.q2', aKey: 'landingSaas.faq.a2' },
  { qKey: 'landingSaas.faq.q3', aKey: 'landingSaas.faq.a3' },
  { qKey: 'landingSaas.faq.q4', aKey: 'landingSaas.faq.a4' },
  { qKey: 'landingSaas.faq.q5', aKey: 'landingSaas.faq.a5' },
  { qKey: 'landingSaas.faq.q6', aKey: 'landingSaas.faq.a6' },
];
