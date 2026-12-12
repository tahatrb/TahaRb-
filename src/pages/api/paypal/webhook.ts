
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";

type JsonRecord = Record<string, unknown>;

interface PayPalEnv {
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_MODE?: string;
  PAYPAL_WEBHOOK_ID?: string;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getString(value: unknown): string | null {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : null;
}

function parseCents(value: unknown): number | null {
  const text =
    typeof value === "number"
      ? value.toFixed(2)
      : typeof value === "string"
        ? value
        : "";

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);

  if (!match) return null;

  const cents =
    Number(match[1]) * 100 +
    Number((match[2] ?? "").padEnd(2, "0"));

  return Number.isSafeInteger(cents) ? cents : null;
}

function jsonResponse(
  body: JsonRecord,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function getPayPalAccessToken(
  baseUrl: string,
  clientId: string,
  clientSecret: string
): Promise<string> {
  const response = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  const result: unknown = await response.json().catch(() => null);
  const data = isRecord(result) ? result : {};
  const token = getString(data.access_token);

  if (!response.ok || !token) {
    throw new Error("PayPal authentication failed.");
  }

  return token;
}

export const POST: APIRoute = async ({ request }) => {
  const paypalEnv = env as unknown as PayPalEnv;

  const paypalMode = paypalEnv.PAYPAL_MODE?.trim().toLowerCase();
  const baseUrl =
    paypalMode === "live"
      ? "https://api-m.paypal.com"
      : paypalMode === "sandbox"
        ? "https://api-m.sandbox.paypal.com"
        : null;

  if (!baseUrl) {
    return jsonResponse(
      { error: "PayPal mode must be configured as sandbox or live." },
      503
    );
  }

  const clientId = paypalEnv.PAYPAL_CLIENT_ID;
  const clientSecret = paypalEnv.PAYPAL_CLIENT_SECRET;
  const webhookId = paypalEnv.PAYPAL_WEBHOOK_ID;

  if (!clientId || !clientSecret || !webhookId) {
    return jsonResponse(
      { error: "PayPal webhook configuration is incomplete." },
      500
    );
  }

  let rawBody: string;

  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse({ error: "Could not read request body." }, 400);
  }

  if (!rawBody || rawBody.length > 1_000_000) {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }

  let event: JsonRecord;

  try {
    const parsed: unknown = JSON.parse(rawBody);

    if (!isRecord(parsed)) {
      return jsonResponse({ error: "Invalid PayPal event." }, 400);
    }

    event = parsed;
  } catch {
    return jsonResponse({ error: "Invalid JSON." }, 400);
  }

  const eventId = getString(event.id);
  const eventType = getString(event.event_type);

  if (!eventId || !eventType) {
    return jsonResponse({ error: "Missing PayPal event information." }, 400);
  }

  // PayPal signature headers.
  const authAlgo = request.headers.get("paypal-auth-algo");
  const certUrl = request.headers.get("paypal-cert-url");
  const transmissionId = request.headers.get("paypal-transmission-id");
  const transmissionSig = request.headers.get("paypal-transmission-sig");
  const transmissionTime = request.headers.get("paypal-transmission-time");

  if (
    !authAlgo ||
    !certUrl ||
    !transmissionId ||
    !transmissionSig ||
    !transmissionTime
  ) {
    return jsonResponse(
      { error: "Missing PayPal signature headers." },
      400
    );
  }

  

  let supabase: ReturnType<typeof getSupabaseAdmin> | null = null;
  let eventRowId: string | null = null;

  try {
    // 1. Authenticate with PayPal.
    const accessToken = await getPayPalAccessToken(
      baseUrl,
      clientId,
      clientSecret
    );

    // 2. Verify the webhook signature with PayPal.
    const verificationResponse = await fetch(
      `${baseUrl}/v1/notifications/verify-webhook-signature`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          auth_algo: authAlgo,
          cert_url: certUrl,
          transmission_id: transmissionId,
          transmission_sig: transmissionSig,
          transmission_time: transmissionTime,
          webhook_id: webhookId,
          webhook_event: event,
        }),
      }
    );

    const verificationResult: unknown =
      await verificationResponse.json().catch(() => null);

    const verification = isRecord(verificationResult)
      ? verificationResult
      : {};

    if (!verificationResponse.ok) {
      throw new Error("PayPal signature verification request failed.");
    }

    if (verification.verification_status !== "SUCCESS") {
      return jsonResponse({ error: "Invalid PayPal signature." }, 400);
    }

    // Only verified events reach the database.
    supabase = getSupabaseAdmin();

    const resource = isRecord(event.resource) ? event.resource : {};
    const supplementary = isRecord(resource.supplementary_data)
      ? resource.supplementary_data
      : {};
    const relatedIds = isRecord(supplementary.related_ids)
      ? supplementary.related_ids
      : {};

    const resourceId = getString(resource.id);
    const paypalOrderId = getString(relatedIds.order_id);

    const now = new Date().toISOString();

    // 3. Register the event and protect against duplicate deliveries.
    const { data: insertedEvent, error: insertError } = await supabase
      .from("paypal_webhook_events")
      .insert({
        paypal_event_id: eventId,
        event_type: eventType,
        resource_id: resourceId,
        paypal_order_id: paypalOrderId,
        status: "processing",
        attempts: 1,
      })
      .select("id")
      .single();

    if (!insertError && insertedEvent) {
      eventRowId = insertedEvent.id;
    } else if (insertError?.code === "23505") {
      const { data: existingEvent, error: lookupError } = await supabase
        .from("paypal_webhook_events")
        .select("id, status, attempts")
        .eq("paypal_event_id", eventId)
        .maybeSingle();

      if (lookupError || !existingEvent) {
        throw new Error("Could not retrieve existing webhook event.");
      }

      if (
        existingEvent.status === "processed" ||
        existingEvent.status === "ignored"
      ) {
        return jsonResponse({ received: true, duplicate: true });
      }

      const { data: claimedEvent, error: claimError } = await supabase
        .from("paypal_webhook_events")
        .update({
          status: "processing",
          attempts: Number(existingEvent.attempts ?? 0) + 1,
          last_error: null,
          updated_at: now,
        })
        .eq("id", existingEvent.id)
        .in("status", ["received", "failed", "processing"])
        .select("id")
        .maybeSingle();

      if (claimError || !claimedEvent) {
        throw new Error("Could not resume webhook event processing.");
      }

      eventRowId = claimedEvent.id;
    } else {
      throw new Error("Could not save PayPal webhook event.");
    }

    // 4. Ignore unrelated event types.
    if (eventType !== "PAYMENT.CAPTURE.COMPLETED") {
      const { error } = await supabase
        .from("paypal_webhook_events")
        .update({
          status: "ignored",
          processed_at: now,
          updated_at: now,
          last_error: null,
        })
        .eq("id", eventRowId);

      if (error) throw new Error("Could not record ignored event.");

      return jsonResponse({ received: true, ignored: true });
    }

    // 5. Extract the completed capture information.
    const captureId = resourceId;
    const amount = isRecord(resource.amount) ? resource.amount : {};
    const amountValue = getString(amount.value);
    const currency = getString(amount.currency_code);

    if (
      !captureId ||
      !paypalOrderId ||
      !amountValue ||
      currency !== "USD" ||
      getString(resource.status) !== "COMPLETED"
    ) {
      throw new Error("Incomplete or invalid capture information.");
    }

    const capturedCents = parseCents(amountValue);

    if (capturedCents === null) {
      throw new Error("Invalid PayPal capture amount.");
    }

    // 6. Find the exact order linked to this PayPal order.
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(
        "id, order_number, status, total, currency, paypal_order_id, paypal_capture_id"
      )
      .eq("paypal_order_id", paypalOrderId)
      .maybeSingle();

    if (orderError) {
      throw new Error("Could not retrieve store order.");
    }

    if (!order) {
      throw new Error("No matching store order was found.");
    }

    // 7. Verify currency and amount against our database.
    const expectedCents = parseCents(order.total);

    if (
      order.currency !== "USD" ||
      expectedCents === null ||
      expectedCents !== capturedCents
    ) {
      throw new Error("PayPal capture does not match the store order.");
    }

    if (
      order.paypal_capture_id &&
      order.paypal_capture_id !== captureId
    ) {
      throw new Error("Order is linked to a different capture.");
    }

    const alreadyPaidStatuses = ["paid", "processing", "completed"];

    if (
      order.status !== "pending" &&
      !alreadyPaidStatuses.includes(order.status)
    ) {
      throw new Error("Order is not eligible for payment confirmation.");
    }

    if (
      order.status !== "pending" &&
      order.paypal_capture_id !== captureId
    ) {
      throw new Error("Existing paid order has a different capture ID.");
    }

    // 8. Check payment records for conflicting IDs.
    const { data: existingPayment, error: paymentLookupError } =
      await supabase
        .from("payments")
        .select("id, order_id, provider_capture_id")
        .eq("provider_order_id", paypalOrderId)
        .maybeSingle();

    if (paymentLookupError) {
      throw new Error("Could not retrieve existing payment.");
    }

    if (
      existingPayment &&
      (
        existingPayment.order_id !== order.id ||
        (
          existingPayment.provider_capture_id &&
          existingPayment.provider_capture_id !== captureId
        )
      )
    ) {
      throw new Error("Conflicting payment record detected.");
    }

    const { data: capturePayment, error: captureLookupError } =
      await supabase
        .from("payments")
        .select("id, order_id, provider_order_id")
        .eq("provider_capture_id", captureId)
        .maybeSingle();

    if (captureLookupError) {
      throw new Error("Could not verify capture record.");
    }

    if (
      capturePayment &&
      (
        capturePayment.order_id !== order.id ||
        capturePayment.provider_order_id !== paypalOrderId
      )
    ) {
      throw new Error("Capture ID is already linked to another payment.");
    }

    // 9. Save the verified PayPal payment.
    const { error: paymentSaveError } = await supabase
      .from("payments")
      .upsert(
        {
          order_id: order.id,
          provider: "paypal",
          provider_order_id: paypalOrderId,
          provider_capture_id: captureId,
          amount: amountValue,
          currency: "USD",
          status: "completed",
          completed_at: now,
          provider_response: {
            webhook_event_id: eventId,
            webhook_event_type: eventType,
            capture: resource,
          },
        },
        { onConflict: "provider_order_id" }
      );

    if (paymentSaveError) {
      throw new Error("Could not save payment record.");
    }

    // 10. Mark the order as paid, without overwriting later statuses.
    if (order.status === "pending") {
      const { data: updatedOrder, error: updateOrderError } =
        await supabase
          .from("orders")
          .update({
            status: "paid",
            paypal_capture_id: captureId,
            paid_at: now,
            updated_at: now,
          })
          .eq("id", order.id)
          .eq("status", "pending")
          .eq("paypal_order_id", paypalOrderId)
          .select("id")
          .maybeSingle();

      if (updateOrderError) {
        throw new Error("Could not update order payment status.");
      }

      // Another request may have completed the same payment first.
      if (!updatedOrder) {
        const { data: latestOrder, error: latestOrderError } =
          await supabase
            .from("orders")
            .select("status, paypal_capture_id")
            .eq("id", order.id)
            .maybeSingle();

        if (
          latestOrderError ||
          !latestOrder ||
          !alreadyPaidStatuses.includes(latestOrder.status) ||
          latestOrder.paypal_capture_id !== captureId
        ) {
          throw new Error("Could not confirm final order status.");
        }
      }
    }

    // 11. Mark the webhook event as successfully processed.
    const { error: eventUpdateError } = await supabase
      .from("paypal_webhook_events")
      .update({
        status: "processed",
        processed_at: now,
        updated_at: now,
        last_error: null,
      })
      .eq("id", eventRowId);

    if (eventUpdateError) {
      throw new Error("Could not finalize webhook event.");
    }

    return jsonResponse({
      received: true,
      processed: true,
      order_number: order.order_number,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown webhook error.";

    // Keep failed events available for safe retries and investigation.
    if (supabase && eventRowId) {
      try {
        await supabase
          .from("paypal_webhook_events")
          .update({
            status: "failed",
            last_error: message.slice(0, 1000),
            updated_at: new Date().toISOString(),
          })
          .eq("id", eventRowId);
      } catch {
        // Preserve the original error response.
      }
    }

    console.error("PayPal webhook processing failed:", message);

    return jsonResponse(
      { error: "Webhook processing failed. PayPal may retry this event." },
      500
    );
  }
};
