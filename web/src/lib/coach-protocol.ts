export type CoachPhase =
  | 'question'
  | 'retell'
  | 'response'
  | 'demo'
  | 'retry'
  | 'checking'
  | 'feedback'
  | 'done';
export type CoachAction =
  'listen' | 'submit' | 'repeat' | 'slow' | 'explain' | 'again';
export type CoachResult =
  'improved' | 'pause' | 'uncertain' | 'practice' | 'silent';

export interface CoachTarget {
  text: string;
  cue: string;
  startMs?: number;
  endMs?: number;
  boundary?: number;
  gapMs?: number;
}

export interface CoachUpdate {
  phase: CoachPhase;
  target?: CoachTarget;
  score?: number;
  result?: CoachResult;
  attempt?: number;
  degraded?: boolean;
  retryText?: string;
}

export const resultText: Record<CoachResult, string> = {
  improved: '这次两个词之间的停顿明显缩短了。',
  pause: '这次中间还有停顿，可以把标出的词一口气说完。',
  uncertain: '这次没能可靠对齐，听听两次录音的区别。',
  practice: '完成了语块练习，听听你和老师的节奏。',
  silent: '没听到清楚的声音，请检查麦克风后再试。',
};
