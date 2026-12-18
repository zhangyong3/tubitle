import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { VOICE_CREDIT_MS, VOICE_LIMIT_MS } from '../src/lib/voice-protocol';
import { VoiceMeter } from '../src/server/voice/meter';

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
const { getMembershipCredits, MembershipCreditsError, VoiceProRequiredError } =
  await import('../src/lib/membership-credits');
const {
  chargeVoiceCredit,
  finalizeVoiceCredit,
  revokeVoiceCredit,
  voiceAccess,
} = await import('../src/server/voice/access');
const { issueVoiceTicket, verifyVoiceTicket } =
  await import('../src/server/voice/ticket');
const { geminiLiveKey, geminiSetup, voiceOpeningTurn } =
  await import('../src/server/voice/gemini');
const { filterPublicConfigs, getAdminConfigs, getAllConfigs, saveConfigs } =
  await import('../src/modules/config/service');

test('each opening prompt starts a complete Gemini turn without microphone audio', () => {
  for (const focused of [false, true]) {
    const { clientContent } = voiceOpeningTurn(focused);
    assert.equal(clientContent.turnComplete, true);
    assert.equal(clientContent.turns[0].role, 'user');
    assert.match(
      clientContent.turns[0].parts[0].text,
      focused ? /selected subtitle/ : /video.s topic/
    );
  }
});

test('the English teacher models pronunciation and waits for an attempt before feedback', () => {
  const { systemInstruction, tools, generationConfig } = geminiSetup(
    {
      videoId: 'abcdefghijk',
      title: 'Test video',
      focusSentence: 'Put it off.',
      subtitles: [],
      partialTranscript: false,
    },
    'Kore'
  );
  const prompt = systemInstruction.parts[0].text;
  assert.deepEqual(generationConfig.speechConfig, {
    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
  });
  assert.match(prompt, /match the learner's latest question/);
  assert.match(prompt, /English teacher/);
  assert.match(prompt, /slang.*word stress and sentence stress/);
  assert.match(prompt, /wait for the learner to answer in English/);
  assert.match(prompt, /give a hint or a sample answer/);
  assert.match(prompt, /a farewell used in an English exercise/);
  assert.deepEqual(
    tools.flatMap(({ functionDeclarations }) =>
      functionDeclarations.map(({ name }) => name)
    ),
    ['end_voice_session']
  );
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

test('only Pro can use voice, and concurrent sessions cannot spend the same credit', async () => {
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
  await assert.rejects(voiceAccess('free'), VoiceProRequiredError);
  await assert.rejects(
    chargeVoiceCredit('free', 'free', 1, video),
    VoiceProRequiredError
  );
  assert.equal((await getMembershipCredits('free')).balance, 100);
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

test('90 seconds of a connected session costs 15 credits', async (context) => {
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
  assert.equal(debit.mock.callCount(), 15);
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
      : '15 minutes stops the relay without charging a 151st credit',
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
      assert.equal(debit.mock.callCount(), empty ? 2 : 150);
      assert.equal(failed.mock.callCount(), empty ? 1 : 0);
      assert.equal(expired.mock.callCount(), empty ? 0 : 1);
    }
  );
}
