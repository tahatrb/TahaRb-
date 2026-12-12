
import { createClient } from "@supabase/supabase-js";

const PRODUCT = {
  name: "Dachshund Field Notes No. 01 Hoodie",
  slug: "dachshund-field-notes-no-01-hoodie",
  description:
    "A dachshund-themed graphic hoodie from the Dachshund Field Notes collection. Printed on a black Unisex College Hoodie. Available in sizes S to 2XL.",
  product_type: "physical",
  price: 25.50,
  currency: "USD",
  status: "draft",
  image_url:
    "https://files.cdn.printful.com/files/dc7/dc7178b40e128b57c2322cd67a27c94a_preview.png",
  fulfillment_provider: "printful",
  printful_sync_product_id: 494433600,
};

const VARIANTS = [
  {
    size: "S",
    price_override: 25.50,
    printful_sync_variant_id: 5644840054,
    printful_catalog_variant_id: 21757,
  },
  {
    size: "M",
    price_override: 25.50,
    printful_sync_variant_id: 5644840055,
    printful_catalog_variant_id: 21761,
  },
  {
    size: "L",
    price_override: 25.50,
    printful_sync_variant_id: 5644840056,
    printful_catalog_variant_id: 21765,
  },
  {
    size: "XL",
    price_override: 25.50,
    printful_sync_variant_id: 5644840057,
    printful_catalog_variant_id: 21769,
  },
  {
    size: "2XL",
    price_override: 28.00,
    printful_sync_variant_id: 5644840058,
    printful_catalog_variant_id: 21773,
  },
].map((variant) => ({
  ...variant,
  color: "Jet Black",
  is_active: true,
  stock_quantity: 0,
}));

async function main() {
  const apply = process.argv.includes("--apply");

  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .dev.vars"
    );
  }

  const supabase = createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  console.log("\nDACHSHUND HOODIE IMPORT");
  console.log("----------------------");
  console.log("Mode:", apply ? "APPLY" : "DRY RUN");
  console.log("Product:", PRODUCT.name);
  console.log("Slug:", PRODUCT.slug);
  console.log("Printful product ID:", PRODUCT.printful_sync_product_id);
  console.log("Variants:", VARIANTS.length);
  console.log("Status:", PRODUCT.status);

  // Check for an existing product with this slug.
  const { data: existingSlug, error: slugError } = await supabase
    .from("products")
    .select("id, name, slug, status")
    .eq("slug", PRODUCT.slug)
    .maybeSingle();

  if (slugError) throw slugError;

  // Also check the Printful sync product ID.
  const { data: existingPrintful, error: printfulError } = await supabase
    .from("products")
    .select("id, name, slug, status")
    .eq("printful_sync_product_id", PRODUCT.printful_sync_product_id)
    .maybeSingle();

  if (printfulError) throw printfulError;

  if (existingSlug || existingPrintful) {
    console.log("\nSTOP: A matching product already exists.");
    console.log(existingSlug ?? existingPrintful);
    console.log("No database changes were made.");
    process.exitCode = 1;
    return;
  }

  console.log("\nNo duplicate product found.");
  console.log("\nVariant preview:");

  for (const variant of VARIANTS) {
    console.log(
      `${variant.size} | ${variant.color} | $${variant.price_override.toFixed(2)} | Catalog ID ${variant.printful_catalog_variant_id}`
    );
  }

  if (!apply) {
    console.log("\nDRY RUN COMPLETE.");
    console.log("No database changes were made.");
    console.log("Review the details before using --apply.");
    return;
  }

  // Insert the product as a draft.
  const { data: insertedProduct, error: productError } = await supabase
    .from("products")
    .insert(PRODUCT)
    .select("id, name, slug, status")
    .single();

  if (productError) throw productError;

  console.log("\nProduct created:", insertedProduct.id);

  // Insert all five variants.
  const variantRows = VARIANTS.map((variant) => ({
    ...variant,
    product_id: insertedProduct.id,
  }));

  const { data: insertedVariants, error: variantError } = await supabase
    .from("product_variants")
    .insert(variantRows)
    .select("id, size, color, price_override");

  if (variantError) {
    console.error("\nVariant insertion failed:", variantError.message);
    console.log("Attempting to remove the incomplete product...");

    const { error: rollbackError } = await supabase
      .from("products")
      .delete()
      .eq("id", insertedProduct.id);

    if (rollbackError) {
      console.error("Rollback failed:", rollbackError.message);
      console.error("Product ID requiring attention:", insertedProduct.id);
    } else {
      console.log("Incomplete product removed.");
    }

    throw variantError;
  }

  console.log("\nIMPORT SUCCESSFUL");
  console.log("Product:", insertedProduct);
  console.log("Variants inserted:", insertedVariants.length);
  console.log("Product remains a DRAFT.");
}

main().catch((error) => {
  console.error("\nIMPORT ERROR:", error.message ?? error);
  process.exitCode = 1;
});
