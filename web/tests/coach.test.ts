import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  evaluateRetry,
  selectTarget,
  type Segment,
} from '../src/server/voice/coach-assessment';

function phrase(text: string, index: number, gap: number): Segment {
  return {
    score: 85,
    words: text.split(' ').map((word, i) => {
      const start = i * 200 + (i >= index ? gap : 0);
      return {
        text: word,
        start,
        end: start + 190,
        flat: false,
        confidence: i === index && gap >= 300 ? 1.3 : 0,
      };
    }),
  };
}

test('select a complete phrasal verb, compare the same boundary and reject omissions', () => {
  const { target, score } = selectTarget(
    [phrase('he wanted to check it out before he bought the camera', 4, 500)],
    ''
  );
  assert.equal(score, 85);
  assert.ok(target);
  assert.equal(target.text, 'check it out');
  assert.equal(target.startMs, 450);
  assert.equal(target.endMs, 1890);
  assert.equal(
    evaluateRetry(target, [phrase('check it out', 1, 0)]),
    'improved'
  );
  assert.equal(
    evaluateRetry(target, [phrase('check it out', 1, 500)]),
    'pause'
  );
  assert.equal(evaluateRetry(target, [phrase('check out', 1, 0)]), 'uncertain');
});
test('clause boundaries and unavailable scores remain practice suggestions', () => {
  const { target } = selectTarget(
    [phrase('the camera was broken so he took it back', 4, 600)],
    ''
  );
  assert.equal(target?.boundary, undefined);
  const fallback = selectTarget([], 'My own words.');
  assert.equal(fallback.target?.text, 'My own words');
  assert.equal(fallback.score, undefined);
  assert.equal(selectTarget([], '').target, undefined);
});
