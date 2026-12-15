import { readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';
import { z } from 'zod';

import { subtitleModel } from '@/core/ai/subtitle-translation';
import { AtomicGuardError } from '@/core/db/atomic';
import { getAllConfigs } from '@/modules/config/service';
import * as service from '@/modules/subtitle-ai/service';
import { isAnalysisLanguage } from '@/lib/analysis-prompt';
import {
  MembershipCreditsError,
  SubtitleDailyLimitError,
} from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respJson } from '@/lib/resp';
import {
  MAX_SUBTITLE_CHARACTERS,
  subtitleCharacters,
  subtitleCredits,
} from '@/lib/subtitle-ai';
import {
  consumeSubtitleApiRate,
  SubtitleAiRateError,
} from '@/lib/subtitle-ai-rate-limit';

const input = z
  .object({
    videoId: z.string().regex(/^[\w-]{11}$/),
    videoTitle: z.string().trim().max(500).optional(),
    source: z.string().regex(/^(?:[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2})?$/),
    target: z.string().refine(isAnalysisLanguage),
    cues: z
      .array(
        z
          .object({
            text: z.string().trim().min(1).max(6000),
            startMs: z.number().min(0).max(604800000),
            endMs: z.number().min(0).max(604800000),
          })
          .strict()
      )
      .min(1)
      .max(5000),
  })
  .strict()
  .refine(
    (value) =>
      value.cues.every(
        (cue, i) =>
          cue.endMs >= cue.startMs &&
          (!i || cue.startMs >= value.cues[i - 1].startMs)
      ) &&
      value.cues.reduce((sum, cue) => sum + cue.text.length, 0) <= 200_000 &&
      subtitleCharacters(value.cues) > 0 &&
      subtitleCharacters(value.cues) <= MAX_SUBTITLE_CHARACTERS
  );
const submission = z
  .object({ action: z.enum(['lookup', 'start']), input })
  .strict();
export async function handleSubtitleAi(request: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  try {
    const auth = await authorizeExtension(request);
    if (auth.response) return auth.response;
    if (request.headers.get('x-tubitle-account') !== auth.userId)
      return respJson(-1, '账户已切换，请重试', undefined, {
        status: 401,
        headers,
      });
    const limited = enforceMinIntervalRateLimit(request, {
      intervalMs: 200,
      keyPrefix: 'subtitle-ai',
      burst: 8,
      extraKey: auth.userId,
    });
    if (limited) return limited;
    await consumeSubtitleApiRate(auth.userId, 'all');
    if (request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      if (params.has('videoId')) {
        const videoId = params.get('videoId') || '';
        const target = params.get('target') || '';
        if (!/^[\w-]{11}$/.test(videoId) || !isAnalysisLanguage(target))
          return respJson(-1, '视频或翻译语言无效', undefined, { status: 400, headers });
        const transcript = await service.completedVideoTranslation(auth.userId, videoId, target);
        return respData({ transcript }, { headers });
      }
      const id = params.get('id') || '';
      if (!/^[a-f0-9]{64}$/.test(id))
        return respJson(-1, '翻译任务无效', undefined, {
          status: 400,
          headers,
        });
      const result = await service.result(auth.userId, id);
      return result
        ? respData(result, { headers })
        : respJson(-1, '翻译任务不存在', undefined, { status: 404, headers });
    }
    const parsed = submission.safeParse(
      await readLearningBody(request, 2 * 1024 * 1024)
    );
    if (!parsed.success)
      return respJson(-1, '字幕格式无效，最多支持 10 万有效字符', undefined, {
        status: 400,
        headers,
      });
    const { action, input: value } = parsed.data;
    if (action === 'start') await consumeSubtitleApiRate(auth.userId, 'start');
    const model = subtitleModel(await getAllConfigs());
    const id = service.translationIdentity(value, model);
    if (action === 'lookup') {
      const task = await service.result(auth.userId, id);
      return respData(
        {
          task,
          credits: subtitleCredits(value.cues),
        },
        { headers }
      );
    }
    const { task, accepted } = await service.submit(auth.userId, value, model);
    // The cron scan is a DB-first recovery path if enqueue fails after charging.
    const queue = (globalThis as any).__CF_ENV__?.SUBTITLE_QUEUE;
    if (accepted && queue && ['queued', 'running'].includes(task.status))
      await queue.send({ id: task.id }).catch(() => undefined);
    return respData(task, { headers });
  } catch (error) {
    if (error instanceof SubtitleDailyLimitError)
      return respJson(
        -1,
        '免费用户每天仅可使用一次 AI 智能翻译，请明天再试或升级 Pro。',
        { reason: 'SUBTITLE_DAILY_LIMIT' },
        { status: 403, headers }
      );
    if (error instanceof SubtitleAiRateError)
      return respJson(
        -1,
        error.message,
        { reason: 'RATE_LIMITED' },
        {
          status: 429,
          headers: {
            ...headers,
            'retry-after': String(error.retryAfterSeconds),
          },
        }
      );
    if (
      error instanceof Error &&
      ['AI_NOT_CONFIGURED', 'Invalid AI endpoint'].includes(error.message)
    )
      return respJson(
        -1,
        'AI 字幕翻译暂不可用，请稍后重试',
        { reason: 'NOT_CONFIGURED' },
        { status: 503, headers }
      );
    if (error instanceof MembershipCreditsError)
      return respJson(
        -1,
        '积分不足，无法进行 AI 字幕翻译',
        { reason: 'INSUFFICIENT_CREDITS' },
        { status: 403, headers }
      );
    if (
      error instanceof AtomicGuardError ||
      error instanceof service.SubtitleAiError
    )
      return respJson(-1, error.message, undefined, {
        status: error instanceof service.SubtitleAiError ? error.status : 409,
        headers,
      });
    const invalid =
      error instanceof SyntaxError ||
      (error instanceof Error &&
        ['Expected JSON', 'Missing body', 'Body too large'].includes(
          error.message
        ));
    return respJson(
      -1,
      invalid ? '字幕格式无效' : 'AI 字幕翻译暂不可用，请稍后重试',
      undefined,
      { status: invalid ? 400 : 503, headers }
    );
  }
}
