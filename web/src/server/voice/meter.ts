import { VOICE_CREDIT_MS, VOICE_LIMIT_MS } from '@/lib/voice-protocol';

interface VoiceMeterEvents {
  debit: (slice: number) => Promise<void>;
  refund: (slice: number) => Promise<void>;
  active: (remainingMs: number, first: boolean) => void;
  expired: () => void;
  failed: (error: unknown) => void;
}

// Each purchased quantum covers up to three seconds (20 credits/min). Buying one just as it
// starts gives ceil(elapsed / 3s) integer credits without reserving 300 or
// relying on a final close callback to pay for audio already relayed.
export class VoiceMeter {
  private slice = 0;
  private closed = false;
  private deadline?: number;
  private startedAt?: number;
  private paidUntil = 0;
  private endedAt?: number;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly events: VoiceMeterEvents,
    private readonly now = Date.now,
    private readonly limitMs = VOICE_LIMIT_MS,
    private readonly resumeDeadline?: number,
    private readonly creditMs = VOICE_CREDIT_MS
  ) {}

  get paid(): boolean {
    return !this.closed && this.now() < this.paidUntil;
  }

  get started(): boolean {
    return this.deadline !== undefined && !this.closed;
  }

  get elapsedMs(): number | undefined {
    if (this.deadline === undefined) return undefined;
    const startedAt = this.startedAt!;
    return Math.max(
      0,
      Math.min(this.endedAt ?? this.now(), this.deadline, this.paidUntil) -
        startedAt
    );
  }

  start(): Promise<void> {
    return this.slice || this.closed ? Promise.resolve() : this.advance();
  }

  close(): void {
    this.endedAt ??= this.now();
    this.closed = true;
    clearTimeout(this.timer);
  }

  private async advance(): Promise<void> {
    if (this.closed) return;
    if (this.now() >= (this.deadline ?? this.resumeDeadline ?? Infinity)) {
      this.close();
      this.events.expired();
      return;
    }
    const slice = ++this.slice;
    try {
      await this.events.debit(slice);
      const now = this.now();
      if (
        this.closed ||
        (this.deadline !== undefined && now >= this.deadline)
      ) {
        await this.events.refund(slice);
        if (!this.closed) {
          this.close();
          this.events.expired();
        }
        return;
      }
      this.startedAt ??= now;
      this.deadline ??= Math.min(
        now + this.limitMs,
        this.resumeDeadline ?? Infinity
      );
      const paidUntil = this.startedAt + slice * this.creditMs;
      if (now >= paidUntil) {
        await this.events.refund(slice);
        this.close();
        this.events.failed(new Error('Voice credit authorization timed out'));
        return;
      }
      this.paidUntil = paidUntil;
      this.timer = setTimeout(() => void this.advance(), this.paidUntil - now);
      this.events.active(this.deadline - now, slice === 1);
    } catch (error) {
      this.close();
      this.events.failed(error);
    }
  }
}
