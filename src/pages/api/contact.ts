
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { Resend } from "resend";

export const prerender = false;

// ==========================================
// 1. APPROVED SERVICE PACKAGES
// ==========================================

const allowedPackages: Record<
  string,
  {
    service: string;
    name: string;
    price: number;
  }
> = {
  "website-basic": {
    service: "Website Building & Transformation",
    name: "Basic",
    price: 250,
  },
  "website-standard": {
    service: "Website Building & Transformation",
    name: "Standard",
    price: 600,
  },
  "website-premium": {
    service: "Website Building & Transformation",
    name: "Premium",
    price: 1500,
  },
  "seo-basic": {
    service: "SEO Growth",
    name: "Basic",
    price: 150,
  },
  "seo-standard": {
    service: "SEO Growth",
    name: "Standard",
    price: 350,
  },
  "seo-premium": {
    service: "SEO Growth",
    name: "Premium",
    price: 750,
  },
  "digital-basic": {
    service: "Digital Business Presence",
    name: "Basic",
    price: 75,
  },
  "digital-standard": {
    service: "Digital Business Presence",
    name: "Standard",
    price: 150,
  },
  "digital-premium": {
    service: "Digital Business Presence",
    name: "Premium",
    price: 250,
  },
};

// ==========================================
// 2. JSON RESPONSE HELPER
// ==========================================

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });

// ==========================================
// 3. CONTACT API
// ==========================================

export const POST: APIRoute = async ({ request }) => {
  try {
    // Validate content type
    if (
      !request.headers
        .get("content-type")
        ?.includes("application/json")
    ) {
      return json(
        {
          success: false,
          message: "Invalid content type.",
        },
        415
      );
    }

    // Validate request origin
    const origin = request.headers.get("origin");

const allowedOrigins = new Set([
  "https://taharb.com",
  "https://www.taharb.com",
]);

if (import.meta.env.DEV) {
  allowedOrigins.add("http://localhost:4321");
  allowedOrigins.add("http://127.0.0.1:4321");
}

if (origin) {
  try {
    if (!allowedOrigins.has(new URL(origin).origin)) {
      return json(
        { error: "Invalid request origin." },
        403
      );
    }
  } catch {
    return json(
      { error: "Invalid request origin." },
      403
    );
  }
}

    // Parse request body
    const body = (await request.json()) as Record<
      string,
      unknown
    >;

    // Extract customer information
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim();
    const phone = String(body.phone ?? "").trim();
    const business = String(body.business ?? "").trim();
    const packageId = String(body.package ?? "").trim();
    const project = String(body.project ?? "").trim();
    const website = String(body.website ?? "").trim();

    // Validate required fields
    if (!name || !email || !phone || !packageId || !project) {
  return json(
    {
      success: false,
      message: "Please complete all required fields.",
    },
    400
  );
}

    // Validate field lengths
    if (
      name.length > 100 ||
      email.length > 254 ||
      business.length > 150 ||
      project.length > 5000 ||
      website.length > 300
    ) {
      return json(
        {
          success: false,
          message: "One or more fields are too long.",
        },
        400
      );
    }

    // Validate email address
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(
        {
          success: false,
          message: "Please enter a valid email address.",
        },
        400
      );
    }
// Validate international phone number (E.164 format)
if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
  return json(
    {
      success: false,
      message: "Please enter a valid international phone number.",
    },
    400
  );
}
    // Validate selected package
    const selectedPackage = allowedPackages[packageId];

    if (!selectedPackage) {
      return json(
        {
          success: false,
          message: "Please select a valid package.",
        },
        400
      );
    }

    // ==========================================
    // 4. CLOUDFLARE ENVIRONMENT
    // ==========================================

    const runtimeEnv = env as unknown as {
      RESEND_API_KEY?: string;
    };

    if (!runtimeEnv.RESEND_API_KEY) {
      console.error("RESEND_API_KEY is missing.");

      return json(
        {
          success: false,
          message: "Email service is not configured.",
        },
        500
      );
    }

    // Initialize Resend
    const resend = new Resend(runtimeEnv.RESEND_API_KEY);

    // Calculate payment
    const packagePrice = selectedPackage.price;
    const deposit = packagePrice * 0.5;
    const remainingBalance = packagePrice - deposit;

    // ==========================================
    // 5. SEND INQUIRY EMAIL
    // ==========================================

    const { data, error } = await resend.emails.send({
      from: "TahaRb <hello@taharb.com>",

      to: ["medodesign99@gmail.com"],

      replyTo: email,

      subject: `New TahaRb Project Inquiry: ${selectedPackage.service}`,

      text: `
NEW PROJECT INQUIRY
===================

CUSTOMER INFORMATION
Phone: ${phone}
Name: ${name}
Email: ${email}
Business: ${business || "Not provided"}
Website: ${website || "Not provided"}

SERVICE INFORMATION

Service: ${selectedPackage.service}
Package: ${selectedPackage.name}

Package Price: $${packagePrice} USD

PAYMENT STRUCTURE

Initial Deposit (50%): $${deposit} USD
Remaining Balance (50%): $${remainingBalance} USD

PROJECT DETAILS

${project}

===================
TahaRb
https://taharb.com
hello@taharb.com
      `,
    });

    // ==========================================
    // 6. HANDLE RESEND RESPONSE
    // ==========================================

    if (error) {
      console.error("Resend error:", error);

      return json(
        {
          success: false,
          message:
            "We couldn't send your inquiry. Please try again.",
        },
        502
      );
    }

    console.log("Inquiry email sent successfully:", data?.id);

    return json({
      success: true,
      message:
        "Your project inquiry has been submitted successfully.",
    });

  } catch (error) {
    console.error("Contact API error:", error);

    return json(
      {
        success: false,
        message: "Something went wrong. Please try again.",
      },
      500
    );
  }
};
