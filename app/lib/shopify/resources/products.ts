/**
 * Product-specific GraphQL queries, mutations, and field mappers.
 *
 * Supports full metafield export/import using "Metafield: namespace.key" columns.
 * Designed for store-to-store sync and metafield management workflows.
 */

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const PRODUCTS_QUERY = `#graphql
  query Products($first: Int!, $after: String, $query: String) {
    products(first: $first, after: $after, query: $query) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          id
          title
          handle
          descriptionHtml
          vendor
          productType
          status
          tags
          templateSuffix
          seo {
            title
            description
          }
          options {
            name
            values
          }
          variants(first: 100) {
            edges {
              node {
                id
                title
                sku
                barcode
                price
                compareAtPrice
                inventoryQuantity
                inventoryPolicy
                inventoryItem {
                  measurement {
                    weight {
                      value
                      unit
                    }
                  }
                  requiresShipping
                  unitCost {
                    amount
                  }
                }
                taxable
                taxCode
                selectedOptions {
                  name
                  value
                }
                image {
                  url
                  altText
                }
                metafields(first: 50) {
                  edges {
                    node {
                      namespace
                      key
                      value
                      type
                    }
                  }
                }
              }
            }
          }
          images(first: 50) {
            edges {
              node {
                url
                altText
              }
            }
          }
          metafields(first: 50) {
            edges {
              node {
                namespace
                key
                value
                type
              }
            }
          }
        }
      }
    }
  }
`;

export const PRODUCT_BY_HANDLE_QUERY = `#graphql
  query ProductByHandle($query: String!) {
    products(first: 1, query: $query) {
      edges {
        node {
          id
          handle
          variants(first: 100) {
            edges {
              node {
                id
                sku
                selectedOptions {
                  name
                  value
                }
              }
            }
          }
        }
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const PRODUCT_CREATE_MUTATION = `#graphql
  mutation ProductCreate($input: ProductInput!, $media: [CreateMediaInput!]) {
    productCreate(input: $input, media: $media) {
      product {
        id
        title
        handle
        variants(first: 100) {
          edges {
            node {
              id
              title
              sku
            }
          }
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const PRODUCT_UPDATE_MUTATION = `#graphql
  mutation ProductUpdate($input: ProductInput!) {
    productUpdate(input: $input) {
      product {
        id
        title
        handle
        variants(first: 100) {
          edges {
            node {
              id
              title
              sku
            }
          }
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const PRODUCT_VARIANTS_BULK_CREATE_MUTATION = `#graphql
  mutation ProductVariantsBulkCreate($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
    productVariantsBulkCreate(productId: $productId, variants: $variants) {
      productVariants {
        id
        title
        sku
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export const METAFIELDS_SET_MUTATION = `#graphql
  mutation MetafieldsSet($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      metafields {
        id
        namespace
        key
        value
      }
      userErrors {
        field
        message
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Look up a product by handle. Returns { id, handle, variants } or null.
 */
export async function findProductByHandle(
  shopifyGraphQL: (shop: string, query: string, vars?: any) => Promise<any>,
  shopDomain: string,
  handle: string,
): Promise<any | null> {
  const result = await shopifyGraphQL(shopDomain, PRODUCT_BY_HANDLE_QUERY, {
    query: `handle:${handle}`,
  });
  return result?.products?.edges?.[0]?.node ?? null;
}

// ---------------------------------------------------------------------------
// Export mapper — product → CSV rows
// ---------------------------------------------------------------------------

const METAFIELD_COL_PREFIX = "Metafield: ";

/**
 * Flatten a product GraphQL node into CSV rows (one per variant).
 * Each metafield becomes its own column: "Metafield: namespace.key"
 */
export function mapProductToRows(product: any): Record<string, string>[] {
  const variants =
    product.variants?.edges?.map((e: any) => e.node) ??
    product.variants?.nodes ??
    [];
  const images =
    product.images?.edges?.map((e: any) => e.node) ??
    product.images?.nodes ??
    [];
  const metafields =
    product.metafields?.edges?.map((e: any) => e.node) ??
    product.metafields?.nodes ??
    [];

  const baseFields: Record<string, string> = {
    Handle: product.handle ?? "",
    Title: product.title ?? "",
    "Body (HTML)": product.descriptionHtml ?? "",
    Vendor: product.vendor ?? "",
    Type: product.productType ?? "",
    Tags: Array.isArray(product.tags)
      ? product.tags.join(", ")
      : product.tags ?? "",
    Status: product.status ?? "",
    "SEO Title": product.seo?.title ?? "",
    "SEO Description": product.seo?.description ?? "",
    "Template Suffix": product.templateSuffix ?? "",
  };

  // Add all product-level metafields as separate columns
  for (const mf of metafields) {
    const colName = `${METAFIELD_COL_PREFIX}${mf.namespace}.${mf.key}`;
    baseFields[colName] = mf.value ?? "";
    baseFields[`${colName} [type]`] = mf.type ?? "";
  }

  // Add product images
  for (let i = 0; i < images.length; i++) {
    baseFields[`Image ${i + 1} Src`] = images[i].url ?? "";
    baseFields[`Image ${i + 1} Alt`] = images[i].altText ?? "";
  }

  if (variants.length === 0) {
    return [baseFields];
  }

  return variants.map((variant: any, index: number) => {
    const row: Record<string, string> = {
      ...(index === 0 ? baseFields : { Handle: product.handle ?? "" }),
    };

    // Variant fields
    row["Variant SKU"] = variant.sku ?? "";
    row["Variant Barcode"] = variant.barcode ?? "";
    row["Variant Price"] = variant.price ?? "";
    row["Variant Compare At Price"] = variant.compareAtPrice ?? "";
    row["Variant Weight"] =
      variant.inventoryItem?.measurement?.weight?.value?.toString() ?? "";
    row["Variant Weight Unit"] =
      variant.inventoryItem?.measurement?.weight?.unit ?? "";
    row["Variant Requires Shipping"] =
      variant.inventoryItem?.requiresShipping?.toString() ?? "";
    row["Variant Taxable"] = variant.taxable?.toString() ?? "";
    row["Variant Tax Code"] = variant.taxCode ?? "";
    row["Variant Inventory Policy"] = variant.inventoryPolicy ?? "";
    row["Variant Inventory Qty"] =
      variant.inventoryQuantity?.toString() ?? "";
    row["Cost per item"] =
      variant.inventoryItem?.unitCost?.amount ?? "";

    // Options
    const selectedOptions: { name: string; value: string }[] =
      variant.selectedOptions ?? [];
    for (let i = 0; i < 3; i++) {
      const opt = selectedOptions[i];
      row[`Option${i + 1} Name`] = opt?.name ?? "";
      row[`Option${i + 1} Value`] = opt?.value ?? "";
    }

    // Variant image
    row["Variant Image"] = variant.image?.url ?? "";

    // Variant metafields as separate columns
    const variantMetafields =
      variant.metafields?.edges?.map((e: any) => e.node) ??
      variant.metafields?.nodes ??
      [];
    for (const mf of variantMetafields) {
      const colName = `Variant ${METAFIELD_COL_PREFIX}${mf.namespace}.${mf.key}`;
      row[colName] = mf.value ?? "";
      row[`${colName} [type]`] = mf.type ?? "";
    }

    return row;
  });
}

/**
 * Convenience: flatten a product to rows (returns array always).
 */
export function mapProductToRow(
  product: any,
): Record<string, string> | Record<string, string>[] {
  return mapProductToRows(product);
}

// ---------------------------------------------------------------------------
// Import mapper — CSV row → Shopify input
// ---------------------------------------------------------------------------

/**
 * Convert a flat CSV row into a Shopify ProductInput (for create/update)
 * and a separate variant input. Metafield columns ("Metafield: ns.key")
 * are extracted into the metafields array.
 */
export function mapRowToProductInput(
  row: Record<string, string>,
): {
  product: Record<string, any>;
  variant: Record<string, any> | null;
  metafields: Array<{
    namespace: string;
    key: string;
    value: string;
    type: string;
  }>;
} {
  const product: Record<string, any> = {};

  // Core fields
  if (row["Title"]) product.title = row["Title"];
  if (row["Handle"]) product.handle = row["Handle"];
  if (row["Body (HTML)"]) product.descriptionHtml = row["Body (HTML)"];
  if (row["Vendor"]) product.vendor = row["Vendor"];
  if (row["Type"]) product.productType = row["Type"];
  if (row["Tags"]) product.tags = row["Tags"].split(",").map((t) => t.trim());
  if (row["Status"]) {
    product.status = row["Status"].toUpperCase();
  }
  if (row["SEO Title"] || row["SEO Description"]) {
    product.seo = {
      title: row["SEO Title"] || undefined,
      description: row["SEO Description"] || undefined,
    };
  }
  if (row["Template Suffix"]) {
    product.templateSuffix = row["Template Suffix"];
  }

  // Variant
  let variant: Record<string, any> | null = null;
  const hasVariantData =
    row["Variant SKU"] || row["Variant Price"] || row["Option1 Value"];

  if (hasVariantData) {
    variant = {};
    if (row["Variant SKU"]) variant.sku = row["Variant SKU"];
    if (row["Variant Barcode"]) variant.barcode = row["Variant Barcode"];
    if (row["Variant Price"]) variant.price = row["Variant Price"];
    if (row["Variant Compare At Price"]) {
      variant.compareAtPrice = row["Variant Compare At Price"];
    }
    if (row["Variant Taxable"]) {
      variant.taxable = row["Variant Taxable"].toLowerCase() === "true";
    }
    if (row["Variant Inventory Policy"]) {
      variant.inventoryPolicy =
        row["Variant Inventory Policy"].toUpperCase();
    }
    if (row["Variant Tax Code"]) {
      variant.taxCode = row["Variant Tax Code"];
    }
  }

  // Extract all metafield columns (product-level)
  const metafields: Array<{
    namespace: string;
    key: string;
    value: string;
    type: string;
  }> = [];

  for (const [col, value] of Object.entries(row)) {
    if (col.startsWith(METAFIELD_COL_PREFIX) && !col.endsWith("[type]") && value) {
      const nsKey = col.slice(METAFIELD_COL_PREFIX.length);
      const dotIndex = nsKey.indexOf(".");
      if (dotIndex > 0) {
        const namespace = nsKey.slice(0, dotIndex);
        const key = nsKey.slice(dotIndex + 1);
        const typeCol = `${col} [type]`;
        const type = row[typeCol] || "single_line_text_field";
        metafields.push({ namespace, key, value, type });
      }
    }
    // Legacy format support
    if (col === "Metafield Namespace" && row["Metafield Key"] && row["Metafield Value"]) {
      metafields.push({
        namespace: row["Metafield Namespace"],
        key: row["Metafield Key"],
        value: row["Metafield Value"],
        type: row["Metafield Type"] || "single_line_text_field",
      });
      break; // Only add once for legacy format
    }
  }

  return { product, variant, metafields };
}
