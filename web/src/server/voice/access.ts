import { atomic, AtomicGuardError } from '@/core/db/atomic';
import {
  getMembershipCredits,
  planMembershipRevoke,
  VoiceProRequiredError,
  withMembershipCharge,
} from '@/lib/membership-credits';

export async function voiceAccess(userId: string) {
  const membership = await getMembershipCredits(userId);
  if (membership.plan !== 'pro') throw new VoiceProRequiredError();
  return membership;
}

export async function chargeVoiceCredit(
  userId: string,
  requestId: string,
  video: { videoId: string; videoTitle: string }
) {
  await withMembershipCharge({
    userId,
    action: 'voice',
    requestId,
    videos: [video],
  });
}

export async function revokeVoiceCredit(userId: string, requestId: string) {
  try {
    await atomic(await planMembershipRevoke(userId, 'voice', requestId));
  } catch (error) {
    if (
      !(error instanceof AtomicGuardError) ||
      error.message !== 'Already revoked'
    )
      throw error;
  }
}
