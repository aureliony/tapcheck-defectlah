import dotenv from 'dotenv';

dotenv.config();

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error('GEMINI_API_KEY is not configured in environment');
  }
  return key;
}

export interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface GenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
      role?: string;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 2,
  timeoutMs = 60000
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (resp.status === 503 || resp.status === 429) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
          continue;
        }
      }
      return resp;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function generateContent(
  model: string,
  body: Record<string, unknown>,
  timeoutMs = 60000
): Promise<{ data: GenerateContentResponse; latencyMs: number }> {
  const t0 = Date.now();
  const resp = await fetchWithRetry(
    `${BASE_URL}/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': getApiKey(),
      },
      body: JSON.stringify(body),
    },
    2,
    timeoutMs
  );
  const latencyMs = Date.now() - t0;
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Gemini ${model} failed (${resp.status}): ${txt.slice(0, 320)}`);
  }
  const data = (await resp.json()) as GenerateContentResponse;
  return { data, latencyMs };
}

export async function embedContent(
  parts: GeminiPart[],
  model = 'gemini-embedding-2'
): Promise<{ values: number[]; latencyMs: number }> {
  const t0 = Date.now();
  const resp = await fetchWithRetry(
    `${BASE_URL}/models/${model}:embedContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': getApiKey(),
      },
      body: JSON.stringify({
        content: { parts },
      }),
    },
    2,
    30000
  );
  const latencyMs = Date.now() - t0;
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Embedding ${model} failed (${resp.status}): ${txt.slice(0, 320)}`);
  }
  const data = (await resp.json()) as { embedding?: { values?: number[] } };
  if (!data.embedding?.values?.length) {
    throw new Error('Embedding response missing values');
  }
  return { values: data.embedding.values, latencyMs };
}

export interface InteractionResponse {
  id: string;
  status: string;
  outputs?: Array<{
    type?: string;
    text?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}

export async function createInteraction(params: {
  model?: string;
  input: string | Array<Record<string, unknown>>;
  previous_interaction_id?: string;
  system_instruction?: string;
}): Promise<{ id: string; text: string; raw: InteractionResponse; latencyMs: number }> {
  const t0 = Date.now();
  const payload: Record<string, unknown> = {
    model: params.model ?? 'gemini-4-hydrogen',
    input: params.input,
  };
  if (params.previous_interaction_id) {
    payload.previous_interaction_id = params.previous_interaction_id;
  }
  if (params.system_instruction) {
    payload.system_instruction = params.system_instruction;
  }

  const resp = await fetchWithRetry(
    `${BASE_URL}/interactions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': getApiKey(),
      },
      body: JSON.stringify(payload),
    },
    2,
    50000
  );
  const latencyMs = Date.now() - t0;
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`Interactions API failed (${resp.status}): ${txt.slice(0, 320)}`);
  }
  const raw = (await resp.json()) as InteractionResponse;
  const text = extractInteractionText(raw);
  return { id: raw.id, text, raw, latencyMs };
}

export function extractInteractionText(raw: InteractionResponse): string {
  const chunks: string[] = [];
  if (Array.isArray(raw.outputs)) {
    for (const out of raw.outputs) {
      if (typeof out.text === 'string') chunks.push(out.text);
      if (Array.isArray(out.content)) {
        for (const c of out.content) {
          if (typeof c.text === 'string') chunks.push(c.text);
        }
      }
    }
  }
  if (Array.isArray(raw.steps)) {
    for (const st of raw.steps) {
      if (Array.isArray(st.content)) {
        for (const c of st.content) {
          if (typeof c.text === 'string') chunks.push(c.text);
        }
      }
    }
  }
  return chunks.join('\n').trim();
}

export function extractTextFromGenerateContent(data: GenerateContentResponse): string {
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();
}

export function parseJsonLoose<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1)) as T;
    }
    throw new Error(`Unable to parse JSON from model output: ${cleaned.slice(0, 200)}`);
  }
}
