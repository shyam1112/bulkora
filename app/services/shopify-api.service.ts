/**
 * Standalone Shopify GraphQL API service.
 *
 * This module provides authenticated GraphQL access for workers and background
 * jobs that do NOT have a Remix request context (and therefore cannot use
 * `authenticate.admin(request)`).
 *
 * It retrieves the shop's offline session from Prisma and constructs a
 * GraphQL client using `@shopify/shopify-api`.
 */

import { shopifyApi, Session } from "@shopify/shopify-api";
import { ApiVersion } from "@shopify/shopify-app-remix/server";
import "@shopify/shopify-api/adapters/node";
import prisma from "~/db.server";
import { rateLimiter } from "~/lib/shopify/rate-limiter";

// ---------------------------------------------------------------------------
// Shopify API instance (singleton, configured once)
// ---------------------------------------------------------------------------

let _shopify: ReturnType<typeof shopifyApi> | null = null;

function getShopifyApi() {
  if (_shopify) return _shopify;

  const apiKey = process.env.SHOPIFY_API_KEY;
  const apiSecretKey = process.env.SHOPIFY_API_SECRET;

  if (!apiKey || !apiSecretKey) {
    throw new Error(
      "SHOPIFY_API_KEY and SHOPIFY_API_SECRET environment variables are required",
    );
  }

  _shopify = shopifyApi({
    apiKey,
    apiSecretKey,
    scopes: process.env.SCOPES?.split(",") ?? [],
    hostName: process.env.SHOPIFY_APP_URL?.replace(/^https?:\/\//, "") ?? "",
    apiVersion: ApiVersion.April25,
    isEmbeddedApp: true,
  });

  return _shopify;
}

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

/**
 * Look up the offline session for a given shop domain from the Prisma
 * `Session` table. Shopify App Remix stores offline sessions with an `id` of
 * `offline_{shop}`.
 */
export async function getShopSession(
  shopDomain: string,
): Promise<{
  id: string;
  shop: string;
  accessToken: string;
  scope: string;
}> {
  const sessionId = `offline_${shopDomain}`;

  const record = await prisma.session.findFirst({
    where: {
      shop: shopDomain,
      isOnline: false,
    },
    orderBy: { id: "desc" },
  });

  if (!record) {
    throw new Error(
      `No offline session found for shop ${shopDomain} (tried id="${sessionId}")`,
    );
  }

  if (!record.accessToken) {
    throw new Error(
      `Session for shop ${shopDomain} exists but has no access token`,
    );
  }

  return {
    id: record.id,
    shop: record.shop,
    accessToken: record.accessToken,
    scope: record.scope ?? "",
  };
}

// ---------------------------------------------------------------------------
// GraphQL client
// ---------------------------------------------------------------------------

/**
 * Execute an authenticated GraphQL query against the Shopify Admin API.
 *
 * This function is designed for workers and background jobs. It:
 *   1. Retrieves the offline session for the given shop from Prisma
 *   2. Acquires rate-limiter capacity before making the request
 *   3. Executes the query via `@shopify/shopify-api`'s GraphQL client
 *   4. Updates the rate limiter with the actual cost from the response
 *   5. Returns the parsed `data` payload
 *
 * @param shopDomain  - e.g. "my-store.myshopify.com"
 * @param query       - GraphQL query or mutation string
 * @param variables   - Optional variables object
 * @returns           - The `data` field from the GraphQL response
 * @throws            - On network errors, auth failures, or GraphQL errors
 */
export async function shopifyGraphQL<T = any>(
  shopDomain: string,
  query: string,
  variables?: Record<string, any>,
): Promise<T> {
  const shopSession = await getShopSession(shopDomain);
  const api = getShopifyApi();

  // Build a Session object that the @shopify/shopify-api client expects.
  const session = new Session({
    id: shopSession.id,
    shop: shopSession.shop,
    state: "active",
    isOnline: false,
    accessToken: shopSession.accessToken,
    scope: shopSession.scope,
  });

  const client = new api.clients.Graphql({ session });

  // Acquire rate-limiter capacity (default 10 points, a safe estimate).
  await rateLimiter.acquire();

  try {
    const response = await client.request(query, {
      variables,
    });

    // Update rate limiter from throttle extensions if available.
    const extensions = (response as any)?.extensions;
    if (extensions?.cost) {
      const { actualQueryCost, throttleStatus } = extensions.cost;
      if (
        typeof actualQueryCost === "number" &&
        typeof throttleStatus?.currentlyAvailable === "number"
      ) {
        rateLimiter.update(actualQueryCost, throttleStatus.currentlyAvailable);
      }
    }

    return (response as any)?.data ?? response;
  } catch (error: any) {
    // Log structured details for observability.
    console.error("[ShopifyAPI] GraphQL request failed", {
      shop: shopDomain,
      queryPreview: query.slice(0, 120),
      error: error.message ?? error,
      response: error.response?.errors ?? undefined,
    });

    throw error;
  }
}

/**
 * Create an `admin`-like object that mirrors the interface provided by
 * `authenticate.admin(request)`, so that helpers like `startBulkQuery` and
 * `pollBulkOperation` can be used with the same API in worker contexts.
 *
 * Usage:
 * ```ts
 * const admin = await createAdminClient("my-store.myshopify.com");
 * const opId = await startBulkQuery(admin, PRODUCTS_BULK_QUERY);
 * ```
 */
export async function createAdminClient(shopDomain: string) {
  const shopSession = await getShopSession(shopDomain);
  const api = getShopifyApi();

  const session = new Session({
    id: shopSession.id,
    shop: shopSession.shop,
    state: "active",
    isOnline: false,
    accessToken: shopSession.accessToken,
    scope: shopSession.scope,
  });

  const client = new api.clients.Graphql({ session });

  return {
    /**
     * Drop-in replacement for `admin.graphql()` that integrates rate limiting
     * and returns a response with a `.json()` method.
     */
    async graphql(query: string, options?: { variables?: Record<string, any> }) {
      await rateLimiter.acquire();

      try {
        const response = await client.request(query, {
          variables: options?.variables,
        });

        // Update rate limiter from throttle extensions if available.
        const extensions = (response as any)?.extensions;
        if (extensions?.cost) {
          const { actualQueryCost, throttleStatus } = extensions.cost;
          if (
            typeof actualQueryCost === "number" &&
            typeof throttleStatus?.currentlyAvailable === "number"
          ) {
            rateLimiter.update(
              actualQueryCost,
              throttleStatus.currentlyAvailable,
            );
          }
        }

        // Return an object matching the Remix admin.graphql() interface.
        const data = (response as any)?.data ?? response;
        return {
          async json() {
            return { data, extensions };
          },
        };
      } catch (error: any) {
        console.error("[ShopifyAPI] Admin client GraphQL request failed", {
          shop: shopDomain,
          queryPreview: query.slice(0, 120),
          error: error.message ?? error,
        });
        throw error;
      }
    },
  };
}
