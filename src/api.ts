const NORISH_API_URL = (process.env.NORISH_API_URL || "http://localhost:3000").replace(/\/+$/, "");
const NORISH_API_KEY = process.env.NORISH_API_KEY;

if (!NORISH_API_KEY) {
  console.error("NORISH_API_KEY environment variable is required");
  process.exit(1);
}

/** Norish's error bodies carry a `message` (REST) or `error.json.message` (tRPC); fall back to the status. */
async function errorFrom(response: Response): Promise<Error> {
  let detail = "";
  try {
    const text = await response.text();
    try {
      const body = JSON.parse(text);
      detail = body?.message ?? body?.error?.json?.message ?? body?.error?.message ?? text;
    } catch {
      detail = text;
    }
  } catch {
    // No body to read.
  }
  const suffix = detail ? ` - ${String(detail).slice(0, 500)}` : "";
  return new Error(`Norish API error: ${response.status} ${response.statusText}${suffix}`);
}

/** A call to Norish's REST API, `path` relative to the server root (e.g. `/api/v1/recipes`). */
export async function norishFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${NORISH_API_URL}${path}`;
  const headers = new Headers((options?.headers as Record<string, string>) || {});
  headers.set("x-api-key", NORISH_API_KEY!);
  if (options?.body && typeof options.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, { ...options, headers });

  if (!response.ok) {
    throw await errorFrom(response);
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** JSON helper for REST calls with a body. */
export function norishJson<T>(path: string, method: string, body: unknown): Promise<T> {
  return norishFetch<T>(path, { method, body: JSON.stringify(body) });
}

/**
 * Norish's REST API has no endpoints for media uploads or for several edits
 * (deleting a recipe, editing a grocery, store or plan entry). Its tRPC API
 * has them and accepts the same API key, so those tools go through it.
 * Inputs and outputs are wrapped by superjson: `{ json: … }`.
 */
async function trpcResult<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw await errorFrom(response);
  }
  const body = (await response.json()) as { result?: { data?: { json?: T } } };
  return body.result?.data?.json as T;
}

export async function trpcMutation<T>(procedure: string, input: unknown): Promise<T> {
  const response = await fetch(`${NORISH_API_URL}/api/trpc/${procedure}`, {
    method: "POST",
    headers: { "x-api-key": NORISH_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
  return trpcResult<T>(response);
}

export async function trpcFormMutation<T>(procedure: string, form: FormData): Promise<T> {
  const response = await fetch(`${NORISH_API_URL}/api/trpc/${procedure}`, {
    method: "POST",
    headers: { "x-api-key": NORISH_API_KEY! },
    body: form,
  });
  return trpcResult<T>(response);
}
