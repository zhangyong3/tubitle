export type QueueBinding = {
  send: (
    body: { id: string; action?: 'cleanup' },
    options?: { delaySeconds: number }
  ) => Promise<void>;
};
export type BackgroundEnv = {
  DB: unknown;
  SUBTITLE_QUEUE: QueueBinding;
  PODCAST_BUCKET: unknown;
  PODCAST_QUEUE: QueueBinding;
  DATABASE_PROVIDER: string;
  CONFIG_ENCRYPTION_KEY?: string;
};

export type QueueBatch = {
  queue: string;
  messages: {
    body: { id: string; action?: 'cleanup' };
    ack(): void;
    retry(options?: { delaySeconds: number }): void;
  }[];
};
