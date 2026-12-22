import { signAssessment, type Segment } from './coach-assessment';
import { voiceTicketSecret } from './ticket';

export class CoachStream {
  private socket?: WebSocket;
  private pending: Uint8Array[] = [];
  private segments: Segment[] = [];
  private ended = false;
  private closed = false;
  private resolve!: () => void;
  private done = new Promise<void>((resolve) => (this.resolve = resolve));
  failed = false;

  constructor(reference: string) {
    void this.connect(reference).catch(() => this.close(true));
  }
  private async connect(reference: string) {
    const env =
      (globalThis as typeof globalThis & { __env__?: Record<string, string> })
        .__env__ ?? process.env;
    const worker = 'WebSocketPair' in globalThis;
    const url = env.COACH_SPEECH_URL || (worker ? '' : 'ws://127.0.0.1:18102');
    const secret = env.COACH_SECRET || voiceTicketSecret();
    if (!url || !secret) return this.close(true);
    let socket: WebSocket;
    if (worker) {
      if (!url.startsWith('wss://')) return this.close(true);
      const response = await fetch(url.replace(/^wss:/, 'https:'), {
        headers: { Upgrade: 'websocket' },
        redirect: 'manual',
      });
      const ws = (
        response as Response & { webSocket?: WebSocket & { accept(): void } }
      ).webSocket;
      if (!ws) return this.close(true);
      socket = ws;
      ws.accept();
    } else socket = new WebSocket(url);
    if (this.closed) {
      socket.close();
      return;
    }
    this.socket = socket;
    const open = () => {
      if (this.closed) return;
      const nonce = Date.now() + '.' + crypto.randomUUID();
      socket.send(
        JSON.stringify({
          nonce,
          signature: signAssessment(secret, nonce),
          reference,
        })
      );
      for (const data of this.pending) socket.send(data);
      this.pending = [];
      if (this.ended) socket.send('end');
    };
    socket.addEventListener('message', (event) => {
      try {
        if (!this.closed) this.segments.push(JSON.parse(String(event.data)));
      } catch {
        this.close(true);
      }
    });
    socket.addEventListener('error', () => this.close(true));
    socket.addEventListener('close', (e) =>
      this.close(!this.ended || e.code !== 1000)
    );
    if (worker) open();
    else socket.addEventListener('open', open, { once: true });
  }
  write(data: Uint8Array) {
    if (this.closed || this.ended) return;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(data);
    else this.pending.push(data);
  }
  async end() {
    this.ended = true;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('end');
    const timer = setTimeout(() => this.close(true), 2400);
    await this.done;
    clearTimeout(timer);
    return this.segments;
  }
  close(failed = false) {
    if (this.closed) return;
    this.closed = true;
    this.failed = failed;
    this.pending = [];
    this.socket?.close();
    this.resolve();
  }
}
