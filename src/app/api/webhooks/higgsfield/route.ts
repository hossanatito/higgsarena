import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { webhookEvent } from "@/lib/db/schema";
import { webhookSecrets } from "@/lib/credentials";
import { extractOutputs } from "@/lib/higgsfield/outputs";
import { verifyWebhook } from "@/lib/higgsfield/webhook";
import { finalizeGeneration } from "@/lib/generations/service";
import { getOrg } from "@/lib/org";

export const dynamic = "force-dynamic";

const MAX_BODY = 1_000_000;

/** Read at most `limit` bytes; null when the body is larger (never buffers more than that). */
async function readCapped(req: Request, limit: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Higgsfield webhook receiver (Standard Webhooks).
 * - signature checked on the raw body against every configured secret
 * - deliveries signed more than 5 minutes ago are rejected (replays)
 * - deduplicated on webhook-id; a valid duplicate is acknowledged and ignored
 * - answers within Higgsfield's 10 s window: the job is recorded first and
 *   alerts, emails and mirroring run after the response
 * - if recording fails, the event is un-marked and a 500 asks Higgsfield to
 *   retry (4xx is never retried, so it is used only for bad deliveries)
 * Polling stays on as a fallback, so a rejected delivery never loses a job.
 */
export async function POST(req: Request) {
  // Cheap rejections first: no database work for unsigned junk.
  if (!req.headers.get("webhook-id") || !req.headers.get("webhook-timestamp") || !req.headers.get("webhook-signature")) return new Response(null, { status: 400 });
  const raw = await readCapped(req, MAX_BODY);
  if (raw === null) return new Response(null, { status: 413 });
  const org = await getOrg();
  const result = verifyWebhook(
    raw,
    {
      "webhook-id": req.headers.get("webhook-id") ?? "",
      "webhook-timestamp": req.headers.get("webhook-timestamp") ?? "",
      "webhook-signature": req.headers.get("webhook-signature") ?? "",
    },
    await webhookSecrets(org.id),
  );
  if (!result.ok) {
    console.warn(`[webhook] rejected: ${result.reason}`);
    return new Response(null, { status: 400 });
  }
  const { envelope } = result;
  const inserted = await db.insert(webhookEvent).values({ id: result.id, requestId: envelope.request_id }).onConflictDoNothing().returning();
  if (!inserted.length) return Response.json({ ok: true, duplicate: true });

  try {
    await finalizeGeneration(envelope.request_id, {
      status: envelope.status,
      outputs: extractOutputs(envelope.payload ?? null),
      error: envelope.error ?? undefined,
      expiresAt: envelope.expires_at ? new Date(envelope.expires_at) : undefined,
    });
  } catch (e) {
    await db.delete(webhookEvent).where(eq(webhookEvent.id, result.id)).catch(() => undefined);
    console.error(`[webhook] ${result.id} could not be recorded; Higgsfield will retry`, e);
    return new Response(null, { status: 500 });
  }
  return Response.json({ ok: true });
}
