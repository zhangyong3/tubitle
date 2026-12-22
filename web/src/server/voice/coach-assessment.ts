import { createHmac } from 'node:crypto';

import type { CoachResult, CoachTarget } from '@/lib/coach-protocol';

export interface Word {
  text: string;
  start: number;
  end: number;
  confidence: number;
  flat: boolean;
}
export interface Segment {
  words: Word[];
  score?: number;
}

export function signAssessment(key: string, nonce: string) {
  return createHmac('sha256', key)
    .update('assessment-v1:' + nonce)
    .digest('hex');
}

function gap(words: Word[], index: number) {
  return words[index].start - words[index - 1].end;
}

export function selectTarget(segments: Segment[], transcript: string) {
  let weighted = 0;
  let duration = 0;
  let best: CoachTarget | undefined;
  let practice: CoachTarget | undefined;
  for (const { words, score } of segments) {
    if (!words.length) continue;
    const span = words[words.length - 1].end - words[0].start;
    if (score !== undefined && span > 0) {
      weighted += span * score;
      duration += span;
    }
    if (words.length < 2) continue;
    const clip = (from: number, to: number) => ({
      text: words
        .slice(from, to)
        .map((w) => w.text)
        .join(' '),
      startMs: Math.max(0, words[from].start - 150),
      endMs: words[to - 1].end + 200,
    });
    const flat = words.some((w) => w.flat);
    const weak = words
      .slice(1, 7)
      .find((w) => /^(to|a|of|for)$/.test(w.text.toLowerCase()));
    const cue = weak
      ? '试着把 ' + weak.text + ' 轻轻带过，听听整句的节奏。'
      : '听示范，把意思相关的几个词一起说出来。';
    if (!practice || flat)
      practice = {
        ...clip(0, Math.min(8, words.length)),
        cue: flat ? '这句语调比较平，试着突出一个重点词。' : cue,
      };
    for (let i = 1; i < words.length; i++) {
      const left = words[i - 1].text.toLowerCase();
      const right = words[i].text.toLowerCase();
      const ms = gap(words, i);
      // Conservative shortlist: favor a complement or an unfinished function word.
      if (
        words[i].confidence <= 0.75 ||
        ms < 220 ||
        ms > 1600 ||
        (!/^(it|them|him|her|us|me|you|up|out|off|to)$/.test(right) &&
          !/^(the|a|an|my|your|to|for|of|can|will|would|could|should)$/.test(
            left
          ))
      )
        continue;
      if (ms <= (best?.gapMs ?? 0)) continue;
      const particle = /^(up|out|off|in|on|back|away|down|over)$/.test(
        words[i + 1]?.text.toLowerCase() ?? ''
      );
      const from =
        particle || /^(it|them|him|her|us|me|you)$/.test(right)
          ? i - 1
          : Math.max(0, i - 2);
      let to = particle ? i + 2 : Math.min(words.length, i + 3);
      for (let j = i + 1; j < to; j++) {
        if (
          /^(because|before|after|and|but|so|when|if|while)$/.test(
            words[j].text.toLowerCase()
          )
        ) {
          to = j;
          break;
        }
      }
      best = {
        ...clip(from, to),
        boundary: i - from,
        gapMs: ms,
        cue:
          '在 ' + left + ' 和 ' + right + ' 之间停了一下。把它们一口气带过去。',
      };
    }
  }
  const text = transcript
    .trim()
    .split(/[.!?]/)[0]
    .split(/\s+/)
    .slice(0, 8)
    .join(' ');
  const target =
    best ??
    practice ??
    (text ? { text, cue: '跟着老师模仿这段话的节奏。' } : undefined);
  return {
    target,
    score: duration ? Math.round(weighted / duration) : undefined,
  };
}

export function evaluateRetry(
  target: CoachTarget,
  segments: Segment[]
): CoachResult {
  const words = segments.flatMap((s) => s.words);
  const expected = target.text.toLowerCase().split(/\s+/);
  if (
    !expected.every((w, i) => words[i]?.text.toLowerCase() === w) ||
    words.length !== expected.length
  )
    return 'uncertain';
  if (!target.boundary || !target.gapMs) return 'practice';
  const ms = gap(words, target.boundary);
  if (
    ms >= 0 &&
    ms <= target.gapMs * 0.55 &&
    target.gapMs - ms >= 150 &&
    words[target.boundary].confidence <= 0.75
  )
    return 'improved';
  return ms >= 220 && words[target.boundary].confidence > 0.75
    ? 'pause'
    : 'uncertain';
}
