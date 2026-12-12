
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { getSupabaseAdmin } from "../../../lib/server/supabase-admin";

export const prerender = false;

interface Env {
  PAYPAL_CLIENT_ID: string;
  PAYPAL_CLIENT_SECRET: string;
  PAYPAL_MODE: string;
}

type CaptureRequestBody = {
  orderID: string;
};

type PayPalAuthResponse = {
  access_token?: string;
};

type PayPalCapture = {
  id?: string;
  status?: string;
  amount?: {
    value?: string;
    currency_code?: string;
  };
};

type PayPalOrderResponse = {
  id?: string;
  status?: string;
  purchase_units?: {
    custom_id?: string;
    invoice_id?: string;
    amount?: {
      value?: string;
      currency_code?: string;
    };
    payments?: {
      captures?: PayPalCapture[];
    };
  }[];
};

type OrderRow = {
  id: string;
  order_number: number | string;
  status: string;
  subtotal: number | string;
  shipping_amount: number | string;
  total: number | string;
  currency: string;
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
};

const toCents = (value: unknown): number | null => {
  const number =
    typeof value === "number" || typeof value === "string"
      ? Number(value)
      : NaN;

  if (!Number.isFinite(number) || number < 0) {
    return null;
  }

  return Math.round(number * 100);
};

const money = (cents: number): string =>
  (cents / 100).toFixed(2);

function isCaptureRequestBody(
  value: unknown
): value is CaptureRequestBody {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const body = value as Record<string, unknown>;

  return (
    typeof body.orderID === "string" &&
    body.orderID.length >= 10 &&
    body.orderID.length <= 128 &&
    /^[A-Z0-9-]+$/i.test(body.orderID)
  );
}

export const POST: APIRoute = async ({ request }) => {
  try {
    // Only accept requests originating from this website.
    const origin = request.headers.get("origin");

    if (origin && origin !== new URL(request.url).origin) {
      return Response.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const body: unknown = await request.json().catch(() => null);

    if (!isCaptureRequestBody(body)) {
      return Response.json(
        { error: "A valid PayPal order ID is required." },
        { status: 400 }
      );
    }

    const orderID = body.orderID;

    const runtimeEnv = env as unknown as Env;

    const paypalMode = runtimeEnv.PAYPAL_MODE?.trim().toLowerCase();
    const baseUrl =
      paypalMode === "live"
        ? "https://api-m.paypal.com"
        : paypalMode === "sandbox"
          ? "https://api-m.sandbox.paypal.com"
          : null;

    if (
      !baseUrl ||
      !runtimeEnv.PAYPAL_CLIENT_ID ||
      !runtimeEnv.PAYPAL_CLIENT_SECRET
    ) {
      return Response.json(
        {
          error:
            "PayPal is not configured. Set PAYPAL_MODE to sandbox or live and provide matching credentials.",
        },
        { status: 503 }
      );
    }

    const supabase = getSupabaseAdmin();

    // Find the exact pending order linked to this PayPal order.
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(
        "id, order_number, status, subtotal, shipping_amount, total, currency, paypal_order_id, paypal_capture_id"
      )
      .eq("paypal_order_id", orderID)
      .maybeSingle();

    if (orderError) {
      console.error("Could not retrieve checkout order:", orderError);

      return Response.json(
        { error: "Could not verify your order." },
        { status: 500 }
      );
    }

    if (!order) {
      return Response.json(
        { error: "No matching order was found." },
        { status: 404 }
      );
    }

    const dbOrder = order as OrderRow;

    // Make repeated requests safe after a successful payment.
    if (dbOrder.status === "paid" && dbOrder.paypal_capture_id) {
      return Response.json({
        success: true,
        status: "COMPLETED",
        orderNumber: String(dbOrder.order_number),
        captureID: dbOrder.paypal_capture_id,
        total: String(dbOrder.total),
        currency: dbOrder.currency,
      });
    }

    if (dbOrder.status !== "pending") {
      return Response.json(
        { error: "This order is not awaiting payment." },
        { status: 409 }
      );
    }

    // Verify the stored financial values.
    const subtotalCents = toCents(dbOrder.subtotal);
    const shippingCents = toCents(dbOrder.shipping_amount);
    const totalCents = toCents(dbOrder.total);

    if (
      dbOrder.currency !== "USD" ||
      subtotalCents === null ||
      shippingCents === null ||
      totalCents === null ||
      subtotalCents + shippingCents !== totalCents
    ) {
      console.error("Order financial integrity check failed:", dbOrder.id);

      return Response.json(
        { error: "The order totals could not be verified." },
        { status: 409 }
      );
    }

    // Authenticate with PayPal.
    

    const credentials = btoa(
      `${runtimeEnv.PAYPAL_CLIENT_ID}:${runtimeEnv.PAYPAL_CLIENT_SECRET}`
    );

    const authResponse = await fetch(
      `${baseUrl}/v1/oauth2/token`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      }
    );

    if (!authResponse.ok) {
      console.error(
        "PayPal authentication failed:",
        await authResponse.text()
      );

      return Response.json(
        { error: "Could not authenticate with PayPal." },
        { status: 502 }
      );
    }

    const authData =
      await authResponse.json() as PayPalAuthResponse;

    if (!authData.access_token) {
      return Response.json(
        { error: "PayPal authentication returned an invalid response." },
        { status: 502 }
      );
    }

    const paypalHeaders = {
      Authorization: `Bearer ${authData.access_token}`,
      "Content-Type": "application/json",
    };

    // Retrieve the PayPal order before attempting capture.
    const detailsResponse = await fetch(
      `${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderID)}`,
      {
        method: "GET",
        headers: paypalHeaders,
      }
    );

    if (!detailsResponse.ok) {
      console.error(
        "Could not retrieve PayPal order:",
        await detailsResponse.text()
      );

      return Response.json(
        { error: "Could not verify your PayPal order." },
        { status: 502 }
      );
    }

    const paypalOrder =
      await detailsResponse.json() as PayPalOrderResponse;

    const purchaseUnit =
      paypalOrder.purchase_units?.length === 1
        ? paypalOrder.purchase_units[0]
        : undefined;

    // Verify that this PayPal order belongs to this exact database order.
    if (
      paypalOrder.id !== orderID ||
      !purchaseUnit ||
      purchaseUnit.custom_id !== dbOrder.id ||
      purchaseUnit.invoice_id !== String(dbOrder.order_number) ||
      purchaseUnit.amount?.currency_code !== "USD" ||
      toCents(purchaseUnit.amount?.value) !== totalCents
    ) {
      console.error(
        "PayPal order verification failed:",
        { orderID, databaseOrderID: dbOrder.id }
      );

      return Response.json(
        { error: "PayPal order details do not match your order." },
        { status: 409 }
      );
    }

    let finalPayPalOrder: PayPalOrderResponse;

    // Recover safely if PayPal completed the payment but the database
    // update did not finish during an earlier request.
    if (paypalOrder.status === "COMPLETED") {
      finalPayPalOrder = paypalOrder;
    } else if (paypalOrder.status === "APPROVED") {
      // Capture the approved payment.
      const captureResponse = await fetch(
        `${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
        {
          method: "POST",
          headers: {
            ...paypalHeaders,
            "PayPal-Request-Id": dbOrder.id,
          },
          body: JSON.stringify({}),
        }
      );

      const captureData =
        await captureResponse.json() as PayPalOrderResponse;

      if (!captureResponse.ok) {
        console.error("PayPal capture failed:", captureData);

        return Response.json(
          { error: "Payment could not be captured. Please try again." },
          { status: 502 }
        );
      }

      finalPayPalOrder = captureData;
    } else {
      return Response.json(
        { error: "Your PayPal order has not been approved." },
        { status: 409 }
      );
    }

    // Verify the actual captured payment.
    const finalUnit = finalPayPalOrder.purchase_units?.[0];

    const capture = finalUnit?.payments?.captures?.find(
      (item) => item.status === "COMPLETED"
    );

    if (
      finalPayPalOrder.status !== "COMPLETED" ||
      !capture?.id ||
      capture.status !== "COMPLETED" ||
      capture.amount?.currency_code !== "USD" ||
      toCents(capture.amount?.value) !== totalCents
    ) {
      console.error(
        "PayPal capture verification failed:",
        finalPayPalOrder
      );

      return Response.json(
        { error: "PayPal has not confirmed the correct completed payment." },
        { status: 402 }
      );
    }

    // Mark the order as paid only after all PayPal checks pass.
    const paidAt = new Date().toISOString();

    const { data: updatedOrder, error: updateError } = await supabase
      .from("orders")
      .update({
        status: "paid",
        paypal_capture_id: capture.id,
        paid_at: paidAt,
        updated_at: paidAt,
      })
      .eq("id", dbOrder.id)
      .eq("paypal_order_id", orderID)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (updateError || !updatedOrder) {
      // Check whether another simultaneous request completed the update.
      const { data: latestOrder, error: latestError } = await supabase
        .from("orders")
        .select("status, paypal_capture_id")
        .eq("id", dbOrder.id)
        .maybeSingle();

      if (
        latestError ||
        latestOrder?.status !== "paid" ||
        latestOrder?.paypal_capture_id !== capture.id
      ) {
        console.error(
          "Could not mark order as paid:",
          updateError || latestError
        );

        return Response.json(
          { error: "Payment was captured, but order confirmation needs attention." },
          { status: 500 }
        );
      }
    }

    return Response.json({
      success: true,
      status: "COMPLETED",
      orderNumber: String(dbOrder.order_number),
      captureID: capture.id,
      total: money(totalCents),
      currency: "USD",
    });

  } catch (error) {
    console.error("Cart payment capture error:", error);

    return Response.json(
      { error: "Something went wrong while confirming your payment." },
      { status: 500 }
    );
  }
};
