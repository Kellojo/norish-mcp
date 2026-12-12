import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";

/**
 * Recipe images in Norish sit behind its login, so an MCP client (a chat UI
 * rendering a meal plan, say) can't load the relative `/recipes/…` paths the
 * API returns. Tool results rewrite them into absolute URLs on this server,
 * signed with an HMAC, and `GET /images/*` fetches the file from Norish with
 * the server's API key. Only URLs this server handed out verify, so the route
 * doesn't open the whole library even when MCP auth is off.
 */

const NORISH_API_URL = process.env.NORISH_API_URL || "http://localhost:3000";
const NORISH_API_KEY = process.env.NORISH_API_KEY!;

// A dedicated secret is optional: by default the key is derived from the Norish
// API key, so rotating that also invalidates every image URL handed out.
const SIGNING_KEY =
  process.env.IMAGE_SIGNING_SECRET ||
  createHmac("sha256", NORISH_API_KEY).update("norish-mcp:image-urls").digest("hex");

/** Recipe images and step images: `/recipes/<uuid>/<file>` or `/recipes/<uuid>/steps/<file>`. */
const IMAGE_PATH = /^\/recipes\/[0-9a-f-]{36}\/(?:steps\/)?[\w.-]+\.(?:jpe?g|png|webp|avif|gif)$/i;

function sign(path: string): string {
  return createHmac("sha256", SIGNING_KEY).update(path).digest("base64url").slice(0, 32);
}

function verify(path: string, sig: unknown): boolean {
  if (typeof sig !== "string") return false;
  const expected = Buffer.from(sign(path));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The origin clients reach this server on: `PUBLIC_URL` when set, otherwise the
 * request's (forwarded) protocol and host, so it works behind a reverse proxy.
 */
export function publicOrigin(req: Request): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, "");
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(",")[0].trim();
  const proto = first(req.headers["x-forwarded-proto"]) || req.protocol;
  const host = first(req.headers["x-forwarded-host"]) || req.headers.host;
  return `${proto}://${host}`;
}

/** A signed absolute URL for a Norish image path; anything else passes through unchanged. */
export function publicImageUrl(path: string | null | undefined, origin: string): string | null {
  if (!path) return path ?? null;
  if (!IMAGE_PATH.test(path)) return path;
  return `${origin}/images${path}?sig=${sign(path)}`;
}

type Json = unknown;

/**
 * Rewrites image paths anywhere in a Norish response: `image`, `recipeImage`
 * and `thumbnail` fields, at any depth (recipes, their `images[]` and steps).
 */
export function withPublicImages<T extends Json>(value: T, origin: string): T {
  if (Array.isArray(value)) return value.map((v) => withPublicImages(v, origin)) as T;
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] =
      typeof v === "string" && (key === "image" || key === "recipeImage" || key === "thumbnail")
        ? publicImageUrl(v, origin)
        : withPublicImages(v, origin);
  }
  return out as T;
}

/**
 * The reverse of `withPublicImages`, for tool inputs: a client that read a
 * recipe sees signed URLs on this server, and may send them back unchanged when
 * it edits that recipe. Norish stores the bare `/recipes/…` path.
 */
export function withNorishImagePaths<T extends Json>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => withNorishImagePaths(v)) as T;
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] =
      typeof v === "string" && (key === "image" || key === "thumbnail") ? norishImagePath(v) : withNorishImagePaths(v);
  }
  return out as T;
}

export function norishImagePath(value: string): string {
  const match = /^https?:\/\/[^/]+(?:\/[^?#]*)?\/images(\/recipes\/[^?#]+)/.exec(value);
  return match && IMAGE_PATH.test(match[1]) ? match[1] : value;
}

/** `GET /images/recipes/…?sig=…`: verifies the signature and streams the file from Norish. */
export async function serveImage(req: Request, res: Response): Promise<void> {
  const path = req.path.replace(/^\/images/, "");
  if (!IMAGE_PATH.test(path) || !verify(path, req.query.sig)) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  try {
    const upstream = await fetch(`${NORISH_API_URL}${path}`, {
      headers: { "x-api-key": NORISH_API_KEY },
      redirect: "manual",
    });
    if (!upstream.ok || !upstream.body) {
      res.status(upstream.status === 404 ? 404 : 502).json({ error: "Image unavailable" });
      return;
    }
    const type = upstream.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) {
      res.status(502).json({ error: "Image unavailable" });
      return;
    }
    res.setHeader("Content-Type", type);
    const length = upstream.headers.get("content-length");
    if (length) res.setHeader("Content-Length", length);
    // Norish names files by their content, so a signed URL never changes meaning.
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    console.error("Error proxying image:", error);
    res.status(502).json({ error: "Image unavailable" });
  }
}
