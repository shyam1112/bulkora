export const RESOURCE_TYPES = {
  PRODUCTS: "products",
  PRODUCT_VARIANTS: "product_variants",
  PRODUCT_IMAGES: "product_images",
  COLLECTIONS: "collections",
  CUSTOM_COLLECTIONS: "custom_collections",
  SMART_COLLECTIONS: "smart_collections",
  CUSTOMERS: "customers",
  ORDERS: "orders",
  DRAFT_ORDERS: "draft_orders",
  INVENTORY: "inventory",
  PAGES: "pages",
  BLOGS: "blogs",
  BLOG_POSTS: "blog_posts",
  REDIRECTS: "redirects",
  DISCOUNT_CODES: "discount_codes",
  METAFIELDS: "metafields",
} as const;

export type ResourceType = (typeof RESOURCE_TYPES)[keyof typeof RESOURCE_TYPES];

export const RESOURCE_LABELS: Record<ResourceType, string> = {
  products: "Products",
  product_variants: "Product Variants",
  product_images: "Product Images",
  collections: "Collections",
  custom_collections: "Custom Collections",
  smart_collections: "Smart Collections",
  customers: "Customers",
  orders: "Orders",
  draft_orders: "Draft Orders",
  inventory: "Inventory",
  pages: "Pages",
  blogs: "Blogs",
  blog_posts: "Blog Posts",
  redirects: "Redirects",
  discount_codes: "Discount Codes",
  metafields: "Metafields",
};

export const JOB_TYPES = {
  IMPORT: "import",
  EXPORT: "export",
  BACKUP: "backup",
  MIGRATION: "migration",
} as const;

export type JobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES];

export const JOB_STATUSES = {
  PENDING: "pending",
  QUEUED: "queued",
  PROCESSING: "processing",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELLED: "cancelled",
} as const;

export type JobStatus = (typeof JOB_STATUSES)[keyof typeof JOB_STATUSES];

export const FILE_FORMATS = {
  CSV: "csv",
  XLSX: "xlsx",
} as const;

export type FileFormat = (typeof FILE_FORMATS)[keyof typeof FILE_FORMATS];

export const DEFAULT_BATCH_SIZE = 250;
export const MAX_BATCH_SIZE = 1000;
export const PREVIEW_ROW_COUNT = 10;
export const BULK_OPERATION_THRESHOLD = 10000;
export const JOB_LOG_TTL_DAYS = 30;

export const SHOPIFY_PRODUCT_FIELDS = [
  "Handle",
  "Title",
  "Body (HTML)",
  "Vendor",
  "Product Category",
  "Type",
  "Tags",
  "Published",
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
  "Image Src",
  "Image Position",
  "Image Alt Text",
  "Gift Card",
  "SEO Title",
  "SEO Description",
  "Variant Image",
  "Variant Weight Unit",
  "Variant Tax Code",
  "Cost per item",
  "Included / International",
  "Price / International",
  "Compare At Price / International",
  "Status",
] as const;

export type ShopifyProductField = (typeof SHOPIFY_PRODUCT_FIELDS)[number];
