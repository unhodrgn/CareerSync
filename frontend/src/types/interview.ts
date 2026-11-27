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
  id: string;
  name: string;
  importance: string | null;
  status: string;
}

export interface TurnOut {
  turn_index: number;
  topic_id: string | null;
  role: 'agent' | 'candidate' | string;
  text: string;
  created_at: string;
}

export interface SessionOut {
  id: number;
  job_id: number;
  job_title: string | null;
  job_location: string | null;
  status: 'active' | 'completed' | 'aborted' | string;
  end_reason: string | null;
  consent_version: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  topics: TopicOut[];
  turns: TurnOut[];
}

export interface CreatedSessionOut {
  session: SessionOut;
  reused: boolean;
}

export interface SessionSummaryOut {
  id: number;
  job_id: number;
  job_title: string | null;
  job_location: string | null;
  status: string;
  end_reason: string | null;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  has_feedback: boolean;
  turn_count: number;
}

export interface HistoryPageOut {
  items: SessionSummaryOut[];
  total: number;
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
