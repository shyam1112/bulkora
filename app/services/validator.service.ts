import { z } from "zod";
import { RESOURCE_TYPES } from "~/utils/constants";
import type { ResourceType } from "~/utils/constants";

export interface ValidationError {
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const VALID_PRODUCT_STATUSES = ["active", "draft", "archived"] as const;
const VALID_PUBLISHED_VALUES = ["true", "false", ""] as const;
const VALID_WEIGHT_UNITS = ["g", "kg", "oz", "lb", ""] as const;
const VALID_INVENTORY_POLICIES = ["deny", "continue", ""] as const;
const VALID_BOOLEAN_STRINGS = ["true", "false", "yes", "no", "1", "0", ""] as const;

/** Helper: validate that a string is a non-negative number (or empty). */
const numericString = z
  .string()
  .refine(
    (val) => val === "" || (!Number.isNaN(Number(val)) && Number(val) >= 0),
    { message: "Must be a non-negative number" },
  );

/** Helper: validate that a string is a number (can be negative, or empty). */
const numericStringAllowNegative = z
  .string()
  .refine(
    (val) => val === "" || !Number.isNaN(Number(val)),
    { message: "Must be a valid number" },
  );

const productRowSchema = z
  .object({
    Title: z.string().optional().default(""),
    Handle: z.string().optional().default(""),
    Status: z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          VALID_PRODUCT_STATUSES.includes(
            val.toLowerCase() as (typeof VALID_PRODUCT_STATUSES)[number],
          ),
        { message: `Must be one of: ${VALID_PRODUCT_STATUSES.join(", ")}` },
      ),
    Published: z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          VALID_PUBLISHED_VALUES.includes(
            val.toLowerCase() as (typeof VALID_PUBLISHED_VALUES)[number],
          ),
        { message: "Must be true or false" },
      ),
    "Variant Price": numericString.optional().default(""),
    "Variant Compare At Price": numericString.optional().default(""),
    "Cost per item": numericString.optional().default(""),
    "Variant Grams": numericString.optional().default(""),
    "Variant Inventory Qty": z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          (!Number.isNaN(Number(val)) && Number.isInteger(Number(val))),
        { message: "Must be a whole number" },
      ),
    "Variant Weight Unit": z
      .string()
      .optional()
      .default("")
      .transform((val) => val.trim().toLowerCase())
      .refine(
        (val) =>
          val === "" ||
          ["g", "kg", "oz", "lb", "grams", "kilograms", "ounces", "pounds"].includes(val),
        { message: `Must be one of: g, kg, oz, lb` },
      ),
    "Variant Inventory Policy": z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          VALID_INVENTORY_POLICIES.includes(
            val.toLowerCase() as (typeof VALID_INVENTORY_POLICIES)[number],
          ),
        {
          message: `Must be one of: ${VALID_INVENTORY_POLICIES.filter(Boolean).join(", ")}`,
        },
      ),
    "Variant Taxable": z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          VALID_BOOLEAN_STRINGS.includes(
            val.toLowerCase() as (typeof VALID_BOOLEAN_STRINGS)[number],
          ),
        { message: "Must be a boolean value (true/false)" },
      ),
    "Variant Requires Shipping": z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          VALID_BOOLEAN_STRINGS.includes(
            val.toLowerCase() as (typeof VALID_BOOLEAN_STRINGS)[number],
          ),
        { message: "Must be a boolean value (true/false)" },
      ),
    "Gift Card": z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          VALID_BOOLEAN_STRINGS.includes(
            val.toLowerCase() as (typeof VALID_BOOLEAN_STRINGS)[number],
          ),
        { message: "Must be a boolean value (true/false)" },
      ),
    "Image Position": z
      .string()
      .optional()
      .default("")
      .refine(
        (val) =>
          val === "" ||
          (!Number.isNaN(Number(val)) &&
            Number.isInteger(Number(val)) &&
            Number(val) >= 1),
        { message: "Must be a positive integer" },
      ),
  })
  .passthrough()
  .refine(
    (data) => {
      return data.Title.trim().length > 0 || data.Handle.trim().length > 0;
    },
    {
      message: "Either Title or Handle is required",
      path: ["Title"],
    },
  );

const customerRowSchema = z.object({
  Email: z
    .string()
    .optional()
    .default("")
    .refine(
      (val) =>
        val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      { message: "Must be a valid email address" },
    ),
  "First Name": z.string().optional().default(""),
  "Last Name": z.string().optional().default(""),
  Phone: z
    .string()
    .optional()
    .default("")
    .refine(
      (val) => val === "" || /^\+?[\d\s\-().]+$/.test(val),
      { message: "Must be a valid phone number" },
    ),
  "Accepts Email Marketing": z
    .string()
    .optional()
    .default("")
    .refine(
      (val) =>
        val === "" ||
        VALID_BOOLEAN_STRINGS.includes(
          val.toLowerCase() as (typeof VALID_BOOLEAN_STRINGS)[number],
        ),
      { message: "Must be a boolean value" },
    ),
  "Accepts SMS Marketing": z
    .string()
    .optional()
    .default("")
    .refine(
      (val) =>
        val === "" ||
        VALID_BOOLEAN_STRINGS.includes(
          val.toLowerCase() as (typeof VALID_BOOLEAN_STRINGS)[number],
        ),
      { message: "Must be a boolean value" },
    ),
  "Tax Exempt": z
    .string()
    .optional()
    .default("")
    .refine(
      (val) =>
        val === "" ||
        VALID_BOOLEAN_STRINGS.includes(
          val.toLowerCase() as (typeof VALID_BOOLEAN_STRINGS)[number],
        ),
      { message: "Must be a boolean value" },
    ),
});

const redirectRowSchema = z.object({
  "Old URL": z
    .string()
    .min(1, { message: "Old URL is required" })
    .refine((val) => val.startsWith("/"), {
      message: "Old URL must start with /",
    }),
  "New URL": z
    .string()
    .min(1, { message: "New URL is required" })
    .refine((val) => val.startsWith("/") || val.startsWith("http"), {
      message: "New URL must be a path or full URL",
    }),
});

// ---------------------------------------------------------------------------
// Validation dispatch
// ---------------------------------------------------------------------------

type RowValidator = (row: Record<string, string>) => ValidationResult;

const VALIDATORS: Partial<Record<ResourceType, RowValidator>> = {
  [RESOURCE_TYPES.PRODUCTS]: validateProductRow,
  [RESOURCE_TYPES.PRODUCT_VARIANTS]: validateProductRow,
  [RESOURCE_TYPES.CUSTOMERS]: validateCustomerRow,
  [RESOURCE_TYPES.REDIRECTS]: validateRedirectRow,
};

/**
 * Validate a single row for a given resource type.
 * Returns a result with `valid: true` if no errors were found.
 */
export function validateRow(
  row: Record<string, string>,
  resourceType: string,
): ValidationResult {
  const validator = VALIDATORS[resourceType as ResourceType];
  if (!validator) {
    // No validator defined for this resource type - pass through
    return { valid: true, errors: [] };
  }
  return validator(row);
}

/**
 * Validate a product row. Requires at least Title or Handle, and checks
 * that numeric and enum fields contain valid values.
 */
export function validateProductRow(
  row: Record<string, string>,
): ValidationResult {
  const result = productRowSchema.safeParse(row);
  if (result.success) {
    return { valid: true, errors: [] };
  }

  const errors: ValidationError[] = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? String(issue.path[0]) : "row",
    message: issue.message,
  }));

  return { valid: false, errors };
}

function validateCustomerRow(
  row: Record<string, string>,
): ValidationResult {
  const result = customerRowSchema.safeParse(row);
  if (result.success) {
    return { valid: true, errors: [] };
  }

  const errors: ValidationError[] = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? String(issue.path[0]) : "row",
    message: issue.message,
  }));

  return { valid: false, errors };
}

function validateRedirectRow(
  row: Record<string, string>,
): ValidationResult {
  const result = redirectRowSchema.safeParse(row);
  if (result.success) {
    return { valid: true, errors: [] };
  }

  const errors: ValidationError[] = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? String(issue.path[0]) : "row",
    message: issue.message,
  }));

  return { valid: false, errors };
}
