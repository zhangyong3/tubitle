const GUEST_TOKEN_STORAGE_KEY = 'tubitle.web.guestAnalysisToken';

function loadStoredGuestToken(): string | null {
  try {
    return localStorage.getItem(GUEST_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeGuestToken(token: string) {
  try {
    localStorage.setItem(GUEST_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
}

function clearStoredGuestToken() {
  try {
    localStorage.removeItem(GUEST_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
}

async function ensureGuestToken(
  signal: AbortSignal,
  forceRefresh = false
): Promise<string | null> {
  if (!forceRefresh) {
    const existing = loadStoredGuestToken();
    if (existing) return existing;
  } else {
    clearStoredGuestToken();
  }
  const res = await fetch('/api/extension/analysis', {
    method: 'GET',
    headers: { 'x-tubitle-extension': '1' },
    credentials: 'include',
    signal,
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: { guestToken?: string } };
  const token = json.data?.guestToken;
  if (token) {
    storeGuestToken(token);
    return token;
  }
  return null;
}

export async function streamWebSentenceAnalysis(params: {
  sentence: string;
  targetLanguage: string;
  userId?: string;
  signal: AbortSignal;
  onDelta: (accumulated: string) => void;
}): Promise<string> {
  const postAnalysis = async (forceGuestRefresh = false) => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-tubitle-extension': '1',
    };
    if (params.userId) {
      headers['x-tubitle-account'] = params.userId;
    } else {
      const guestToken = await ensureGuestToken(
        params.signal,
        forceGuestRefresh
      );
      if (guestToken) headers['x-tubitle-analysis-guest'] = guestToken;
    }

    return fetch('/api/extension/analysis', {
      method: 'POST',
      headers,
      credentials: 'include',
      signal: params.signal,
      body: JSON.stringify({
        sentence: params.sentence,
        requestId: crypto.randomUUID(),
        targetLanguage: params.targetLanguage,
      }),
    });
  };

  let response = await postAnalysis(false);
  if (!params.userId && response.status === 401) {
    let reason: string | undefined;
    try {
      const clone = (await response.clone().json()) as {
        data?: { reason?: string };
      };
      reason = clone.data?.reason;
    } catch {
      // Ignore parse errors.
    }
    if (reason === 'GUEST_TOKEN_REQUIRED') {
      response = await postAnalysis(true);
    }
  }

  if (!response.ok || !response.body) {
    let message = 'AI sentence analysis is temporarily unavailable.';
    try {
      const json = (await response.json()) as { message?: string };
      if (json.message) message = json.message;
    } catch {
      // Keep default error message.
    }
    throw new Error(message);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';
    for (const rawEvent of events) {
      for (const line of rawEvent.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (!payload || payload === '[DONE]') continue;
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
          error?: { message?: string };
        };
        if (parsed.error?.message) throw new Error(parsed.error.message);
        const piece = parsed.choices?.[0]?.delta?.content;
        if (piece) {
          accumulated += piece;
          params.onDelta(accumulated);
        }
      }
    }
  }

  return accumulated.trim();
}
