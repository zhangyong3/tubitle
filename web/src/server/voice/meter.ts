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
  private pausedAt?: number;
  private pausedMs = 0;
  private authorizing = false;

  constructor(
    private readonly events: VoiceMeterEvents,
    private readonly now = Date.now,
    private readonly limitMs = VOICE_LIMIT_MS,
    private readonly resumeDeadline?: number,
    private readonly creditMs = VOICE_CREDIT_MS
  ) {}

  get paid(): boolean {
    return !this.closed && this.pausedAt === undefined && this.clock() < this.paidUntil;
  }

  get started(): boolean {
    return this.deadline !== undefined && !this.closed;
  }

  get elapsedMs(): number | undefined {
    if (this.deadline === undefined) return undefined;
    const startedAt = this.startedAt!;
    return Math.max(
      0,
      Math.min(this.endedAt ?? this.clock(), this.deadline, this.paidUntil) -
        startedAt
    );
  }

  get remainingMs(): number {
    if (this.deadline === undefined) return 0;
    return Math.max(0, Math.min(this.deadline - this.clock(), (this.resumeDeadline ?? Infinity) - this.now()));
  }

  private clock() {
    return (this.pausedAt ?? this.now()) - this.pausedMs;
  }

  pause(): void {
    if (!this.started || this.pausedAt !== undefined) return;
    this.pausedAt = this.now();
    this.schedule();
  }

  resume(): void {
    if (this.pausedAt === undefined || this.closed) return;
    this.pausedMs += this.now() - this.pausedAt;
    this.pausedAt = undefined;
    this.schedule();
  }

  start(): Promise<void> {
    return this.slice || this.closed ? Promise.resolve() : this.advance();
  }

  close(): void {
    this.endedAt ??= this.clock();
    this.closed = true;
    clearTimeout(this.timer);
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.closed) return;
    const wallRemaining = (this.resumeDeadline ?? Infinity) - this.now();
    const billableRemaining = this.pausedAt === undefined && !this.authorizing
      ? Math.min(this.deadline ?? Infinity, this.paidUntil) - this.clock()
      : Infinity;
    const delay = Math.min(wallRemaining, billableRemaining);
    if (Number.isFinite(delay)) {
      this.timer = setTimeout(() => void this.advance(), Math.max(0, delay));
    }
  }

  private async advance(): Promise<void> {
    if (this.closed) return;
    if (this.now() >= (this.resumeDeadline ?? Infinity) || this.clock() >= (this.deadline ?? Infinity)) {
      this.close();
      this.events.expired();
      return;
    }
    if (this.pausedAt !== undefined || this.authorizing) return;
    this.authorizing = true;
    const slice = ++this.slice;
    try {
      await this.events.debit(slice);
      const now = this.clock();
      if (
        this.closed ||
        now >= (this.deadline ?? Infinity) ||
        this.now() >= (this.resumeDeadline ?? Infinity)
      ) {
        await this.events.refund(slice);
        if (!this.closed) {
          this.close();
          this.events.expired();
        }
        return;
      }
      this.startedAt ??= now;
      this.deadline ??= now + this.limitMs;
      const paidUntil = this.startedAt + slice * this.creditMs;
      if (now >= paidUntil) {
        await this.events.refund(slice);
        this.close();
        this.events.failed(new Error('Voice credit authorization timed out'));
        return;
      }
      this.paidUntil = paidUntil;
      this.events.active(this.remainingMs, slice === 1);
    } catch (error) {
      this.close();
      this.events.failed(error);
    } finally {
      this.authorizing = false;
      this.schedule();
    }
  }
}
