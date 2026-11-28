// Mirrors backend/app/schemas/interview.py.

export interface ConsentItemOut {
  key: string;
  text: string;
}

export interface ConsentTextOut {
  version: string;
  title: string;
  items: ConsentItemOut[];
}

export interface JoinOut {
  url: string;
  token: string;
  room_name: string;
  identity: string;
  expires_at: string;
}

export interface InterviewCreateIn {
  consent_transcript: boolean;
  consent_version: string;
  depth?: 1 | 2 | 3;
}

export interface TopicOut {
  topic_id: string;
  kind: string;
  criterion_name: string | null;
  importance: string | null;
  depth: number | null;
  status: string;
}

export interface TurnOut {
  seq: number;
  role: 'agent' | 'candidate' | string;
  kind: string;
  text: string;
}

export interface SessionOut {
  id: number;
  job_id: number;
  job_title: string;
  status: 'planning' | 'created' | 'active' | 'completed' | 'aborted' | string;
  end_reason: string | null;
  plan_method: string | null;
  depth: number | null;
  max_seconds: number | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  active_until: string | null;
  expires_at: string;
  joinable: boolean;
  accepting_turns: boolean;
  end_grace_open: boolean;
  feedback_status: 'none' | 'ready' | string;
  topics: TopicOut[];
  turns: TurnOut[];
  notice: string;
}

export interface CreatedSessionOut {
  session: SessionOut;
  limited: boolean;
}

export interface SessionSummaryOut {
  id: number;
  job_id: number;
  job_title: string;
  status: string;
  end_reason: string | null;
  created_at: string;
  ended_at: string | null;
  active_until: string | null;
  expires_at: string;
  joinable: boolean;
  feedback_status: 'none' | 'ready' | string;
}

export interface HistoryPageOut {
  items: SessionSummaryOut[];
  next_before_id: number | null;
  active: SessionSummaryOut | null;
  notice: string;
}

export interface FeedbackTopicOut {
  topic_id: string;
  name: string;
  importance: string | null;
  status: string;
}

export interface FeedbackStrengthOut {
  topic_id: string;
  text: string;
  quotes: string[];
}

export interface FeedbackGapOut {
  topic_id: string;
  text: string;
}

export interface FeedbackPracticeQuestionOut {
  topic_id: string;
  question: string;
}

export interface FeedbackResourceLinkOut {
  topic_id: string;
  skill: string;
  title: string;
  url: string;
}

export interface FeedbackUncoveredOut {
  topic_id: string;
  name: string;
  importance: string;
  reason: string;
}

export interface FeedbackReportOut {
  method: string;
  topics: FeedbackTopicOut[];
  strengths: FeedbackStrengthOut[];
  gaps: FeedbackGapOut[];
  improvements: string[];
  practice_questions: FeedbackPracticeQuestionOut[];
  resources: FeedbackResourceLinkOut[];
  uncovered: FeedbackUncoveredOut[];
  notes: string[];
  rules_sections: string[];
  rubric_notice: string;
}

export interface FeedbackOut {
  report: FeedbackReportOut;
  final: boolean;
  limited: boolean;
  reason: string | null;
  generated_at: string | null;
  notice: string;
}
