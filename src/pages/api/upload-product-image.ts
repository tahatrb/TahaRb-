
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import { createSupabaseServerClient } from "../../lib/server/supabase-server";
import { getSupabaseAdmin } from "../../lib/server/supabase-admin";

export const prerender = false;

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

function jsonResponse(
  data: Record<string, unknown>,
  status = 200
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

export const POST: APIRoute = async ({
  request,
  cookies,
}) => {
  try {
    // 1. Check Supabase public credentials
    const runtimeEnv = env as unknown as {
      PUBLIC_SUPABASE_URL?: string;
      PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
    };

    const supabaseUrl =
      runtimeEnv.PUBLIC_SUPABASE_URL ||
      import.meta.env.PUBLIC_SUPABASE_URL;

    const supabaseKey =
      runtimeEnv.PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return jsonResponse(
        { error: "Supabase configuration is missing." },
        500
      );
    }

    // 2. Authenticate the current user
    const supabase = createSupabaseServerClient(
      supabaseUrl,
      supabaseKey,
      cookies,
      request
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonResponse(
        { error: "Authentication required." },
        401
      );
    }

    // 3. Verify administrator role
    const { data: userRole, error: roleError } =
      await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

    if (roleError) {
      return jsonResponse(
        { error: "Could not verify administrator permissions." },
        500
      );
    }

    if (userRole?.role !== "admin") {
      return jsonResponse(
        { error: "Administrator access required." },
        403
      );
    }

    // 4. Read uploaded form data
    const formData = await request.formData();

    const file = formData.get("file");
    const productId = formData.get("productId");
    const variantId = formData.get("variantId");
    const altText = formData.get("altText");

    if (!(file instanceof File)) {
      return jsonResponse(
        { error: "Please select an image file." },
        400
      );
    }

    if (
      typeof productId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)
    ) {
      return jsonResponse(
        { error: "A valid product ID is required." },
        400
      );
    }

    if (
      typeof variantId === "string" &&
      variantId.trim() &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(variantId)
    ) {
      return jsonResponse(
        { error: "Invalid product variant ID." },
        400
      );
    }

    // 5. Validate image
    if (!ALLOWED_TYPES.includes(file.type)) {
      return jsonResponse(
        { error: "Only JPG, PNG and WebP images are allowed." },
        400
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return jsonResponse(
        { error: "Image size must be between 1 byte and 5 MB." },
        400
      );
    }

    // 6. Connect using private server credentials
    const admin = getSupabaseAdmin();

    // 7. Verify product exists
    const { data: product, error: productError } =
      await admin
        .from("products")
        .select("id")
        .eq("id", productId)
        .maybeSingle();

    if (productError || !product) {
      return jsonResponse(
        { error: "Product not found." },
        404
      );
    }

    // 8. Verify variant belongs to this product
    const selectedVariant =
      typeof variantId === "string" && variantId.trim()
        ? variantId.trim()
        : null;

    if (selectedVariant) {
      const { data: variant, error: variantError } =
        await admin
          .from("product_variants")
          .select("id")
          .eq("id", selectedVariant)
          .eq("product_id", productId)
          .maybeSingle();

      if (variantError || !variant) {
        return jsonResponse(
          { error: "Product variant not found." },
          400
        );
      }
    }

    // 9. Generate a safe storage path
    const extension =
      file.type === "image/jpeg"
        ? "jpg"
        : file.type === "image/png"
          ? "png"
          : "webp";

    const storagePath =
      `${productId}/${crypto.randomUUID()}.${extension}`;

    // 10. Upload image to Supabase Storage
    const { error: uploadError } = await admin.storage
      .from("product-images")
      .upload(storagePath, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      return jsonResponse(
        { error: "Image upload failed: " + uploadError.message },
        500
      );
    }

    // 11. Save image metadata in database
    const { data: imageRecord, error: databaseError } =
      await admin
        .from("product_images")
        .insert({
          product_id: productId,
          variant_id: selectedVariant,
          storage_path: storagePath,
          alt_text:
            typeof altText === "string"
              ? altText.trim().slice(0, 250)
              : null,
          is_primary: false,
        })
        .select()
        .single();

    // 12. Remove uploaded file if database insertion fails
    if (databaseError) {
      await admin.storage
        .from("product-images")
        .remove([storagePath]);

      return jsonResponse(
        { error: "Could not save image information." },
        500
      );
    }

    // 13. Return successful upload
    const { data: publicUrlData } = admin.storage
      .from("product-images")
      .getPublicUrl(storagePath);

    return jsonResponse({
      success: true,
      message: "Product image uploaded successfully.",
      image: imageRecord,
      publicUrl: publicUrlData.publicUrl,
    });

  } catch (error) {
    console.error("Product image upload error:", error);

    return jsonResponse(
      { error: "An unexpected server error occurred." },
      500
    );
  }
};
