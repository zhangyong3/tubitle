import { createFileRoute } from '@tanstack/react-router';
import { readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';
import {
  completeGuestAnalysis,
  guestAnalysisId,
  guestCompleted,
  guestQuota,
  issueGuestAnalysisToken,
  refundGuestAnalysis,
  reserveGuestAnalysis,
} from '@/server/learning/guest-analysis';
import { z } from 'zod';

import {
  AnalysisProviderError,
  generateAnalysis,
} from '@/core/ai/openai-analysis';
import * as analysis from '@/modules/analysis/service';
import { getAllConfigs } from '@/modules/config/service';
import { AiBudgetError, budgetScope } from '@/lib/ai-budget';
import { aiTrialOffer } from '@/lib/ai-trial';
import {
  isAnalysisLanguage,
  MAX_ANALYSIS_TEXT_LENGTH,
  PROFICIENCY_LEVELS,
} from '@/lib/analysis-prompt';
import { getMembershipCredits } from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respJson } from '@/lib/resp';

const input = z
  .object({
    sentence: z.string().trim().min(1).max(MAX_ANALYSIS_TEXT_LENGTH),
    requestId: z.string().uuid(),
    videoId: z
      .string()
      .regex(/^[\w-]{11}$/)
      .optional(),
    videoTitle: z.string().trim().max(500).optional(),
    targetLanguage: z.string().refine(isAnalysisLanguage).default('zh'),
    proficiencyLevel: z.enum(PROFICIENCY_LEVELS).optional(),
  })
  .strict();
// Non-literal import also permits the Node deployment and isolated API tests.
const CF_WORKERS_MODULE = 'cloudflare:workers';
const analysisFailureMessages: Record<string, string> = {
  AI_BUDGET_EXHAUSTED: '今日 AI 试用服务已达上限，请稍后再试。',
  TRUNCATED: '大模型达到输出长度上限，解析被截断。本次未扣除积分，请重试。',
  TIMEOUT: 'AI 解析超时，本次未扣除积分，请重试。',
  STREAM_READ_FAILED: '大模型连接意外中断，本次未扣除积分，请重试。',
};
export async function handleExtensionAnalysis(request: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 100,
    keyPrefix: 'analysis-ip',
  });
  if (limited) return limited;
  let reservation: { id: string; result: string | null } | undefined;
  let userId: string | undefined;
  const refund = (id: string) =>
    userId ? analysis.refund(userId, id) : refundGuestAnalysis(id);
  try {
    const access = await authorizeExtension(request, true);
    if (access.response) return access.response;
    userId = access.userId;
    const guest = guestAnalysisId(request);
    if (!userId && !guest) {
      if (request.method === 'GET')
        return respData(
          { guestToken: await issueGuestAnalysisToken(request) },
          { headers }
        );
      return respJson(
        -1,
        '请重新获取访客额度',
        { reason: 'GUEST_TOKEN_REQUIRED' },
        { status: 401, headers }
      );
    }
    const userLimited =
      userId &&
      enforceMinIntervalRateLimit(request, {
        intervalMs: 200,
        keyPrefix: 'analysis-user',
        extraKey: userId,
      });
    if (userLimited) return userLimited;
    const guestUses = userId ? await guestCompleted(userId, guest) : 0;
    if (request.method === 'GET')
      return respData(
        userId
          ? await analysis.quota(userId, undefined, guestUses)
          : await guestQuota(guest!),
        { headers }
      );
    const parsed = input.safeParse(await readLearningBody(request, 128 * 1024));
    if (!parsed.success)
      return respJson(-1, '解析请求格式无效', undefined, {
        status: 400,
        headers,
      });
    const budget = !userId
      ? 'ai_guest_analysis_budget'
      : (await getMembershipCredits(userId)).trialEndsAt
        ? 'ai_trial_budget'
        : undefined;
    reservation = userId
      ? await analysis.reserve(
          access.userId,
          parsed.data.requestId,
          parsed.data.sentence,
          undefined,
          parsed.data.targetLanguage,
          parsed.data.videoId
            ? [
                {
                  videoId: parsed.data.videoId,
                  videoTitle: parsed.data.videoTitle || '',
                },
              ]
            : undefined,
          guestUses
        )
      : await reserveGuestAnalysis(
          guest!,
          parsed.data.requestId,
          parsed.data.sentence,
          parsed.data.targetLanguage
        );
    const owner = userId;
    const claimed = reservation;
    const config = claimed.result ? {} : await getAllConfigs();
    const workerRuntime = await import(
      /* @vite-ignore */ CF_WORKERS_MODULE
    ).catch(() => undefined);
    const controller = new AbortController();
    const signal = AbortSignal.any([request.signal, controller.signal]);
    const encoder = new TextEncoder();
    let cancelled = false;
    let settled!: () => void;
    const finished = new Promise<void>((resolve) => {
      settled = resolve;
    });
    const body = new ReadableStream<Uint8Array>({
      async start(stream) {
        const send = (payload: unknown) => {
          if (!cancelled)
            stream.enqueue(
              encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
            );
        };
        try {
          signal.throwIfAborted();
          const delta = (content: string) =>
            send({ choices: [{ delta: { content } }] });
          if (claimed.result) delta(claimed.result);
          else {
            const generate = () =>
              generateAnalysis(
                parsed.data.sentence,
                parsed.data.targetLanguage,
                config,
                signal,
                delta,
                parsed.data.proficiencyLevel
              );
            const generated = await (budget
              ? budgetScope.run(budget, generate)
              : generate());
            signal.throwIfAborted();
            if (owner)
              await analysis.complete(owner, claimed.id, generated.text);
            else await completeGuestAnalysis(claimed.id, generated.text);
            if (generated.streamFailure)
              console.info('[sentence-analysis] recovered', {
                code: generated.streamFailure,
              });
          }
          send({ choices: [{ delta: {}, finish_reason: 'stop' }] });
          if (!cancelled) stream.enqueue(encoder.encode('data: [DONE]\n\n'));
        } catch (error) {
          const code =
            error instanceof AnalysisProviderError
              ? error.code
              : error instanceof AiBudgetError
                ? error.message
                : 'ANALYSIS_FAILED';
          if (!signal.aborted) {
            const status =
              error instanceof AnalysisProviderError ? error.status : undefined;
            console.warn('[sentence-analysis]', { code, status });
          }
          if (!claimed.result) await refund(claimed.id);
          send({
            error: {
              message:
                analysisFailureMessages[code] ??
                'AI 解析未完整完成，本次未扣除积分，请稍后重试',
            },
          });
        } finally {
          try {
            if (!cancelled) stream.close();
          } finally {
            settled();
          }
        }
      },
      cancel() {
        cancelled = true;
        controller.abort();
      },
    });
    // Give quota cleanup time to finish even after the client disconnects.
    workerRuntime?.waitUntil(finished);
    return new Response(body, {
      headers: {
        ...headers,
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'private, no-store, no-transform',
        'x-accel-buffering': 'no',
      },
    });
  } catch (error) {
    if (reservation && !reservation.result) await refund(reservation.id);
    if (error instanceof analysis.AnalysisError) {
      let reason = error.code;
      if (userId && reason === 'QUOTA_EXHAUSTED') {
        const offer = await aiTrialOffer(userId);
        if (offer.eligible)
          reason = offer.available
            ? 'ANALYSIS_TRIAL_OFFER'
            : 'ANALYSIS_TRIAL_UNAVAILABLE';
        else if (offer.firstTrial) reason = 'ANALYSIS_IN_PROGRESS';
      }
      return respJson(
        -1,
        error.message,
        { reason, quota: error.detail },
        { status: error.status, headers }
      );
    }
    const invalid =
      error instanceof SyntaxError ||
      (error instanceof Error &&
        ['Expected JSON', 'Missing body', 'Body too large'].includes(
          error.message
        ));
    return respJson(
      -1,
      invalid
        ? '解析请求格式无效'
        : 'AI 解析暂不可用，本次未扣除积分，请稍后重试',
      undefined,
      { status: invalid ? 400 : 503, headers }
    );
  }
}
export const Route = createFileRoute('/api/extension/analysis')({
  server: {
    handlers: {
      GET: ({ request }) => handleExtensionAnalysis(request),
      POST: ({ request }) => handleExtensionAnalysis(request),
    },
  },
});
