import {
  RESOURCE_TYPES,
  SHOPIFY_PRODUCT_FIELDS,
} from "~/utils/constants";
import type { ResourceType, ShopifyProductField } from "~/utils/constants";

/** Maps source column names to target Shopify field names. */
export type FieldMapping = Record<string, string>;

/**
 * Known Shopify fields per resource type.
 * Extend this map as additional resource types are supported.
 */
const RESOURCE_FIELD_MAP: Partial<Record<ResourceType, readonly string[]>> = {
  [RESOURCE_TYPES.PRODUCTS]: SHOPIFY_PRODUCT_FIELDS,
  [RESOURCE_TYPES.PRODUCT_VARIANTS]: [
    "Handle",
    "Option1 Name",
    "Option1 Value",
    "Option2 Name",
    "Option2 Value",
    "Option3 Name",
    "Option3 Value",
    "Variant SKU",
    "Variant Grams",
    "Variant Inventory Tracker",
    "Variant Inventory Qty",
    "Variant Inventory Policy",
    "Variant Fulfillment Service",
    "Variant Price",
    "Variant Compare At Price",
    "Variant Requires Shipping",
    "Variant Taxable",
    "Variant Barcode",
    "Variant Image",
    "Variant Weight Unit",
    "Variant Tax Code",
    "Cost per item",
  ],
  [RESOURCE_TYPES.CUSTOMERS]: [
    "First Name",
    "Last Name",
    "Email",
    "Phone",
    "Company",
    "Address1",
    "Address2",
    "City",
    "Province",
    "Province Code",
    "Country",
    "Country Code",
    "Zip",
    "Accepts Email Marketing",
    "Accepts SMS Marketing",
    "Tags",
    "Note",
    "Tax Exempt",
  ],
  [RESOURCE_TYPES.COLLECTIONS]: [
    "Handle",
    "Title",
    "Body (HTML)",
    "Sort Order",
    "Must Match",
    "Image Src",
    "Image Alt Text",
    "Published",
    "SEO Title",
    "SEO Description",
  ],
  [RESOURCE_TYPES.REDIRECTS]: [
    "Old URL",
    "New URL",
  ],
  [RESOURCE_TYPES.PAGES]: [
    "Handle",
    "Title",
    "Body (HTML)",
    "Author",
    "Published",
    "Published At",
    "Template Suffix",
  ],
};

/**
 * Normalize a string for fuzzy comparison: lowercase, strip non-alphanumeric
 * characters, and collapse whitespace.
 */
function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Build a set of common aliases that map to canonical Shopify field names.
 * This allows columns like "product_title" or "product-name" to match "Title".
 */
const ALIAS_MAP: Record<string, string> = {
  "product title": "Title",
  "product name": "Title",
  "name": "Title",
  "product handle": "Handle",
  "url handle": "Handle",
  "slug": "Handle",
  "description": "Body (HTML)",
  "body": "Body (HTML)",
  "body html": "Body (HTML)",
  "html body": "Body (HTML)",
  "product body html": "Body (HTML)",
  "product type": "Type",
  "type": "Type",
  "product vendor": "Vendor",
  "brand": "Vendor",
  "manufacturer": "Vendor",
  "product tags": "Tags",
  "tag": "Tags",
  "sku": "Variant SKU",
  "variant sku": "Variant SKU",
  "price": "Variant Price",
  "variant price": "Variant Price",
  "compare at price": "Variant Compare At Price",
  "compare price": "Variant Compare At Price",
  "weight": "Variant Grams",
  "grams": "Variant Grams",
  "variant grams": "Variant Grams",
  "barcode": "Variant Barcode",
  "inventory qty": "Variant Inventory Qty",
  "inventory quantity": "Variant Inventory Qty",
  "quantity": "Variant Inventory Qty",
  "qty": "Variant Inventory Qty",
  "stock": "Variant Inventory Qty",
  "image": "Image Src",
  "image url": "Image Src",
  "image src": "Image Src",
  "product image": "Image Src",
  "image alt": "Image Alt Text",
  "alt text": "Image Alt Text",
  "seo title": "SEO Title",
  "meta title": "SEO Title",
  "seo description": "SEO Description",
  "meta description": "SEO Description",
  "status": "Status",
  "published": "Published",
  "gift card": "Gift Card",
  "taxable": "Variant Taxable",
  "requires shipping": "Variant Requires Shipping",
  "fulfillment service": "Variant Fulfillment Service",
  "inventory policy": "Variant Inventory Policy",
  "inventory tracker": "Variant Inventory Tracker",
  "weight unit": "Variant Weight Unit",
  "tax code": "Variant Tax Code",
  "cost per item": "Cost per item",
  "cost": "Cost per item",
  "option1 name": "Option1 Name",
  "option1 value": "Option1 Value",
  "option2 name": "Option2 Name",
  "option2 value": "Option2 Value",
  "option3 name": "Option3 Name",
  "option3 value": "Option3 Value",
  "variant image": "Variant Image",
  "image position": "Image Position",
  "product category": "Product Category",
  "category": "Product Category",
  "first name": "First Name",
  "last name": "Last Name",
  "email": "Email",
  "phone": "Phone",
  "company": "Company",
  "address1": "Address1",
  "address 1": "Address1",
  "address2": "Address2",
  "address 2": "Address2",
  "city": "City",
  "province": "Province",
  "state": "Province",
  "province code": "Province Code",
  "state code": "Province Code",
  "country": "Country",
  "country code": "Country Code",
  "zip": "Zip",
  "postal code": "Zip",
  "zipcode": "Zip",
  "note": "Note",
  "notes": "Note",
  "tax exempt": "Tax Exempt",
  "accepts email marketing": "Accepts Email Marketing",
  "accepts sms marketing": "Accepts SMS Marketing",
  "old url": "Old URL",
  "new url": "New URL",
  "redirect from": "Old URL",
  "redirect to": "New URL",
  "author": "Author",
  "published at": "Published At",
  "template suffix": "Template Suffix",
  "sort order": "Sort Order",
  "must match": "Must Match",
};

/**
 * Automatically map source column headers to Shopify target fields for a
 * given resource type. Uses exact match first, then normalized match, then
 * alias lookup.
 */
export function autoMapFields(
  sourceHeaders: string[],
  resourceType: string,
): FieldMapping {
  const targetFields = getTargetFields(resourceType);
  const mapping: FieldMapping = {};
  const usedTargets = new Set<string>();

  // Build a normalized lookup for target fields
  const normalizedTargetMap = new Map<string, string>();
  for (const field of targetFields) {
    normalizedTargetMap.set(normalize(field), field);
  }

  for (const header of sourceHeaders) {
    // 1. Exact match
    if (targetFields.includes(header) && !usedTargets.has(header)) {
      mapping[header] = header;
      usedTargets.add(header);
      continue;
    }

    // 2. Case-insensitive / normalized match against target fields
    const normalizedHeader = normalize(header);
    const normalizedMatch = normalizedTargetMap.get(normalizedHeader);
    if (normalizedMatch && !usedTargets.has(normalizedMatch)) {
      mapping[header] = normalizedMatch;
      usedTargets.add(normalizedMatch);
      continue;
    }

    // 3. Alias lookup
    const aliasMatch = ALIAS_MAP[normalizedHeader];
    if (
      aliasMatch &&
      targetFields.includes(aliasMatch) &&
      !usedTargets.has(aliasMatch)
    ) {
      mapping[header] = aliasMatch;
      usedTargets.add(aliasMatch);
      continue;
    }

    // No match found - leave unmapped
  }

  return mapping;
}

/**
 * Apply a field mapping to a single source row, producing a row keyed by
 * target Shopify field names.
 */
export function applyMapping(
  row: Record<string, string>,
  mapping: FieldMapping,
): Record<string, string> {
  const result: Record<string, string> = {};

  for (const [sourceField, targetField] of Object.entries(mapping)) {
    if (sourceField in row) {
      result[targetField] = row[sourceField];
    }
  }

  return result;
}

/**
 * Get the list of available target fields for a given resource type.
 * Returns an empty array for unsupported resource types.
 */
export function getTargetFields(resourceType: string): string[] {
  const fields = RESOURCE_FIELD_MAP[resourceType as ResourceType];
  if (!fields) {
    return [];
  }
  return [...fields];
}
