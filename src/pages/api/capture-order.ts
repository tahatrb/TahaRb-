
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

interface Env {
  PAYPAL_CLIENT_ID: string;
  PAYPAL_CLIENT_SECRET: string;
  PAYPAL_MODE: string;
}

interface CaptureRequestBody {
  orderID: string;
}

interface PayPalAuthResponse {
  access_token?: string;
}

interface PayPalCaptureResponse {
  id?: string;
  status?: string;
  purchase_units?: Array<{
    payments?: {
      captures?: Array<{
        id?: string;
        status?: string;
        amount?: {
          value?: string;
          currency_code?: string;
        };
      }>;
    };
  }>;
}

function isCaptureRequestBody(
  value: unknown
): value is CaptureRequestBody {
  if (
    typeof value !== "object" ||
    value === null ||
    !("orderID" in value)
  ) {
    return false;
  }

  return (
    typeof value.orderID === "string" &&
    /^[A-Z0-9-]+$/i.test(value.orderID)
  );
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body: unknown = await request.json().catch(() => null);

    if (!isCaptureRequestBody(body)) {
      return Response.json(
        { error: "A valid PayPal order ID is required." },
        { status: 400 }
      );
    }

    const orderID = body.orderID;
    const runtimeEnv = env as unknown as Env;

    const clientId = runtimeEnv.PAYPAL_CLIENT_ID;
    const clientSecret = runtimeEnv.PAYPAL_CLIENT_SECRET;
    const mode = runtimeEnv.PAYPAL_MODE;

    if (!clientId || !clientSecret || mode !== "sandbox") {
      return Response.json(
        { error: "PayPal Sandbox is not configured." },
        { status: 503 }
      );
    }

    const baseUrl = "https://api-m.sandbox.paypal.com";
    const credentials = btoa(`${clientId}:${clientSecret}`);

    // Authenticate with PayPal
    const authResponse = await fetch(
      `${baseUrl}/v1/oauth2/token`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: "grant_type=client_credentials"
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
      console.error("PayPal did not return an access token.");

      return Response.json(
        { error: "PayPal authentication returned an invalid response." },
        { status: 502 }
      );
    }

    // Capture the approved order
    const captureResponse = await fetch(
      `${baseUrl}/v2/checkout/orders/${encodeURIComponent(orderID)}/capture`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authData.access_token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({})
      }
    );

    const captureData =
      await captureResponse.json() as PayPalCaptureResponse;

    if (!captureResponse.ok) {
      console.error("PayPal capture failed:", captureData);

      return Response.json(
        { error: "Payment could not be captured." },
        { status: 502 }
      );
    }

    const capture =
      captureData.purchase_units?.[0]?.payments?.captures?.[0];

    if (
      captureData.status !== "COMPLETED" ||
      capture?.status !== "COMPLETED" ||
      !capture.id
    ) {
      return Response.json(
        { error: "PayPal has not confirmed a completed payment." },
        { status: 402 }
      );
    }

    return Response.json({
      status: "COMPLETED",
      orderID: captureData.id,
      captureID: capture.id,
      amount: capture.amount?.value,
      currency: capture.amount?.currency_code
    });

  } catch (error) {
    console.error("PayPal capture-order error:", error);

    return Response.json(
      { error: "Something went wrong while capturing the payment." },
      { status: 500 }
    );
  }
};
