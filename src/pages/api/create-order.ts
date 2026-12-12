
import { env } from "cloudflare:workers";

export const prerender = false;

interface Env {
  PAYPAL_CLIENT_ID: string;
  PAYPAL_CLIENT_SECRET: string;
  PAYPAL_MODE: string;
}

interface PayPalAuthResponse {
  access_token?: string;
}

interface PayPalOrderResponse {
  id?: string;
  links?: Array<{
    href: string;
    rel: string;
  }>;
}

export async function POST() {
  try {
    // Read Cloudflare environment variables
    const runtimeEnv = env as unknown as Env;

    const clientId = runtimeEnv.PAYPAL_CLIENT_ID;
    const clientSecret = runtimeEnv.PAYPAL_CLIENT_SECRET;
    const mode = runtimeEnv.PAYPAL_MODE;

    if (!clientId || !clientSecret || mode !== "sandbox") {
      return Response.json(
        { error: "PayPal Sandbox is not configured." },
        { status: 503 },
      );
    }

    const baseUrl = "https://api-m.sandbox.paypal.com";

    // Generate PayPal authentication credentials
    const credentials = btoa(`${clientId}:${clientSecret}`);

    // Authenticate with PayPal
    const authResponse = await fetch(
      `${baseUrl}/v1/oauth2/token`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
      },
    );

    if (!authResponse.ok) {
      console.error(
        "PayPal authentication failed:",
        await authResponse.text(),
      );

      return Response.json(
        { error: "Could not authenticate with PayPal." },
        { status: 502 },
      );
    }

    const authData = await authResponse.json() as PayPalAuthResponse;

    if (!authData.access_token) {
      return Response.json(
        { error: "PayPal authentication returned an invalid response." },
        { status: 502 },
      );
    }

    // Create PayPal Sandbox order
    const orderResponse = await fetch(
      `${baseUrl}/v2/checkout/orders`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authData.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          intent: "CAPTURE",

          payment_source: {
            paypal: {
              experience_context: {
                brand_name: "TahaRb",
                user_action: "PAY_NOW",
                return_url: "http://localhost:4321/payment/success",
                cancel_url: "http://localhost:4321/payment/cancel",
              },
            },
          },

          purchase_units: [
            {
              amount: {
                currency_code: "USD",
                value: "10.00",
              },
            },
          ],
        }),
      },
    );

    const orderData = await orderResponse.json() as PayPalOrderResponse;

    if (!orderResponse.ok || !orderData.id) {
      console.error("PayPal order creation failed:", orderData);

      return Response.json(
        { error: "Could not create the PayPal order." },
        { status: 502 },
      );
    }

    // Get the official approval URL from PayPal
    const approvalUrl = orderData.links?.find(
  (link) =>
    link.rel === "payer-action" ||
    link.rel === "approve",
)?.href;

    if (!approvalUrl) {
      console.error("PayPal approval URL missing:", orderData);

      return Response.json(
        { error: "PayPal did not provide an approval URL." },
        { status: 502 },
      );
    }

    // Return order ID and approval URL
    return Response.json({
      id: orderData.id,
      approvalUrl,
    });

  } catch (error) {
    console.error("PayPal create-order error:", error);

    return Response.json(
      { error: "Something went wrong while creating the order." },
      { status: 500 },
    );
  }
}
