import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import {
  STANDARD_VOICE_CREDIT_MS,
  VOICE_CREDIT_MS,
  VOICE_LIMIT_MS,
  voiceCreditMs,
} from '../src/lib/voice-protocol';
import { VoiceMeter } from '../src/server/voice/meter';
import { GuidedVoice, readLessonDecision } from '../src/server/voice/guided';

const dir = await mkdtemp(join(tmpdir(), 'tubitle-voice-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${dir}/test.db`,
  AUTH_SECRET: 'isolated-voice-test-secret-not-a-real-credential',
  NODE_ENV: 'test',
});
execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

const { db } = await import('../src/core/db');
const { config, credit, subscription, user } =
  await import('../src/config/db/schema');
const { eq } = await import('drizzle-orm');
const { getMembershipCredits, MembershipCreditsError } =
  await import('../src/lib/membership-credits');
const {
  chargeVoiceCredit,
  finalizeVoiceCredit,
  getTodayVoiceDurationSeconds,
  getVoiceDurationTotalsForUsers,
  parseVoiceDurationSeconds,
  revokeVoiceCredit,
  voiceAccess,
} = await import('../src/server/voice/access');
const { issueVoiceTicket, verifyVoiceTicket, voiceTicketSecret } =
  await import('../src/server/voice/ticket');
const { VoiceSocket } = await import('../src/server/voice/socket');
const { geminiLiveKey, geminiSetup, voiceOpeningTurn } =
  await import('../src/server/voice/gemini');
const {
  azureAsrLocales,
  azureVoiceName,
  buildAzureSsml,
  deepgramLanguage,
  encodePcm16kWav,
  sanitizeForSpeech,
  SentenceBuffer,
  shouldUseAzureFastAsr,
  StandardVoiceSession,
  standardVoiceSystemPrompt,
} = await import('../src/server/voice/standard');
const { filterPublicConfigs, getAdminConfigs, getAllConfigs, saveConfigs } =
  await import('../src/modules/config/service');

test('each opening prompt starts a complete Gemini turn without microphone audio', () => {
  for (const focused of [false, true]) {
    const focus = 'Now guys, I am not saying that you need to build a bunker.';
    const { clientContent } = voiceOpeningTurn(focused ? focus : undefined);
    assert.equal(clientContent.turnComplete, true);
    assert.equal(clientContent.turns[0].role, 'user');
    assert.match(
      clientContent.turns[0].parts[0].text,
      focused ? /selected subtitle/ : /WHOLE-TOPIC RETELL/
    );
    assert.match(
      clientContent.turns[0].parts[0].text,
      focused ? /practice question in the learning language/ : /summarize the main idea/
    );
    if (focused) assert.ok(clientContent.turns[0].parts[0].text.includes(JSON.stringify(focus)));
  }
});

test('the tutor models pronunciation and defaults to English practice and automatic replies for older extensions', () => {
  const { systemInstruction, tools, generationConfig } = geminiSetup(
    {
      videoId: 'abcdefghijk',
      title: 'Test video',
      focusSentence: 'Put it off.',
      subtitles: [],
      partialTranscript: false,
    },
    { voice: 'Kore' }
  );
  const prompt = systemInstruction.parts[0].text;
  assert.deepEqual(generationConfig.speechConfig, {
    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
  });
  assert.match(prompt, /AUTO LANGUAGE POLICY: Default to speaking in English \(en\)/);
  assert.match(prompt, /^You are the learner's teacher of English \(en\)/);
  assert.match(prompt, /slang.*word stress and sentence stress/);
  assert.match(
    prompt,
    /wait for the learner to answer in the learning language/
  );
  assert.match(prompt, /give a hint or a sample answer/);
  assert.match(prompt, /a farewell used in a practice exercise/);
  assert.deepEqual(
    tools.flatMap(({ functionDeclarations }) =>
      functionDeclarations.map(({ name }) => name)
    ),
    ['end_voice_session']
  );
});
test('examples and practice follow the learning language independently of replies and subtitle quotes', () => {
  const reference = {
    videoId: 'abcdefghijk',
    title: 'Test video',
    subtitleLanguage: 'en',
    focusSentence: 'Put it off.',
    subtitles: [],
    partialTranscript: false,
  };
  const fixed = geminiSetup(reference, {
    learningLanguage: 'ja',
    replyLanguage: 'zh-TW',
  }).systemInstruction.parts[0].text;
  const auto = geminiSetup(reference, {
    learningLanguage: 'ja',
  }).systemInstruction.parts[0].text;
  for (const prompt of [fixed, auto]) {
    assert.match(prompt, /^You are the learner's teacher of Japanese \(ja\)/);
    assert.match(
      prompt,
      /Use the learning language for examples, pronunciation demonstrations, practice questions/
    );
    assert.match(prompt, /Quote subtitles verbatim in their original language/);
    assert.ok(prompt.endsWith(JSON.stringify(reference)));
  }
  assert.match(
    fixed,
    /Use Taiwan Mandarin Chinese \(zh-TW\).*starting with the opening turn/
  );
  assert.doesNotMatch(fixed, /AUTO LANGUAGE POLICY:/);
  assert.match(
    auto,
    /AUTO LANGUAGE POLICY: Default to speaking in Japanese \(ja\)/
  );
});

test('the tutor identifies itself by the learning language even when the reply and subtitle languages differ', () => {
  const reference = {
    videoId: 'abcdefghijk',
    title: 'Test video',
    subtitleLanguage: 'en',
    subtitles: [],
    partialTranscript: false,
  };
  for (const [learningLanguage, teacherLanguage] of [
    ['fr', 'French (fr)'],
    ['zh', 'Simplified Chinese (zh)'],
  ] as const) {
    const prompt = geminiSetup(reference, {
      learningLanguage,
      replyLanguage: 'ja',
    }).systemInstruction.parts[0].text;
    assert.ok(
      prompt.startsWith(`You are the learner's teacher of ${teacherLanguage}.`)
    );
    assert.match(prompt, /Use Japanese \(ja\) for explanations/);
  }
});

test('Live voice prompt enforces Mainland Putonghua for Simplified Chinese and Taiwan Mandarin for Traditional Chinese', () => {
  const reference = {
    videoId: 'abcdefghijk',
    title: 'Test video',
    subtitleLanguage: 'en',
    subtitles: [],
    partialTranscript: false,
  };
  const simplified = geminiSetup(reference, {
    learningLanguage: 'en',
    replyLanguage: 'zh',
  }).systemInstruction.parts[0].text;
  assert.match(simplified, /MAINLAND MANDARIN ACCENT \(zh-CN\):.*Mainland China Mandarin/);
  assert.match(simplified, /Use Standard Mainland Mandarin Chinese \(zh-CN, Putonghua\)/);
  assert.doesNotMatch(simplified, /Taiwan|Hong Kong/);

  const traditional = geminiSetup(reference, {
    learningLanguage: 'en',
    replyLanguage: 'zh-TW',
  }).systemInstruction.parts[0].text;
  assert.match(traditional, /TAIWAN MANDARIN ACCENT \(zh-TW\):.*Taiwan Mandarin/);
  assert.match(traditional, /Use Taiwan Mandarin Chinese \(zh-TW\)/);
  assert.doesNotMatch(traditional, /Mainland|Beijing/);

  const autoZh = geminiSetup(reference, {
    learningLanguage: 'en',
    replyLanguage: 'auto',
    nativeLanguage: 'zh',
  }).systemInstruction.parts[0].text;
  assert.match(autoZh, /MAINLAND MANDARIN ACCENT \(zh-CN\):/);
  assert.match(autoZh, /Standard Mainland Mandarin Chinese \(zh-CN, Putonghua\)/);

  const nonChinese = geminiSetup(reference, {
    learningLanguage: 'en',
    replyLanguage: 'ja',
  }).systemInstruction.parts[0].text;
  assert.doesNotMatch(nonChinese, /MAINLAND MANDARIN ACCENT|TAIWAN MANDARIN ACCENT/);
});

test('admin Gemini credentials are encrypted, masked and refreshed for new sessions', async () => {
  const previousEncryptionKey = process.env.CONFIG_ENCRYPTION_KEY;
  const previousGeminiKey = process.env.GEMINI_LIVE_API_KEY;
  const setting = 'gemini_live_api_key';
  const original = 'test-only-original-Gemini-key';
  const replacement = 'test-only-replacement-Gemini-key';
  try {
    delete process.env.CONFIG_ENCRYPTION_KEY;
    process.env.GEMINI_LIVE_API_KEY = 'test-only-environment-key';
    assert.equal(await geminiLiveKey(), process.env.GEMINI_LIVE_API_KEY);
    await assert.rejects(
      saveConfigs({ [setting]: original }),
      /CONFIG_ENCRYPTION_KEY/
    );

    process.env.CONFIG_ENCRYPTION_KEY = 'test-only-config-encryption-key';
    await saveConfigs({ [setting]: original });
    const [row] = await db()
      .select()
      .from(config)
      .where(eq(config.name, setting));
    assert.match(row.value ?? '', /^enc:v1:/);
    assert.equal(await geminiLiveKey(), original);

    const masked = (await getAdminConfigs())[setting];
    assert.match(masked, /^••••••••/);
    assert.deepEqual(
      filterPublicConfigs(await getAllConfigs(true), [setting]),
      {}
    );
    await saveConfigs({ [setting]: masked });
    assert.equal(await geminiLiveKey(), original);

    await saveConfigs({ [setting]: replacement });
    assert.equal(await geminiLiveKey(), replacement);
    await saveConfigs({ [setting]: '' });
    assert.equal(await geminiLiveKey(), '');
  } finally {
    if (previousEncryptionKey === undefined)
      delete process.env.CONFIG_ENCRYPTION_KEY;
    else process.env.CONFIG_ENCRYPTION_KEY = previousEncryptionKey;
    if (previousGeminiKey === undefined) delete process.env.GEMINI_LIVE_API_KEY;
    else process.env.GEMINI_LIVE_API_KEY = previousGeminiKey;
  }
});

test('free accounts can spend credits on voice, and concurrent sessions cannot spend the same credit', async () => {
  await db()
    .insert(user)
    .values([
      { id: 'free', name: 'Free', email: 'free-voice@example.test' },
      { id: 'pro', name: 'Pro', email: 'pro-voice@example.test' },
    ]);
  await db()
    .insert(subscription)
    .values({
      id: 'subscription',
      userId: 'pro',
      subscriptionNo: 'pro-voice',
      subscriptionId: 'pro-voice',
      paymentProvider: 'test',
      status: 'active',
      productId: 'tubitle-pro-monthly',
      currentPeriodEnd: new Date(Date.now() + 86_400_000),
    });
  const video = { videoId: 'abcdefghijk', videoTitle: 'How to listen' };
  assert.equal((await voiceAccess('free')).plan, 'free');
  await chargeVoiceCredit('free', 'free', 1, video);
  assert.equal((await getMembershipCredits('free')).balance, 99);
  const membership = await voiceAccess('pro');
  await db()
    .update(credit)
    .set({ remainingCredits: 1 })
    .where(eq(credit.id, membership.grantId));
  const requests = ['session-a:1', 'session-b:1'];
  const results = await Promise.allSettled(
    requests.map((requestId) => chargeVoiceCredit('pro', requestId, 1, video))
  );
  assert.equal(
    results.filter(({ status }) => status === 'fulfilled').length,
    1
  );
  assert.ok(
    results.some(
      (result) =>
        result.status === 'rejected' &&
        result.reason instanceof MembershipCreditsError
    )
  );
  const winner =
    requests[results.findIndex(({ status }) => status === 'fulfilled')];
  await chargeVoiceCredit('pro', winner, 1, video);
  assert.equal((await voiceAccess('pro')).balance, 0);
  await Promise.all([
    revokeVoiceCredit('pro', winner, 1),
    revokeVoiceCredit('pro', winner, 1),
  ]);
  assert.equal((await voiceAccess('pro')).balance, 1);

  await db()
    .update(credit)
    .set({ remainingCredits: 3 })
    .where(eq(credit.id, membership.grantId));
  const session = 'multi-slice-test';
  await chargeVoiceCredit('pro', session, 1, video);
  await Promise.all([
    chargeVoiceCredit('pro', session, 2, video),
    chargeVoiceCredit('pro', session, 2, video),
  ]);
  await chargeVoiceCredit('pro', session, 3, video);
  await Promise.all([
    revokeVoiceCredit('pro', session, 3),
    revokeVoiceCredit('pro', session, 3),
  ]);
  await finalizeVoiceCredit('pro', session, 9_000);
  const [row] = await db()
    .select()
    .from(credit)
    .where(eq(credit.id, 'voice:' + session));
  assert.equal(row.credits, -2);
  assert.equal(row.description, 'AI voice chat · 0:09');
  assert.equal(JSON.parse(row.consumedDetail ?? '[]').length, 2);
  assert.equal((await voiceAccess('pro')).balance, 1);
});

for (const scenario of ['farewell', 'missing completion', 'reconnect', 'reconnect failure', 'guided replay', 'guided mode switch'] as const) {
  test('Live relay handles ' + scenario, async (t) => {
    const userId = 'pro-live-' + scenario.replaceAll(' ', '-');
    await db()
      .insert(user)
      .values({ id: userId, name: 'Live relay', email: userId + '@example.test' });
    if (scenario === 'missing completion') {
      const { claimAiTrial } = await import('../src/lib/ai-trial');
      assert.ok(await claimAiTrial(userId));
    } else {
      await db().insert(subscription).values({
        id: userId,
        userId,
        subscriptionNo: userId,
        subscriptionId: userId,
        paymentProvider: 'test',
        status: 'active',
        productId: 'tubitle-pro-monthly',
        currentPeriodEnd: new Date(Date.now() + 86_400_000),
      });
    }
    await db().delete(config).where(eq(config.name, 'gemini_live_api_key'));
    const previousKey = process.env.GEMINI_LIVE_API_KEY;
    const originalWebSocket = globalThis.WebSocket;
    process.env.GEMINI_LIVE_API_KEY = 'test-farewell-key';
    const upstreamSent: unknown[] = [];
    let upstream: FakeWebSocket;
    class FakeWebSocket extends EventTarget {
      static readonly OPEN = 1;
      readonly readyState = 1;
      readonly bufferedAmount = 0;
      constructor() {
        super();
        upstream = this;
        queueMicrotask(() => this.dispatchEvent(new Event('open')));
      }
      send(data: string) {
        upstreamSent.push(JSON.parse(data));
      }
      close() {
        this.dispatchEvent(new Event('close'));
      }
      receive(data: object) {
        this.dispatchEvent(
          new MessageEvent('message', { data: JSON.stringify(data) })
        );
      }
    }
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
    if (scenario !== 'farewell') t.mock.timers.enable({ apis: ['setTimeout'] });
    const origin = 'chrome-extension://' + 'a'.repeat(32);
    const peerSent: unknown[] = [];
    let closed = false;
    const settlements: Promise<unknown>[] = [];
    const relay = new VoiceSocket(
      {
        send: (data) => peerSent.push(JSON.parse(data)),
        close: () => {
          closed = true;
        },
      },
      origin,
      (task) => settlements.push(task)
    );
    t.after(async () => {
      relay.close();
      globalThis.WebSocket = originalWebSocket;
      if (previousKey === undefined) delete process.env.GEMINI_LIVE_API_KEY;
      else process.env.GEMINI_LIVE_API_KEY = previousKey;
      await Promise.all(settlements);
    });

    await relay.message(
      JSON.stringify({
        ticket: issueVoiceTicket(userId, origin, voiceTicketSecret()),
        ...(scenario.startsWith('guided ') ? { guided: scenario === 'guided replay' } : {}),
        video: {
          videoId: 'abcdefghijk',
          title: 'Lesson',
          ...(scenario === 'guided mode switch' ? { focusSentence: 'Watch this.' } : {}),
          subtitles: scenario.startsWith('guided ')
            ? [{ timeSeconds: 5, text: 'Watch this.', clipId: 1, clipDurationMs: 1500 }]
            : [],
          partialTranscript: false,
        },
      })
    );
    upstream!.receive({ setupComplete: {} });
    await relay.message(JSON.stringify({ start: true }));
    if (scenario === 'guided mode switch') {
      const setupPayload = () => upstreamSent.findLast((message) => 'setup' in (message as object));
      assert.doesNotMatch(JSON.stringify(setupPayload()), /GUIDED VIDEO LESSON|guide_video/);
      const original = upstream!;
      await relay.message(JSON.stringify({ focus: null, guided: false }));
      assert.equal(upstream!, original);
      assert.match(JSON.stringify(upstreamSent.at(-1)), /WHOLE-TOPIC RETELL/);
      await relay.message(JSON.stringify({ focus: null, guided: true }));
      assert.notEqual(upstream!, original);
      assert.match(JSON.stringify(setupPayload()), /GUIDED VIDEO LESSON|guide_video/);
      upstream!.receive({ setupComplete: {} });
      assert.match(JSON.stringify(upstreamSent.at(-1)), /Start the guided lesson/);
      const guided = upstream!;
      await relay.message(JSON.stringify({ focus: 'A new sentence', guided: false }));
      assert.notEqual(upstream!, guided);
      assert.doesNotMatch(JSON.stringify(setupPayload()), /GUIDED VIDEO LESSON|guide_video/);
      upstream!.receive({ setupComplete: {} });
      assert.match(JSON.stringify(upstreamSent.at(-1)), /A new sentence/);
      assert.equal(peerSent.filter((message) => 'active' in (message as object)).length, 1);
      assert.equal(closed, false);
      return;
    }
    if (scenario === 'guided replay') {
      const requestTool = (id: string, name: string, args?: object) =>
        upstream!.receive({ toolCall: { functionCalls: [{ id, name, args }] } });
      const toolResult = () => (upstreamSent.at(-1) as {
        toolResponse?: { functionResponses: { response: { accepted: boolean } }[] };
      }).toolResponse?.functionResponses[0]?.response;
      requestTool('clip-1', 'guide_video', { action: 'replay', clipId: 1 });
      const offer = (peerSent.at(-1) as { guidedReplay: { requestId: string; clipId: number } }).guidedReplay;
      assert.equal(offer.clipId, 1);
      // Trailing assistant output after toolCall must still reach the client before clip playback starts.
      upstream!.receive({
        serverContent: {
          outputTranscription: { text: ' listen to this clip.' },
          inputTranscription: { text: 'ignored mic noise' },
        },
      });
      assert.deepEqual(peerSent.at(-1), {
        serverContent: { outputTranscription: { text: ' listen to this clip.' } },
      });
      const playback = (status: string) =>
        relay.message(JSON.stringify({ guidedPlayback: { requestId: offer.requestId, status } }));
      await playback('playing');
      const countWhilePlaying = peerSent.length;
      upstream!.receive({
        serverContent: { outputTranscription: { text: 'blocked during playback' } },
      });
      assert.equal(peerSent.length, countWhilePlaying);
      assert.equal((peerSent.at(-1) as { voiceClock: { paused: boolean } }).voiceClock.paused, true);
      const sent = upstreamSent.length;
      await relay.message(JSON.stringify({ audio: 'AAAA' }));
      assert.equal(upstreamSent.length, sent);
      await playback('waiting');
      assert.equal((peerSent.at(-1) as { voiceClock: { paused: boolean } }).voiceClock.paused, false);
      await playback('playing');
      await playback('completed');
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.deepEqual(peerSent.findLast((message) => (message as { guidedReplayClosed?: string }).guidedReplayClosed), {
        guidedReplayClosed: offer.requestId,
      });
      assert.equal(toolResult()?.accepted, true);
      requestTool('summary-1', 'guide_video', { action: 'summary' });
      await Promise.resolve();
      upstream!.receive({ serverContent: { inputTranscription: { text: '不用了' } } });
      requestTool('too-early', 'end_voice_session', { intent: 'decline_continue' });
      assert.equal(toolResult()?.accepted, false);
      assert.equal(closed, false);
      upstream!.receive({ serverContent: { turnComplete: true } });
      upstream!.receive({ serverContent: { inputTranscription: { text: '不想总结' } } });
      requestTool('continue-1', 'guide_video', { action: 'continue' });
      await Promise.resolve();
      upstream!.receive({ serverContent: { inputTranscription: { text: '不用了' } } });
      requestTool('end-1', 'end_voice_session', { intent: 'decline_continue' });
      assert.equal(toolResult()?.accepted, true);
      return;
    }
    if (scenario === 'missing completion') {
      upstream!.receive({ serverContent: { generationComplete: true } });
      t.mock.timers.tick(4_999);
      assert.deepEqual(peerSent.at(-1), { serverContent: { generationComplete: true } });
      t.mock.timers.tick(1);
      assert.deepEqual(peerSent.at(-1), { serverContent: { turnComplete: true } });
      const sent = peerSent.length;
      upstream!.receive({ serverContent: { turnComplete: true } });
      assert.equal(peerSent.length, sent);
      t.mock.timers.tick(40_000);
      assert.equal(closed, false);
      await relay.message(JSON.stringify({ focus: 'A new subtitle' }));
      assert.deepEqual(peerSent.at(-1), { liveTurnPending: true });
      upstream!.receive({ serverContent: { turnComplete: true } });
      assert.deepEqual(peerSent.at(-1), { serverContent: { turnComplete: true } });
      return;
    }
    if (scenario === 'reconnect' || scenario === 'reconnect failure') {
      const oldUpstream = upstream!;
      oldUpstream.receive({
        sessionResumptionUpdate: { resumable: true, newHandle: 'test-resume-handle' },
      });
      t.mock.timers.tick(40_000);
      assert.equal(closed, false);
      assert.notEqual(upstream!, oldUpstream);
      // Flush the fake WebSocket's open event and the setup continuation.
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(
        (upstreamSent.at(-1) as { setup?: { sessionResumption?: { handle?: string } } })
          .setup?.sessionResumption?.handle,
        'test-resume-handle'
      );
      if (scenario === 'reconnect failure') {
        t.mock.timers.tick(10_000);
        assert.deepEqual(peerSent.at(-1), { ended: 'VOICE_TURN_TIMEOUT' });
        assert.equal(closed, true);
        return;
      }
      upstream!.receive({ setupComplete: {} });
      assert.deepEqual(peerSent.at(-1), {
        liveTurnRecovered: true,
        serverContent: { interrupted: true, turnComplete: true },
      });
      oldUpstream.receive({ serverContent: { generationComplete: true } });
      assert.equal(closed, false);
      await relay.message(JSON.stringify({ focus: 'A new subtitle' }));
      assert.deepEqual(peerSent.at(-1), { liveTurnPending: true });
      t.mock.timers.tick(40_000);
      assert.deepEqual(peerSent.at(-1), { ended: 'VOICE_TURN_TIMEOUT' });
      assert.equal(closed, true);
      return;
    }
    const tool = { id: 'end-1', name: 'end_voice_session' };
    upstream!.receive({ toolCall: { functionCalls: [tool] } });
    assert.deepEqual(upstreamSent.at(-1), {
      toolResponse: {
        functionResponses: [{ ...tool, response: { accepted: true } }],
      },
    });
    upstream!.receive({ serverContent: { turnComplete: true } });
    assert.equal(closed, false);

    const audio = {
      modelTurn: {
        parts: [{ inlineData: { data: 'AAA=', mimeType: 'audio/pcm' } }],
      },
    };
    const transcript = { outputTranscription: { text: 'See you next time.' } };
    upstream!.receive({ serverContent: audio });
    upstream!.receive({ serverContent: transcript });
    assert.equal(closed, false);
    upstream!.receive({ serverContent: { generationComplete: true } });
    assert.equal(closed, true);
    assert.deepEqual(peerSent.slice(-4), [
      { serverContent: audio },
      { serverContent: transcript },
      { serverContent: { generationComplete: true } },
      { ended: 'USER_REQUESTED_END' },
    ]);
  });
}

test('a relay ticket expires and is bound to its extension origin', () => {
  const origin = 'chrome-extension://' + 'a'.repeat(32);
  const ticket = issueVoiceTicket('pro', origin, 'test-secret', 100);
  assert.equal(verifyVoiceTicket(ticket, origin, 'test-secret', 101), 'pro');
  assert.equal(
    verifyVoiceTicket(ticket, origin + 'b', 'test-secret', 101),
    undefined
  );
  assert.equal(
    verifyVoiceTicket(ticket, origin, 'test-secret', 30_100),
    undefined
  );
  assert.equal(
    verifyVoiceTicket('x' + ticket, origin, 'test-secret', 101),
    undefined
  );
});

test('playback time never advances purchased quanta or the active voice limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  const debit = t.mock.fn(async (_slice: number) => {});
  const meter = new VoiceMeter({
    debit,
    refund: async () => assert.fail('unexpected refund'),
    active: () => {},
    expired: () => {},
    failed: () => assert.fail('unexpected meter failure'),
  }, () => now, 6_000);
  await meter.start();
  now += 2_000;
  t.mock.timers.tick(2_000);
  meter.pause();
  now += 12_000;
  t.mock.timers.tick(12_000);
  assert.equal(meter.elapsedMs, 2_000);
  assert.equal(meter.remainingMs, 4_000);
  assert.equal(debit.mock.callCount(), 1);
  meter.resume();
  assert.equal(meter.paid, true);
  now += 1_000;
  t.mock.timers.tick(1_000);
  await Promise.resolve();
  assert.equal(meter.elapsedMs, 3_000);
  assert.equal(debit.mock.callCount(), 2);
  meter.close();
});

test('the guided controller only pauses for authorized clips and recovers when playback stalls', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const offer = t.mock.fn((_id: string, _clipId: number) => {});
  const closed = t.mock.fn();
  const pause = t.mock.fn((_paused: boolean) => {});
  const guide = new GuidedVoice({
    videoId: 'abcdefghijk',
    title: 'Test lesson',
    subtitles: [{ text: 'A phrase', timeSeconds: 5, clipId: 7, clipDurationMs: 4_000 }],
    partialTranscript: false,
  }, offer, closed, pause, true);
  assert.equal((await guide.act({ action: 'replay', clipId: 9 })).accepted, false);
  const result = guide.act({ action: 'replay', clipId: 7 });
  const [requestId] = offer.mock.calls[0].arguments;
  guide.playback('incorrect-request', 'playing');
  assert.equal(pause.mock.callCount(), 0);
  guide.playback(requestId, 'playing');
  t.mock.timers.tick(1_500);
  guide.playback(requestId, 'waiting');
  t.mock.timers.tick(1_000);
  guide.playback(requestId, 'playing');
  t.mock.timers.tick(2_800);
  assert.equal((await result).accepted, false);
  assert.deepEqual(pause.mock.calls.map(({ arguments: args }) => args[0]), [true, false, true, false]);
  assert.equal(closed.mock.callCount(), 1);
  assert.equal(guide.replayPending, false);
});

test('replay pausing during a credit authorization does not buy a duplicate slice', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  let approve!: () => void;
  const authorization = new Promise<void>((resolve) => { approve = resolve; });
  const debit = t.mock.fn(async (slice: number) => {
    if (slice === 2) await authorization;
  });
  const meter = new VoiceMeter({
    debit,
    refund: async () => assert.fail('unexpected refund'),
    active: () => {},
    expired: () => {},
    failed: () => assert.fail('unexpected meter failure'),
  }, () => now);
  await meter.start();
  now = 3_000;
  t.mock.timers.tick(3_000);
  assert.equal(debit.mock.callCount(), 2);
  meter.pause();
  now = 13_000;
  t.mock.timers.tick(10_000);
  meter.resume();
  t.mock.timers.tick(1);
  approve();
  await authorization;
  await Promise.resolve();
  assert.equal(meter.paid, true);
  assert.equal(meter.elapsedMs, 3_000);
  assert.equal(debit.mock.callCount(), 2);
  meter.close();
});

test('90 seconds of a connected session costs 30 credits', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  const debit = context.mock.fn(async () => {});
  const meter = new VoiceMeter(
    {
      debit,
      refund: async () => assert.fail('unexpected refund'),
      active: () => undefined,
      expired: () => assert.fail('unexpected limit'),
      failed: () => assert.fail('unexpected failure'),
    },
    () => now
  );
  await meter.start();
  for (now = VOICE_CREDIT_MS; now < 90_000; now += VOICE_CREDIT_MS) {
    context.mock.timers.tick(VOICE_CREDIT_MS);
    await Promise.resolve();
  }
  meter.close();
  assert.equal(debit.mock.callCount(), 30);
});

test('a failed connection before activation incurs no debit and disconnect during authorization refunds it', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const debits: number[] = [];
  const refunds: number[] = [];
  const events = {
    debit: (slice: number) => {
      debits.push(slice);
      return pending;
    },
    refund: async (slice: number) => {
      refunds.push(slice);
    },
    active: () => assert.fail('closed session became active'),
    expired: () => assert.fail('unexpected expiry'),
    failed: () => assert.fail('unexpected failure'),
  };
  const failedConnection = new VoiceMeter(events);
  failedConnection.close();
  await failedConnection.start();
  assert.deepEqual(debits, []);

  const meter = new VoiceMeter(events);
  const start = meter.start();
  meter.close();
  release();
  await start;
  assert.deepEqual(debits, [1]);
  assert.deepEqual(refunds, [1]);
  assert.equal(meter.paid, false);
});

for (const empty of [true, false]) {
  test(
    empty
      ? 'empty balance stops the relay at the paid boundary'
      : '15 minutes stops the relay without charging a 301st credit',
    async (context) => {
      context.mock.timers.enable({ apis: ['setTimeout'] });
      let now = 0;
      const debit = context.mock.fn(async (slice: number) => {
        if (empty && slice > 1) throw new MembershipCreditsError();
      });
      const expired = context.mock.fn();
      const failed = context.mock.fn();
      const meter = new VoiceMeter(
        {
          debit,
          expired,
          failed,
          refund: async () => assert.fail('unexpected refund'),
          active: () => undefined,
        },
        () => now
      );
      await meter.start();
      assert.equal(meter.paid, true);
      const duration = empty ? VOICE_CREDIT_MS : VOICE_LIMIT_MS;
      while (now < duration) {
        now += VOICE_CREDIT_MS;
        context.mock.timers.tick(VOICE_CREDIT_MS);
        await Promise.resolve();
      }
      assert.equal(meter.paid, false);
      assert.equal(debit.mock.callCount(), empty ? 2 : 300);
      assert.equal(failed.mock.callCount(), empty ? 1 : 0);
      assert.equal(expired.mock.callCount(), empty ? 0 : 1);
    }
  );
}

test('new accounts can claim 300 trial credits before using free quotas, with one spot available per day', async () => {
  const { aiTrialOffer, claimAiTrial } = await import('../src/lib/ai-trial');
  const { saveConfigs } = await import('../src/modules/config/service');
  const { quota } = await import('../src/modules/analysis/service');
  const users = ['trial-a', 'trial-b', 'trial-paid'];
  const now = new Date('2026-12-20T15:59:59Z');
  await db().insert(user).values(users.map((id) => ({ id, name: id, email: id + '@example.test', createdAt: now })));
  await saveConfigs({ ai_trial_daily_claims: '1', ai_trial_budget: '0' });
  assert.equal((await aiTrialOffer(users[0], now)).eligible, true);
  assert.equal(await claimAiTrial(users[0], now), null);
  await saveConfigs({ ai_trial_daily_claims: '1', ai_trial_budget: '10' });
  await db().insert(subscription).values({
    id: 'historical', userId: 'trial-paid', subscriptionNo: 'historical',
    subscriptionId: 'historical', paymentProvider: 'test', productId: 'tubitle-pro-monthly',
    status: 'expired', currentPeriodEnd: new Date(+now - 86_400_000),
  });
  assert.equal(await claimAiTrial('trial-paid', now), null);
  const results = await Promise.allSettled(users.slice(0, 2).map((id) => claimAiTrial(id, now)));
  assert.equal(results.filter(result => result.status === 'fulfilled' && result.value).length, 1);
  const winnerIndex = results.findIndex(result => result.status === 'fulfilled' && result.value);
  const winner = users[winnerIndex];
  const waiting = users[1 - winnerIndex];
  const rejected = results[1 - winnerIndex];
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.reason.message, 'AI_TRIAL_DAILY_LIMIT');
  assert.equal((await aiTrialOffer(waiting, now)).eligible, true);
  await assert.rejects(claimAiTrial(waiting, now), { message: 'AI_TRIAL_DAILY_LIMIT' });
  const member = await getMembershipCredits(winner, now);
  assert.equal(member.plan, 'pro');
  assert.equal(member.balance, 300);
  assert.equal((await quota(winner, now)).limit, null);
  const expiry = new Date(+now + 7 * 86_400_000);
  assert.equal((await claimAiTrial(winner, now))?.endsAt.getTime(), +expiry);
  assert.ok(await claimAiTrial(waiting, new Date(+now + 1000)));
  assert.equal((await getMembershipCredits(winner, expiry)).balance, 100);
  assert.equal((await getMembershipCredits(winner, expiry)).plan, 'free');
  assert.equal(await claimAiTrial(winner, expiry), null);
});

test('short voice reconnects keep the original deadline and cannot open a second relay', async () => {
  const { holdFreeVoice, canResumeFreeVoice, FreeVoiceLimitError } = await import('../src/server/voice/access');
  const id = 'trial-voice-reconnect';
  await db().insert(user).values({ id, name: id, email: id + '@example.test' });
  const logicalSession = crypto.randomUUID();
  const tz = 'UTC';
  const now = new Date();
  const start = await holdFreeVoice(id, tz, now, logicalSession);
  await start.confirm();
  assert.equal(await canResumeFreeVoice(id, tz, logicalSession), false);
  await start.release();
  assert.equal(await canResumeFreeVoice(id, tz, logicalSession), true);
  const results = await Promise.allSettled([
    holdFreeVoice(id, tz, new Date(), logicalSession),
    holdFreeVoice(id, tz, new Date(), logicalSession),
  ]);
  const accepted = results.filter((r) => r.status === 'fulfilled');
  assert.equal(accepted.length, 1);
  assert.ok(accepted[0].value.resumeDeadline <= +now + 181_000);
  await assert.rejects(holdFreeVoice(id, tz, new Date(), crypto.randomUUID()), FreeVoiceLimitError);
  await accepted[0].value.release(false);
  assert.equal(await canResumeFreeVoice(id, tz, logicalSession), false);
});

test('metered voice refuses to send an opening turn when the daily budget cannot reserve it', async () => {
  const { BudgetedVoice } = await import('../src/server/voice/budget');
  const { AiBudgetError } = await import('../src/lib/ai-budget');
  const { saveConfigs } = await import('../src/modules/config/service');
  await saveConfigs({ ai_free_voice_budget: '0' });
  const send = () => assert.fail('Do not send chargeable audio or text without a budget');
  const gate = new BudgetedVoice('ai_free_voice_budget', send, send, (task) => task());
  await assert.rejects(gate.prepareOpening(), AiBudgetError);
  gate.close();
  await saveConfigs({ ai_free_voice_budget: '5' });
});

test('a voice ticket is single-use and rejects replay attempts', async (t) => {
  const userId = 'pro-replay-check';
  await db()
    .insert(user)
    .values({ id: userId, name: 'Replay', email: 'replay@example.test' });
  await db()
    .insert(subscription)
    .values({
      id: userId,
      userId,
      subscriptionNo: userId,
      subscriptionId: userId,
      paymentProvider: 'test',
      status: 'active',
      productId: 'tubitle-pro-monthly',
      currentPeriodEnd: new Date(Date.now() + 86_400_000),
    });
  await db().delete(config).where(eq(config.name, 'gemini_live_api_key'));
  const previousKey = process.env.GEMINI_LIVE_API_KEY;
  const originalWebSocket = globalThis.WebSocket;
  process.env.GEMINI_LIVE_API_KEY = 'test-replay-key';
  class FakeWebSocket extends EventTarget {
    static readonly OPEN = 1;
    readonly readyState = 1;
    readonly bufferedAmount = 0;
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    send() {}
    close() {
      this.dispatchEvent(new Event('close'));
    }
  }
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  const origin = 'chrome-extension://' + 'b'.repeat(32);
  const ticket = issueVoiceTicket(userId, origin, voiceTicketSecret());
  const firstMessages: unknown[] = [];
  const secondMessages: unknown[] = [];
  let secondClosed = false;
  const first = new VoiceSocket(
    {
      send: (data) => firstMessages.push(JSON.parse(data)),
      close: () => {},
    },
    origin
  );
  const second = new VoiceSocket(
    {
      send: (data) => secondMessages.push(JSON.parse(data)),
      close: () => {
        secondClosed = true;
      },
    },
    origin
  );
  t.after(async () => {
    await Promise.all([first.close(), second.close()]);
    globalThis.WebSocket = originalWebSocket;
    if (previousKey === undefined) delete process.env.GEMINI_LIVE_API_KEY;
    else process.env.GEMINI_LIVE_API_KEY = previousKey;
  });

  const payload = JSON.stringify({
    ticket,
    video: {
      videoId: 'abcdefghijk',
      title: 'Replay lesson',
      subtitles: [],
      partialTranscript: false,
    },
  });
  await first.message(payload);
  await second.message(payload);
  assert.equal(secondClosed, true);
  assert.deepEqual(secondMessages, [{ ended: 'LOGIN_REQUIRED' }]);
  assert.deepEqual(firstMessages, []);
});

test('standard voice helpers split clauses for low-latency TTS, strip markdown, and map multilingual voices', () => {
  assert.equal(azureVoiceName('Kore'), 'en-US-AvaMultilingualNeural');
  assert.equal(azureVoiceName('Puck'), 'en-US-AndrewMultilingualNeural');
  assert.equal(azureVoiceName(undefined), 'en-US-AvaMultilingualNeural');
  assert.equal(deepgramLanguage('zh'), 'zh-CN');
  assert.equal(deepgramLanguage('zh-TW'), 'zh-TW');
  assert.equal(deepgramLanguage('ko'), 'ko');
  assert.equal(deepgramLanguage('ja'), 'multi');
  assert.equal(deepgramLanguage('en'), 'multi');
  assert.equal(deepgramLanguage('auto'), 'multi');
  assert.deepEqual(azureAsrLocales('en', 'zh'), ['en-US', 'zh-CN']);
  assert.deepEqual(azureAsrLocales('en', 'zh-TW'), ['en-US', 'zh-TW']);
  assert.deepEqual(azureAsrLocales('en', 'ko'), ['en-US', 'ko-KR']);
  assert.equal(shouldUseAzureFastAsr('dg-key', 'en', 'zh'), true);
  assert.equal(shouldUseAzureFastAsr('dg-key', 'en', 'ko'), true);
  assert.equal(shouldUseAzureFastAsr('dg-key', 'en', 'ja'), false);
  assert.equal(shouldUseAzureFastAsr('', 'en', 'ja'), true);
  const wav = encodePcm16kWav([new Uint8Array(320)]);
  assert.equal(wav.byteLength, 44 + 320);
  assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), 'RIFF');
  assert.equal(sanitizeForSpeech('**Nice** job with `take off`!'), 'Nice job with take off!');
  assert.match(
    buildAzureSsml('A & B <good>', 'en-US-AvaMultilingualNeural'),
    /A &amp; B &lt;good&gt;/
  );
  // Explicit <lang> tagging locks Mandarin, Taiwanese, Japanese, and Korean accents cleanly
  const zhEnSsml = buildAzureSsml(
    '这个表达 burn through 很常见。',
    'en-US-AvaMultilingualNeural',
    'zh',
    'en'
  );
  assert.match(zhEnSsml, /<lang xml:lang="zh-CN">这个表达<\/lang>/);
  assert.match(zhEnSsml, /<lang xml:lang="en-US">burn through<\/lang>/);
  assert.match(zhEnSsml, /<lang xml:lang="zh-CN">很常见。<\/lang>/);
  assert.match(
    buildAzureSsml('表現 burn through を使う', 'en-US-AvaMultilingualNeural', 'ja', 'en'),
    /<voice name="ja-JP-NanamiNeural">表現<\/voice> <voice name="en-US-AvaMultilingualNeural"><lang xml:lang="en-US">burn through<\/lang><\/voice>/
  );
  assert.match(
    buildAzureSsml('표현 burn through 연습', 'en-US-AvaMultilingualNeural', 'ko', 'en'),
    /<voice name="ko-KR-SunHiNeural">표현<\/voice> <voice name="en-US-AvaMultilingualNeural"><lang xml:lang="en-US">burn through<\/lang><\/voice>/
  );
  assert.match(
    buildAzureSsml('這個表達很常見。', 'en-US-AvaMultilingualNeural', 'zh-TW', 'en'),
    /<voice name="zh-TW-HsiaoChenNeural"><lang xml:lang="zh-TW">這個表達很常見。<\/lang><\/voice>/
  );

  const sentences = new SentenceBuffer();
  assert.deepEqual(sentences.push('这个表达在日常英语里非常常见，'), [
    '这个表达在日常英语里非常常见，',
  ]);
  assert.deepEqual(sentences.push('你可以这样说。 Try making one! '), [
    '你可以这样说。',
    'Try making one!',
  ]);
  assert.equal(sentences.flush(), null);

  const coalesced = new SentenceBuffer({ maxStreamingSplits: 1 });
  assert.deepEqual(coalesced.push('这个表达在日常英语里非常常见，'), [
    '这个表达在日常英语里非常常见，',
  ]);
  assert.deepEqual(coalesced.push('你可以这样说。 Try making one! '), []);
  assert.equal(coalesced.flush(), '你可以这样说。 Try making one!');

  const prompt = standardVoiceSystemPrompt(
    {
      videoId: 'abcdefghijk',
      title: 'Daily English',
      subtitles: [],
      partialTranscript: false,
    },
    { learningLanguage: 'en', replyLanguage: 'ja' }
  );
  assert.match(prompt, /NEVER use markdown/);
  assert.match(prompt, /Japanese \(ja\)/);
});

test('standard voice mode meters at 4 credits per minute (15 seconds per credit)', async () => {
  assert.equal(voiceCreditMs('standard'), STANDARD_VOICE_CREDIT_MS);
  assert.equal(STANDARD_VOICE_CREDIT_MS, 15_000);
  let now = 0;
  let debits = 0;
  const meter = new VoiceMeter(
    {
      debit: async () => {
        debits += 1;
      },
      refund: async () => {
        debits -= 1;
      },
      active: () => {},
      expired: () => {},
      failed: (error) => {
        throw error;
      },
    },
    () => now,
    VOICE_LIMIT_MS,
    undefined,
    voiceCreditMs('standard')
  );
  await meter.start();
  assert.equal(debits, 1);
  now = 14_999;
  assert.equal(meter.paid, true);
  now = 15_000;
  assert.equal(meter.paid, false);
  meter.close();
});

test('StandardVoiceSession streams ASR -> DeepSeek SSE -> Azure 24kHz PCM and supports interrupt', async () => {
  const events: Array<Record<string, unknown>> = [];
  const closedReasons: Array<string | undefined> = [];
  const asrSent: unknown[] = [];

  class MockAsrSocket extends EventTarget {
    readyState = 1;
    bufferedAmount = 0;
    send(data: unknown) {
      asrSent.push(data);
    }
    close() {
      this.readyState = 3;
    }
  }
  const asrSocket = new MockAsrSocket();

  const encoder = new TextEncoder();
  const mockFetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.endsWith('/chat/completions')) {
      const sse = [
        'data: {"choices":[{"delta":{"content":"Great job! "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Try another one?"}}]}\n\n',
        'data: [DONE]\n\n',
      ].join('');
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(sse));
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    }
    if (url.includes('.tts.speech.microsoft.com/')) {
      const pcm = new Uint8Array(4800).fill(7);
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(pcm);
            controller.close();
          },
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  }) as unknown as typeof fetch;

  const session = new StandardVoiceSession({
    config: {
      asrApiKey: 'dg-test',
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'ds-test',
      llmModel: 'deepseek-chat',
      ttsApiKey: 'az-test',
      ttsRegion: 'japaneast',
    },
    reference: {
      videoId: 'abcdefghijk',
      title: 'Test video',
      subtitles: [],
      partialTranscript: false,
    },
    voice: 'Kore',
    replyLanguage: 'ja',
    learningLanguage: 'en',
    onEvent: (event) => events.push(event),
    onClose: (reason) => closedReasons.push(reason),
    openAsrSocket: async () => asrSocket as unknown as WebSocket,
    fetchImpl: mockFetch,
  });

  await session.connect(new AbortController().signal);
  assert.deepEqual(events[0], { setupComplete: {} });

  // Simulate user speaking via Deepgram final transcript
  asrSocket.dispatchEvent(
    new MessageEvent('message', {
      data: JSON.stringify({
        type: 'Results',
        is_final: true,
        speech_final: true,
        channel: { alternatives: [{ transcript: 'I took it for granted.' }] },
      }),
    })
  );

  // Wait for async LLM + TTS stream to finish
  for (let i = 0; i < 40; i++) {
    if (
      events.some(
        (e) =>
          (e.serverContent as { turnComplete?: boolean } | undefined)
            ?.turnComplete
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 10));
  }

  const serverContents = events
    .map((e) => e.serverContent as Record<string, unknown> | undefined)
    .filter(Boolean);
  assert.ok(
    serverContents.some(
      (c) =>
        (c?.inputTranscription as { text?: string } | undefined)?.text?.includes(
          'I took it for granted.'
        )
    )
  );
  assert.ok(
    serverContents.some(
      (c) =>
        (c?.outputTranscription as { text?: string } | undefined)?.text ===
        'Great job! '
    )
  );
  assert.ok(
    serverContents.some((c) => {
      const parts = (
        c?.modelTurn as
          | { parts?: Array<{ inlineData?: { mimeType?: string } }> }
          | undefined
      )?.parts;
      return parts?.[0]?.inlineData?.mimeType === 'audio/pcm;rate=24000';
    })
  );
  assert.ok(serverContents.some((c) => c?.turnComplete === true));
  assert.deepEqual(closedReasons, []);
  session.close();
});

test('Standard voice quotes the current subtitle in its opening request', { timeout: 3000 }, async (t) => {
  const selected = 'You do not need to build a doomsday bunker.';
  let resolveOpening!: (message: string) => void;
  const opening = new Promise<string>((resolve) => { resolveOpening = resolve; });
  const session = new StandardVoiceSession({
    config: {
      asrApiKey: 'test', llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'test', llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference: {
      videoId: 'abcdefghijk', title: 'Example', focusSentence: selected,
      subtitles: [{ timeSeconds: 26, text: 'Dust off my crystal ball.' }],
      partialTranscript: true,
    },
    fetchImpl: async (_url, init) => {
      const { messages } = JSON.parse(String(init?.body));
      resolveOpening(messages.at(-1).content);
      return new Response('data: [DONE]\n\n');
    },
    onEvent: () => {},
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
  });
  t.after(() => session.close());
  session.startOpening();
  const prompt = await opening;
  assert.ok(prompt.includes(JSON.stringify(selected)));
  assert.doesNotMatch(prompt, /crystal ball/);
});

test('Standard voice waits for the guided clip before asking the LLM to explain it', { timeout: 3000 }, async (t) => {
  const reference = {
    videoId: 'abcdefghijk',
    subtitles: [
      { text: "Useful example.", timeSeconds: 1, clipId: 3, clipDurationMs: 2_000 },
      { text: "Another example.", timeSeconds: 8, clipId: 4, clipDurationMs: 2_000 },
    ],
    title: "Test lesson",
    partialTranscript: false,
  };
  let announce!: (requestId: string) => void;
  const offered = new Promise<string>((resolve) => { announce = resolve; });
  let finishTurn!: () => void;
  const completed = new Promise<void>((resolve) => { finishTurn = resolve; });
  const guide = new GuidedVoice(reference, announce, () => {}, () => {}, true);
  const requests: { messages: { role: string; content: string }[] }[] = [];
  const asr = Object.assign(new EventTarget(), { readyState: 1, send() {}, close() {} });
  const session = new StandardVoiceSession({
    config: {
      asrApiKey: 'test', llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'test', llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference,
    guide,
    openAsrSocket: async () => asr as unknown as WebSocket,
    fetchImpl: async (url, init) => {
      if (!String(url).endsWith('/chat/completions'))
        return new Response(new Uint8Array(4800));
      requests.push(JSON.parse(String(init?.body)));
      const delta = requests.length === 1
        ? { tool_calls: [{ id: 'clip-1', index: 0, function: {
          name: 'guide_video', arguments: JSON.stringify({ action: 'replay', clipId: 3 }),
        } }] }
        : { content: 'Here is what the speaker means.' };
      return new Response('data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\n');
    },
    onEvent: (event) => {
      if ((event.serverContent as { turnComplete?: boolean } | undefined)?.turnComplete) finishTurn();
    },
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
  });
  t.after(() => { guide.finish('failed'); session.close(); });
  await session.connect(new AbortController().signal);
  session.startOpening();
  const requestId = await offered;
  assert.equal(requests.length, 1);
  guide.playback(requestId, 'playing');
  assert.equal(requests.length, 1);
  guide.playback(requestId, 'completed');
  await completed;
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => (request as { stream?: boolean }).stream === true));
  assert.doesNotMatch(JSON.stringify(requests), /json_object|For this response replace/);
  const toolMessage = requests[1].messages.at(-1);
  assert.equal(toolMessage?.role, 'tool');
  assert.equal(JSON.parse(toolMessage!.content).accepted, true);
});

test('StandardVoiceSession uses Azure multi-locale Fast Transcription for zh+en so both languages transcribe accurately', async () => {
  const events: Array<Record<string, unknown>> = [];
  let capturedLocales: string[] | undefined;
  const encoder = new TextEncoder();

  const mockFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/speechtotext/transcriptions:transcribe')) {
      const form = init?.body as FormData;
      const def = JSON.parse(String(form.get('definition'))) as { locales: string[] };
      capturedLocales = def.locales;
      return new Response(
        JSON.stringify({
          combinedPhrases: [{ text: 'I burned through my budget.' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/chat/completions')) {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"choices":[{"delta":{"content":"说得很地道！"}}]}\n\ndata: [DONE]\n\n'
              )
            );
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    }
    if (url.includes('.tts.speech.microsoft.com/')) {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(4800).fill(5));
            controller.close();
          },
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  }) as unknown as typeof fetch;

  const session = new StandardVoiceSession({
    config: {
      asrApiKey: 'dg-test',
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'ds-test',
      llmModel: 'deepseek-chat',
      ttsApiKey: 'az-test',
      ttsRegion: 'japaneast',
    },
    reference: {
      videoId: 'abcdefghijk',
      title: 'Test video',
      subtitles: [],
      partialTranscript: false,
    },
    voice: 'Kore',
    replyLanguage: 'zh',
    learningLanguage: 'en',
    onEvent: (event) => events.push(event),
    onClose: () => {},
    openAsrSocket: async () => {
      throw new Error('Should not open Deepgram socket for zh+en');
    },
    fetchImpl: mockFetch,
  });

  await session.connect(new AbortController().signal);
  assert.deepEqual(events[0], { setupComplete: {} });

  // Send ~200 ms of 16 kHz Int16 PCM (6400 bytes) then endAudio
  const pcm = Buffer.alloc(6400, 1).toString('base64');
  session.sendAudio(pcm);
  session.endAudio();

  for (let i = 0; i < 40; i++) {
    if (
      events.some(
        (e) =>
          (e.serverContent as { turnComplete?: boolean } | undefined)
            ?.turnComplete
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 10));
  }

  assert.deepEqual(capturedLocales, ['en-US', 'zh-CN']);
  assert.ok(
    events.some(
      (e) =>
        (
          e.serverContent as { inputTranscription?: { text?: string } } | undefined
        )?.inputTranscription?.text === 'I burned through my budget.'
    )
  );
  assert.ok(
    events.some(
      (e) =>
        (
          e.serverContent as { outputTranscription?: { text?: string } } | undefined
        )?.outputTranscription?.text === '说得很地道！'
    )
  );
  session.close();
});

test('free accounts cannot start Live voice mode and receive PRO_REQUIRED', async (t) => {
  const userId = 'free-live-blocked';
  await db()
    .insert(user)
    .values({ id: userId, name: 'Free User', email: 'free-live@example.test' });
  const origin = 'chrome-extension://' + 'c'.repeat(32);
  const ticket = issueVoiceTicket(userId, origin, voiceTicketSecret());
  const received: unknown[] = [];
  let closed = false;
  const socket = new VoiceSocket(
    {
      send: (data) => received.push(JSON.parse(data)),
      close: () => {
        closed = true;
      },
    },
    origin
  );
  t.after(async () => {
    await socket.close();
  });

  await socket.message(
    JSON.stringify({
      ticket,
      mode: 'live',
      video: {
        videoId: 'abcdefghijk',
        title: 'Live restriction test',
        subtitles: [],
        partialTranscript: false,
      },
    })
  );
  assert.equal(closed, true);
  assert.deepEqual(received, [{ ended: 'PRO_REQUIRED' }]);
});

test('parseVoiceDurationSeconds and getTodayVoiceDurationSeconds sum active voice durations for today', async () => {
  assert.equal(parseVoiceDurationSeconds('AI voice chat (Standard) · 2:21'), 141);
  assert.equal(parseVoiceDurationSeconds('AI voice chat (Live) · 0:39'), 39);
  assert.equal(parseVoiceDurationSeconds('AI voice chat'), 0);

  const userId = 'voice-today-duration-user';
  await db()
    .insert(user)
    .values({ id: userId, name: 'Duration', email: 'duration@example.test' });
  const now = new Date();
  await db().insert(credit).values([
    {
      id: 'voice:dur-1',
      userId,
      transactionNo: 'dur-1',
      transactionType: 'consume',
      transactionScene: 'voice',
      credits: -10,
      remainingCredits: 0,
      description: 'AI voice chat (Standard) · 2:21',
      status: 'active',
      createdAt: now,
    },
    {
      id: 'voice:dur-2',
      userId,
      transactionNo: 'dur-2',
      transactionType: 'consume',
      transactionScene: 'voice',
      credits: -3,
      remainingCredits: 0,
      description: 'AI voice chat (Live) · 0:39',
      status: 'active',
      createdAt: now,
    },
  ]);
  assert.equal(
    await getTodayVoiceDurationSeconds(userId, 'Asia/Shanghai', now),
    180
  );
  const byUser = await getVoiceDurationTotalsForUsers([userId]);
  assert.deepEqual(byUser.get(userId), {
    standardSeconds: 141,
    liveSeconds: 39,
  });
});

test('StandardVoiceSession enforces site-wide budget circuit breaker and settles actual turn cost', async () => {
  const { AiBudgetError } = await import('../src/lib/ai-budget');
  const closedReasons: Array<string | undefined> = [];
  const settledCosts: Array<number | undefined> = [];
  const encoder = new TextEncoder();

  const mockFetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.endsWith('/chat/completions')) {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"choices":[{"delta":{"content":"Nice expression!"}}]}\n\ndata: [DONE]\n\n'
              )
            );
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );
    }
    if (url.includes('.tts.speech.microsoft.com/')) {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(4800).fill(3));
            controller.close();
          },
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  }) as unknown as typeof fetch;

  let reserves = 0;
  const events: Array<Record<string, unknown>> = [];
  const session = new StandardVoiceSession({
    config: {
      asrApiKey: '',
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'ds-test',
      llmModel: 'deepseek-chat',
      ttsApiKey: 'az-test',
      ttsRegion: 'japaneast',
    },
    reference: {
      videoId: 'abcdefghijk',
      title: 'Budget test video',
      subtitles: [],
      partialTranscript: false,
    },
    voice: 'Kore',
    replyLanguage: 'en',
    learningLanguage: 'en',
    budget: {
      reserveTurn: async () => {
        reserves++;
        if (reserves > 1) throw new AiBudgetError();
        return async (cost?: number) => {
          settledCosts.push(cost);
        };
      },
    },
    onEvent: (event) => events.push(event),
    onClose: (reason) => closedReasons.push(reason),
    fetchImpl: mockFetch,
  });

  await session.prepareOpeningBudget();
  await session.connect(new AbortController().signal);
  session.startOpening();

  for (let i = 0; i < 40; i++) {
    if (
      events.some(
        (e) =>
          (e.serverContent as { turnComplete?: boolean } | undefined)
            ?.turnComplete
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 10));
  }

  assert.equal(reserves, 1);
  assert.equal(settledCosts.length, 1);
  assert.ok((settledCosts[0] ?? 0) >= 1_000 && (settledCosts[0] ?? 0) <= 25_000);
  assert.deepEqual(closedReasons, []);

  // Second turn hits exhausted budget and closes cleanly with VOICE_BUDGET_EXHAUSTED
  (session as any).lastTurnAt = 0;
  await (session as any).runAssistantTurn('Second turn after budget exhausted');
  assert.deepEqual(closedReasons, ['VOICE_BUDGET_EXHAUSTED']);
  session.close();
});

test('buildAzureSsml uses native zh-CN voices for Simplified Chinese and native zh-TW voices for Traditional Chinese', async () => {
  const { buildAzureSsml, azureVoiceName } = await import(
    '../src/server/voice/standard'
  );
  const enVoice = azureVoiceName('Kore');
  const zhCnSsml = buildAzureSsml(
    '这个短语 take it for granted 意思是习以为常。',
    enVoice,
    'zh',
    'en'
  );
  assert.match(zhCnSsml, /voice name="zh-CN-XiaoxiaoMultilingualNeural"/);
  assert.doesNotMatch(zhCnSsml, /en-US-AvaMultilingualNeural/);
  assert.match(zhCnSsml, /<lang xml:lang="zh-CN">这个短语<\/lang>/);
  assert.match(zhCnSsml, /<lang xml:lang="en-US">take it for granted<\/lang>/);

  const zhTwSsml = buildAzureSsml(
    '這個片語 take it for granted 的意思是習以為常。',
    enVoice,
    'zh-TW',
    'en'
  );
  assert.match(zhTwSsml, /<voice name="zh-TW-HsiaoChenNeural">這個片語<\/voice>/);
  assert.match(
    zhTwSsml,
    /<voice name="en-US-AvaMultilingualNeural"><lang xml:lang="en-US">take it for granted<\/lang><\/voice>/
  );

  // Pure English sentence when replyLanguage is Korean / Japanese / Chinese MUST still use native en-US (never ko-KR / ja-JP / zh-CN)
  for (const replyLang of ['ko', 'ja', 'zh', 'zh-TW'] as const) {
    const pureEn = buildAzureSsml('See you next time!', enVoice, replyLang, 'en');
    assert.match(pureEn, /voice name="en-US-AvaMultilingualNeural"/);
    assert.match(pureEn, /<lang xml:lang="en-US">See you next time!<\/lang>/);
    assert.doesNotMatch(pureEn, /ko-KR|ja-JP|zh-CN|zh-TW/);
  }

  // Mixed Korean explanation + English phrase switches cleanly between native ko-KR and native en-US voices
  const koMixed = buildAzureSsml(
    '좋아요! See you next time!',
    enVoice,
    'ko',
    'en'
  );
  assert.match(koMixed, /<voice name="ko-KR-SunHiNeural">좋아요!<\/voice>/);
  assert.match(
    koMixed,
    /<voice name="en-US-AvaMultilingualNeural"><lang xml:lang="en-US">See you next time!<\/lang><\/voice>/
  );

  // Learning Japanese with English explanation uses native ja-JP voice for Japanese and en-US for English
  const jaLearn = buildAzureSsml(
    'Try saying ありがとうございます to be polite.',
    enVoice,
    'en',
    'ja'
  );
  assert.match(jaLearn, /<voice name="ja-JP-NanamiNeural">ありがとうございます<\/voice>/);
  assert.match(
    jaLearn,
    /<voice name="en-US-AvaMultilingualNeural"><lang xml:lang="en-US">Try saying<\/lang><\/voice>/
  );
});

test('Live uses the provider end tool and a semantic decision for guided lessons', () => {
  const reference = { videoId: 'abcdefghijk', title: 'Practice', subtitles: [], partialTranscript: false };
  const tools = geminiSetup(reference, { guided: true }).tools[0].functionDeclarations;
  assert.deepEqual(tools.find((tool) => tool.name === 'end_voice_session')?.parametersJsonSchema?.properties.intent.enum, ['explicit_end', 'decline_continue']);
  assert.match(geminiSetup(reference, { guided: true }).systemInstruction.parts[0].text, /any language/);
});

test('openGeminiSocket sets binaryType before accept on Cloudflare Workers and surfaces HTTP error details', async () => {
  const { openGeminiSocket } = await import('../src/server/voice/gemini');
  const globals = globalThis as any;
  const prevPair = globals.WebSocketPair;
  const prevFetch = globals.fetch;

  try {
    globals.WebSocketPair = class {};
    const events: string[] = [];
    const fakeWs = {
      _binaryType: 'blob',
      get binaryType() {
        return this._binaryType;
      },
      set binaryType(v: string) {
        this._binaryType = v;
        events.push(`binaryType=${v}`);
      },
      accept() {
        events.push('accept');
      },
    };
    globals.fetch = async () => ({ status: 101, webSocket: fakeWs });
    const ws = await openGeminiSocket('test-key', new AbortController().signal);
    assert.equal(ws, fakeWs as any);
    assert.deepEqual(events, ['binaryType=arraybuffer', 'accept']);

    // Failed upgrade (e.g., 400 region unsupported) includes HTTP status and message snippet
    globals.fetch = async () =>
      new Response(
        JSON.stringify({
          error: { message: 'User location is not supported for the API use.' },
        }),
        { status: 400 }
      );
    await assert.rejects(
      openGeminiSocket('test-key', new AbortController().signal),
      /HTTP 400.*User location is not supported/
    );
  } finally {
    if (prevPair === undefined) delete globals.WebSocketPair;
    else globals.WebSocketPair = prevPair;
    globals.fetch = prevFetch;
  }
});

test('VoiceSocket decodes Blob binary frames from Cloudflare Workers without failing', async () => {
  const { VoiceSocket } = await import('../src/server/voice/socket');
  const sent: any[] = [];
  const socket = new VoiceSocket(
    {
      send: (data) => sent.push(JSON.parse(data)),
      close: () => {},
    },
    'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    undefined,
    'HKG'
  );
  await (socket as any).receive(new Blob([JSON.stringify({ setupComplete: {} })]));
  assert.deepEqual(sent, [{ setupComplete: {} }]);
  await socket.close();
});

test('voice persona style injects guidance into Live/Standard prompts and tunes Azure SSML prosody', () => {
  const ref = {
    videoId: 'abcdefghijk',
    title: 'Style test',
    subtitles: [{ timeSeconds: 1, text: 'He has an infectious laugh.' }],
    partialTranscript: false,
  };
  const liveSarcastic = geminiSetup(ref, { style: 'sarcastic' }).systemInstruction.parts[0].text;
  assert.match(liveSarcastic, /ROAST COACH/i);
  assert.match(liveSarcastic, /narrower pitch range/);
  assert.match(geminiSetup(ref, { style: 'gentle' }).systemInstruction.parts[0].text, /slightly slower pace/);
  assert.match(geminiSetup(ref, { style: 'humorous' }).systemInstruction.parts[0].text, /wider pitch movement/);
  assert.match(liveSarcastic, /NEVER insult the learner personally/i);

  const stdHumorous = standardVoiceSystemPrompt(ref, { style: 'humorous' });
  assert.match(stdHumorous, /HUMOROUS/i);

  const ssmlPatient = buildAzureSsml('Hello world', 'en-US-AvaMultilingualNeural', 'en', 'en', 'patient');
  assert.doesNotMatch(ssmlPatient, /<prosody/);

  const ssmlGentle = buildAzureSsml('Hello world', 'en-US-AvaMultilingualNeural', 'en', 'en', 'gentle');
  assert.match(ssmlGentle, /<prosody rate="-5%" pitch="-2%">/);

  const ssmlSarcastic = buildAzureSsml('不错，试一下 Hello world', 'zh-CN-XiaoxiaoMultilingualNeural', 'zh', 'en', 'sarcastic');
  assert.match(ssmlSarcastic, /<prosody rate="\+3%" pitch="-3%">/);
});

test('guided actions require validated model decisions and a fresh answer for a continuation decline', async () => {
  const guide = new GuidedVoice({
    videoId: 'abcdefghijk', title: 'Lesson',
    subtitles: [{ timeSeconds: 12, text: 'Example', clipId: 7, clipDurationMs: 2000 }],
    partialTranscript: false,
  }, () => {}, () => {}, () => {}, true);
  assert.equal(guide.canHangUp('decline_continue', true), false);
  assert.equal(guide.canHangUp('explicit_end', false), false);
  assert.equal(guide.canHangUp('explicit_end', true), true);
  assert.equal((await guide.act({ action: 'summary', intent: 'request_summary' }, true)).accepted, true);
  assert.equal(guide.canHangUp('decline_continue', true), false);
  assert.equal((await guide.act({ action: 'continue', intent: 'skip_summary' }, true)).accepted, true);
  assert.equal(guide.phase, 'continue');
  assert.equal(guide.canHangUp('decline_continue', false), false);
  assert.equal(guide.canHangUp('decline_continue', true), true);
  assert.equal(guide.canReplay(7, 'other', true), false);
  assert.equal(guide.canReplay(7, 'continue_lesson', true), true);
  assert.equal(guide.canReplay(7, 'continue_lesson', false), false);
  for (const bad of ['{}', 'invalid', '{"action":"end","intent":"other","text":"bye"}', '{"intent":"skip_summary","action":"end","text":"bye"}']) {
    assert.equal(readLessonDecision(bad), undefined);
  }
});

test('Standard guided voice handles a short reply, next clip and goodbye using structured decisions', { timeout: 3000 }, async (t) => {
  const reference = {
    videoId: 'abcdefghijk', title: 'Practice',
    subtitles: [{ timeSeconds: 20, text: 'An example.', clipId: 9, clipDurationMs: 2000 }],
    partialTranscript: false,
  };
  let request = '';
  const guide = new GuidedVoice(reference, (id) => { request = id; }, () => {}, () => {}, true);
  const recognized = ['', '继续。', '好了，不听了，再见。'];
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  let generations = 0;
  const statuses: unknown[] = [];
  const ends: unknown[] = [];
  const session = new StandardVoiceSession({
    reference, guide, replyLanguage: 'zh', learningLanguage: 'en',
    config: {
      asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'test', llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    onEvent: (event) => {
      if (event.voiceInputState) statuses.push(event.voiceInputState);
    },
    onClose: (reason) => ends.push(reason),
    fetchImpl: async (url) => {
      if (String(url).includes('.stt.speech.microsoft.com/')) {
        return Response.json({ RecognitionStatus: 'NoMatch' });
      }
      if (String(url).includes('/speechtotext/')) {
        return Response.json({ combinedPhrases: [{ text: recognized.shift() }] });
      }
      if (String(url).endsWith('/chat/completions')) {
        generations++;
        const decision = [
          { intent: 'continue_lesson', action: 'replay', text: '听一下这段。', clipId: 9 },
          { intent: 'other', action: 'discuss', text: '我们练习这句话。' },
          { intent: 'explicit_end', action: 'end', text: '下次见。' },
        ][generations - 1];
        return Response.json({ choices: [{ message: { content: JSON.stringify(decision) } }] });
      }
      return new Response(new Uint8Array(2));
    },
  });
  t.after(() => { session.close(); guide.finish('failed'); });
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
  const say = async () => {
    session.sendAudio(Buffer.alloc(6400).toString('base64'));
    session.endAudio();
    await flush();
  };
  await guide.act({ action: 'summary', intent: 'request_summary' }, true);
  await guide.act({ action: 'continue', intent: 'skip_summary' }, true);
  await say();
  assert.deepEqual(statuses, ['transcribing', 'transcribing', 'retry']);
  await say();
  assert.ok(request);
  assert.equal(generations, 1);
  guide.playback(request, 'completed');
  await flush();
  assert.equal(generations, 2);
  assert.equal(guide.phase, 'clips');
  t.mock.timers.tick(1500);
  await say();
  assert.deepEqual(ends, ['USER_REQUESTED_END']);
  assert.equal(generations, 3);
});

test('Standard defers a fast ASR answer instead of silently discarding the turn', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 });
  const requests: string[] = [];
  const session = new StandardVoiceSession({
    config: {
      asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1',
      llmApiKey: 'test', llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference: { videoId: 'abcdefghijk', title: 'Practice', subtitles: [], partialTranscript: false },
    replyLanguage: 'zh', learningLanguage: 'en',
    onEvent: () => {},
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
    fetchImpl: async (url, init) => {
      if (String(url).includes('/speechtotext/'))
        return Response.json({ combinedPhrases: [{ text: '继续吧。' }] });
      if (String(url).endsWith('/chat/completions')) {
        requests.push(JSON.parse(String(init?.body)).messages.at(-1).content);
        return new Response('data: [DONE]\n\n');
      }
      throw new Error('Unexpected provider');
    },
  });
  t.after(() => session.close());
  session.startOpening();
  await new Promise<void>((resolve) => setImmediate(resolve));
  session.sendAudio(Buffer.alloc(6400).toString('base64'));
  session.endAudio();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 1);
  t.mock.timers.tick(1000);
  assert.equal(requests.at(-1), '继续吧。');
  assert.equal(requests.length, 2);
});

for (const status of [422, 200]) {
  test('Standard retries ASR ' + status + ' with the original WAV and honors the spoken goodbye', { timeout: 3000 }, async (t) => {
    const reference = {
      videoId: 'abcdefghijk', title: 'Practice',
      subtitles: [{ timeSeconds: 20, text: 'An example.', clipId: 9, clipDurationMs: 2000 }],
      partialTranscript: false,
    };
    const guide = new GuidedVoice(reference, () => assert.fail('unexpected clip'), () => {}, () => {}, true);
    await guide.act({ action: 'summary', intent: 'request_summary' }, true);
    await guide.act({ action: 'continue', intent: 'skip_summary' }, true);
    let original: ArrayBuffer | undefined;
    let retries = 0;
    let finish!: (reason?: string) => void;
    const done = new Promise<string | undefined>((resolve) => { finish = resolve; });
    const session = new StandardVoiceSession({
      reference, guide, replyLanguage: 'zh', learningLanguage: 'en',
      config: {
        asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1',
        llmApiKey: 'test', llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
      },
      onEvent: () => {},
      onClose: finish,
      fetchImpl: async (url, init) => {
        if (String(url).includes('/speechtotext/')) {
          original = await ((init?.body as FormData).get('audio') as Blob).arrayBuffer();
          return status === 422
            ? Response.json({ error: { code: 'InvalidRequest' } }, { status })
            : Response.json({ combinedPhrases: [] });
        }
        if (String(url).endsWith('/chat/completions')) {
          return Response.json({ choices: [{ message: { content: JSON.stringify({
            intent: 'decline_continue', action: 'end', text: '再见。'
          }) } }] });
        }
        if (String(url).includes('.tts.speech.microsoft.com')) return new Response(new Uint8Array(2));
        assert.match(String(url), /japaneast\.stt\.speech\.microsoft\.com\/speech\/recognition\/conversation\/cognitiveservices\/v1\?language=zh-CN/);
        assert.ok(original);
        assert.deepEqual(init?.body, original);
        retries++;
        return Response.json({ RecognitionStatus: 'Success', DisplayText: '好了，不听了，再见。' });
      },
    });
    t.after(() => session.close());
    session.sendAudio(Buffer.alloc(6400).toString('base64'));
    session.endAudio();
    assert.equal(await done, 'USER_REQUESTED_END');
    assert.equal(retries, 1);
  });
}

test('Standard filters fragmented DSML before both captions and speech synthesis', { timeout: 3000 }, async (t) => {
  for (const parts of [
    ['听下一段。', ' <', '｜', 'DS', 'ML', '｜invoke name="guide_video">', 'clipId=126', '</｜DSML｜invoke>'],
    ['我们听另一段，注意 “red flags” 这个说法。', ' <', ' |', ' |', ' DS', 'ML', ' | | calls> < | | DSML | | invoke name="guide_video">'],
    ['我们继续看下一句。', ' <｜', 'tool▁', 'calls▁begin｜>{"name":"guide_video"}'],
  ]) {
    const spoken: string[] = [];
    let transcript = '';
    let finish!: () => void;
    const done = new Promise<void>((resolve) => { finish = resolve; });
    const session = new StandardVoiceSession({
      config: {
        asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1', llmApiKey: 'test',
        llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
      },
      reference: { videoId: 'abcdefghijk', title: 'Lesson', subtitles: [], partialTranscript: false },
      onEvent: (event) => {
        const content = event.serverContent as { turnComplete?: boolean; outputTranscription?: { text: string } } | undefined;
        transcript += content?.outputTranscription?.text ?? '';
        if (content?.turnComplete) finish();
      },
      onClose: (reason) => assert.fail('unexpected close: ' + reason),
      fetchImpl: async (url, init) => {
        if (String(url).endsWith('/chat/completions')) {
          return new Response(parts.map((content) =>
            'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n'
          ).join(''));
        }
        spoken.push(String(init?.body));
        return new Response(new Uint8Array(2));
      },
    });
    t.after(() => session.close());
    session.startOpening();
    await done;
    assert.equal(transcript, parts[0]);
    assert.doesNotMatch(spoken.join(''), /DSML|guide_video|clipId|calls/);
  }
});

test('Guided mode blocks premature replay when the assistant asks the learner to repeat a correction and strips markdown asterisks', { timeout: 3000 }, async (t) => {
  const { GuidedVoice, shouldBlockPrematureReplay } = await import('../src/server/voice/guided');
  assert.equal(shouldBlockPrematureReplay('语法没问题，但更地道的语序是 "Let\'s kick off our class today." 请再说一遍。然后我们听下一段。'), true);
  assert.equal(shouldBlockPrematureReplay('Try saying it again: "Let\'s kick things off."'), true);
  assert.equal(shouldBlockPrematureReplay('你能用 "field questions" 说一句关于采访的话吗？'), true);
  assert.equal(shouldBlockPrematureReplay('很好，句子很自然！我们继续听下一段。'), false);
  assert.equal(shouldBlockPrematureReplay('Great job! Let\'s listen to the next clip.'), false);

  const offeredClips: number[] = [];
  let transcript = '';
  let finish!: () => void;
  const done = new Promise<void>((resolve) => { finish = resolve; });
  const reference = {
    videoId: 'abcdefghijk',
    title: 'Lesson',
    subtitleLanguage: 'en',
    subtitles: [
      { timeSeconds: 5, text: 'Let us kick things off.', clipId: 1, clipDurationMs: 2000 },
      { timeSeconds: 15, text: 'Facing fierce questions.', clipId: 2, clipDurationMs: 2000 },
    ],
    partialTranscript: false,
  };
  const guide = new GuidedVoice(
    reference,
    (_reqId, clipId) => { offeredClips.push(clipId); },
    () => undefined,
    () => undefined,
    true
  );
  const session = new StandardVoiceSession({
    config: {
      asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1', llmApiKey: 'test',
      llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference,
    guide,
    onEvent: (event) => {
      const content = event.serverContent as { turnComplete?: boolean; outputTranscription?: { text: string } } | undefined;
      transcript += content?.outputTranscription?.text ?? '';
      if (content?.turnComplete) finish();
    },
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
    fetchImpl: async (url) => {
      if (String(url).endsWith('/chat/completions')) {
        const sse = [
          { choices: [{ delta: { content: '更地道的语序是 *Let\'s kick off our class today.* 请再说一遍。' } }] },
          { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_premature', function: { name: 'guide_video', arguments: '{"action":"replay","clipId":2}' } }] } }] },
        ];
        return new Response(sse.map((chunk) => 'data: ' + JSON.stringify(chunk) + '\n\n').join(''));
      }
      return new Response(new Uint8Array(2));
    },
  });
  t.after(() => session.close());
  session.startOpening();
  await done;
  assert.deepEqual(offeredClips, []);
  assert.equal(transcript, '更地道的语序是 Let\'s kick off our class today. 请再说一遍。');
  assert.doesNotMatch(transcript, /\*/);
});

test('Standard guided decision mode strips prior tool messages and falls back instead of freezing on invalid JSON', { timeout: 3000 }, async (t) => {
  assert.deepEqual(
    readLessonDecision('{"intent":"other","action":"summary","clipId":"","text":"我们总结一下吧？"}'),
    { intent: 'other', action: 'summary', text: '我们总结一下吧？', clipId: undefined }
  );

  const reference = {
    videoId: 'abcdefghijk',
    title: 'Lesson',
    subtitleLanguage: 'en',
    subtitles: [{ timeSeconds: 5, text: 'Raise red flags.', clipId: 1, clipDurationMs: 2000 }],
    partialTranscript: false,
  };
  let replayReq = '';
  const guide = new GuidedVoice(reference, (reqId) => { replayReq = reqId; }, () => undefined, () => undefined, true);
  t.mock.timers.enable({ apis: ['Date'], now: 10000 });
  let llmCalls = 0;
  let decisionBodies: Array<{ messages: Array<{ role: string; tool_calls?: unknown }>; response_format?: unknown }> = [];
  let transcripts: string[] = [];
  let turnDone!: () => void;
  let waitTurn = new Promise<void>((resolve) => { turnDone = resolve; });

  const session = new StandardVoiceSession({
    config: {
      asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1', llmApiKey: 'test',
      llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference,
    guide,
    onEvent: (event) => {
      const content = event.serverContent as { turnComplete?: boolean; outputTranscription?: { text: string } } | undefined;
      if (content?.outputTranscription?.text) transcripts.push(content.outputTranscription.text);
      if (content?.turnComplete) {
        const done = turnDone;
        waitTurn = new Promise<void>((resolve) => { turnDone = resolve; });
        done();
      }
    },
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
    fetchImpl: async (url, init) => {
      if (String(url).includes('transcriptions:transcribe')) {
        return new Response(JSON.stringify({ combinedPhrases: [{ text: 'That noise raised my red flag.' }] }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(url).endsWith('/chat/completions')) {
        llmCalls++;
        const body = JSON.parse(String(init?.body));
        if (llmCalls === 1) {
          const sse = [
            { choices: [{ delta: { content: '先听这一段。' } }] },
            { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'guide_video', arguments: '{"action":"replay","clipId":1}' } }] } }] },
          ];
          return new Response(sse.map((c) => 'data: ' + JSON.stringify(c) + '\n\n').join(''));
        }
        if (llmCalls === 2) {
          return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '请用 raise red flags 造个句。' } }] }) + '\n\n');
        }
        decisionBodies.push(body);
        if (body.response_format) {
          // Simulate DeepSeek returning invalid JSON twice on the summary decision turn
          return new Response(JSON.stringify({ choices: [{ message: { content: 'not valid json' } }] }), {
            headers: { 'Content-Type': 'application/json' },
          });
        }
        // Fallback streaming turn must still respond naturally!
        return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '很接近了，可以说 That noise raised red flags。' } }] }) + '\n\n');
      }
      return new Response(new Uint8Array(2));
    },
  });
  t.after(() => session.close());

  session.startOpening();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(replayReq);
  guide.playback(replayReq, 'playing');
  guide.playback(replayReq, 'completed');
  await waitTurn;

  // Now guide.canInviteSummary is true (1/1 clip covered). Learner replies:
  t.mock.timers.setTime(20000);
  transcripts = [];
  const pcm = Buffer.alloc(6400, 1).toString('base64');
  session.sendAudio(pcm);
  session.endAudio();
  await waitTurn;

  // Verify decision request stripped prior tool_calls and role:'tool' messages
  assert.ok(decisionBodies.length >= 2);
  for (const body of decisionBodies) {
    assert.equal(body.messages.some((m) => m.role === 'tool' || Boolean(m.tool_calls)), false);
  }
  // Verify user got a real spoken reply instead of dead silence
  assert.match(transcripts.join(''), /That noise raised red flags/);
});

test('Standard guided decision resolves missing clipId on replay and never speaks a rejected replay without playing', { timeout: 3000 }, async (t) => {
  const reference = {
    videoId: 'abcdefghijk',
    title: 'Lesson',
    subtitleLanguage: 'en',
    subtitles: [
      { timeSeconds: 5, text: 'Clip 1.', clipId: 1, clipDurationMs: 2000 },
      { timeSeconds: 10, text: 'Clip 2.', clipId: 2, clipDurationMs: 2000 },
      { timeSeconds: 15, text: 'Clip 3.', clipId: 3, clipDurationMs: 2000 },
      { timeSeconds: 20, text: 'Clip 4.', clipId: 4, clipDurationMs: 2000 },
      { timeSeconds: 25, text: 'Clip 5.', clipId: 5, clipDurationMs: 2000 },
      { timeSeconds: 30, text: 'Clip 6.', clipId: 6, clipDurationMs: 2000 },
    ],
    partialTranscript: false,
  };
  const offeredClips: number[] = [];
  let lastReq = '';
  const guide = new GuidedVoice(
    reference,
    (reqId, clipId) => { lastReq = reqId; offeredClips.push(clipId); },
    () => undefined,
    () => undefined,
    true
  );
  // Cover 5 clips so guide.canInviteSummary === true (phase === 'clips', nextClip === 6)
  for (const id of [1, 2, 3, 4, 5]) {
    const p = guide.act({ action: 'replay', clipId: id }, false);
    guide.playback(lastReq, 'playing');
    guide.playback(lastReq, 'completed');
    await p;
  }
  assert.equal(guide.canInviteSummary, true);
  assert.equal(guide.nextClip, 6);

  t.mock.timers.enable({ apis: ['Date'], now: 20000 });
  let llmCalls = 0;
  let turnDone!: () => void;
  let waitTurn = new Promise<void>((resolve) => { turnDone = resolve; });

  const session = new StandardVoiceSession({
    config: {
      asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1', llmApiKey: 'test',
      llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference,
    guide,
    onEvent: (event) => {
      const content = event.serverContent as { turnComplete?: boolean } | undefined;
      if (content?.turnComplete) {
        const done = turnDone;
        waitTurn = new Promise<void>((resolve) => { turnDone = resolve; });
        done();
      }
    },
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
    fetchImpl: async (url) => {
      if (String(url).includes('transcriptions:transcribe')) {
        return new Response(JSON.stringify({ combinedPhrases: [{ text: 'Students should comply with the rules.' }] }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (String(url).endsWith('/chat/completions')) {
        llmCalls++;
        if (llmCalls === 1) {
          // Model returns action: "replay" with intent: "other" and omits clipId
          return Response.json({
            choices: [{
              message: {
                content: JSON.stringify({
                  intent: 'other',
                  action: 'replay',
                  text: '很好，完全正确。我们继续听下一段。',
                }),
              },
            }],
          });
        }
        return Response.json({
          choices: [{
            message: {
              content: JSON.stringify({
                intent: 'other',
                action: 'discuss',
                text: '这段里有个很好的表达。',
              }),
            },
          }],
        });
      }
      return new Response(new Uint8Array(2));
    },
  });
  t.after(() => { session.close(); guide.finish('failed'); });

  const pcm = Buffer.alloc(6400, 1).toString('base64');
  session.sendAudio(pcm);
  session.endAudio();
  await new Promise((r) => setTimeout(r, 30));
  // Clip 6 must actually be offered for playback rather than silently stalling!
  assert.equal(offeredClips.at(-1), 6);
  guide.playback(lastReq, 'playing');
  guide.playback(lastReq, 'completed');
  await waitTurn;
});

test('Standard guided decision prevents stage corruption on correction turns and upgrades discuss/stream clip promises into real replay', { timeout: 3000 }, async (t) => {
  // Markdown-fenced JSON and non-numeric placeholder clipId should parse cleanly.
  assert.deepEqual(
    readLessonDecision('```json\n{"intent":"other","action":"replay","clipId":"next","text":"我们听下一段。"}\n```'),
    { intent: 'other', action: 'replay', text: '我们听下一段。', clipId: undefined }
  );

  const reference = {
    videoId: 'abcdefghijk',
    title: 'Lesson',
    subtitleLanguage: 'en',
    subtitles: [
      { timeSeconds: 5, text: 'Clip 1.', clipId: 1, clipDurationMs: 2000 },
      { timeSeconds: 10, text: 'Clip 2.', clipId: 2, clipDurationMs: 2000 },
      { timeSeconds: 15, text: 'Clip 3.', clipId: 3, clipDurationMs: 2000 },
      { timeSeconds: 20, text: 'Clip 4.', clipId: 4, clipDurationMs: 2000 },
      { timeSeconds: 25, text: 'Clip 5.', clipId: 5, clipDurationMs: 2000 },
      { timeSeconds: 30, text: 'Clip 6.', clipId: 6, clipDurationMs: 2000 },
    ],
    partialTranscript: false,
  };
  const offeredClips: number[] = [];
  let lastReq = '';
  const guide = new GuidedVoice(
    reference,
    (reqId, clipId) => { lastReq = reqId; offeredClips.push(clipId); },
    () => undefined,
    () => undefined,
    true
  );
  for (const id of [1, 2, 3, 4, 5]) {
    const p = guide.act({ action: 'replay', clipId: id }, false);
    guide.playback(lastReq, 'playing');
    guide.playback(lastReq, 'completed');
    await p;
  }

  t.mock.timers.enable({ apis: ['Date'], now: 20000 });
  const asrTexts = ['The strange noise raises red flags to me.', 'The strange noise raises red flags for me.'];
  let llmCalls = 0;
  let turnDone!: () => void;
  let waitTurn = new Promise<void>((resolve) => { turnDone = resolve; });

  const session = new StandardVoiceSession({
    config: {
      asrApiKey: '', llmBaseUrl: 'https://api.deepseek.com/v1', llmApiKey: 'test',
      llmModel: 'deepseek-chat', ttsApiKey: 'test', ttsRegion: 'japaneast',
    },
    reference,
    guide,
    onEvent: (event) => {
      const content = event.serverContent as { turnComplete?: boolean } | undefined;
      if (content?.turnComplete) {
        const done = turnDone;
        waitTurn = new Promise<void>((resolve) => { turnDone = resolve; });
        done();
      }
    },
    onClose: (reason) => assert.fail('unexpected close: ' + reason),
    fetchImpl: async (url) => {
      if (String(url).includes('transcriptions:transcribe')) {
        return Response.json({ combinedPhrases: [{ text: asrTexts.shift() ?? '' }] });
      }
      if (String(url).endsWith('/chat/completions')) {
        llmCalls++;
        if (llmCalls === 1) {
          // Turn 1: model mistakenly picks action:"summary" during a correction turn!
          return Response.json({
            choices: [{
              message: {
                content: JSON.stringify({
                  intent: 'other',
                  action: 'summary',
                  text: '通常搭配 for me，不是 to me。请重复一遍：The strange noise raises red flags for me.',
                }),
              },
            }],
          });
        }
        if (llmCalls === 2) {
          // Turn 2: model returns action:"discuss" while promising to listen to the next clip!
          return Response.json({
            choices: [{
              message: {
                content: JSON.stringify({
                  intent: 'other',
                  action: 'discuss',
                  text: '很好，正确了。我们继续听下一段。',
                }),
              },
            }],
          });
        }
        return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: '这段讲了一个新表达。' } }] }) + '\n\n');
      }
      return new Response(new Uint8Array(2));
    },
  });
  t.after(() => { session.close(); guide.finish('failed'); });

  const pcm = Buffer.alloc(6400, 1).toString('base64');
  // Turn 1: wrong answer -> correction must NOT flip stage to 'summary'
  session.sendAudio(pcm);
  session.endAudio();
  await waitTurn;
  assert.equal(guide.phase, 'clips');

  // Turn 2: correct answer -> action:"discuss" with "我们继续听下一段。" must upgrade to real replay of clip 6!
  t.mock.timers.setTime(25000);
  session.sendAudio(pcm);
  session.endAudio();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(offeredClips.at(-1), 6);
  guide.playback(lastReq, 'playing');
  guide.playback(lastReq, 'completed');
  await waitTurn;
});

test('Premature end_voice_session tool call is blocked during a teaching/correction turn', async () => {
  const { shouldBlockPrematureEnd } = await import('../src/server/voice/guided');
  assert.equal(
    shouldBlockPrematureEnd(
      '注意是 “fielded”，不是 “filled”。请说 “The CEO fielded tough questions from reporters.”',
      'The CEO filled top questions from reporters.'
    ),
    true
  );
  assert.equal(
    shouldBlockPrematureEnd('好的，下次见！', '好了，今天先到这吧，再见'),
    false
  );
  assert.equal(
    shouldBlockPrematureEnd('See you next time!', "Thanks, I'm done for today, bye!"),
    false
  );
  assert.equal(
    shouldBlockPrematureEnd('好的，下次见！', '不用了', true),
    false
  );
});
