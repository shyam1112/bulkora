/**
 * Shopify Bulk Operations helpers.
 *
 * Bulk operations let you asynchronously fetch or mutate large datasets via
 * the Admin GraphQL API. Results are delivered as a JSONL file hosted on
 * Shopify's CDN.
 *
 * @see https://shopify.dev/docs/api/usage/bulk-operations
 */

import { sleep } from "~/lib/shopify/rate-limiter";

// ---------------------------------------------------------------------------
// GraphQL documents
// ---------------------------------------------------------------------------

const BULK_OPERATION_RUN_QUERY_MUTATION = `#graphql
  mutation BulkOperationRunQuery($query: String!) {
    bulkOperationRunQuery(query: $query) {
      bulkOperation {
        id
        status
      }
      userErrors {
        field
        message
      }
    }
  }
`;

const CURRENT_BULK_OPERATION_QUERY = `#graphql
  query CurrentBulkOperation {
    currentBulkOperation {
      id
      status
      errorCode
      objectCount
      url
      partialDataUrl
    }
  }
`;

const BULK_OPERATION_BY_ID_QUERY = `#graphql
  query BulkOperationById($id: ID!) {
    node(id: $id) {
      ... on BulkOperation {
        id
        status
        errorCode
        objectCount
        url
        partialDataUrl
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BulkOperationResult {
  status: string;
  url: string | null;
  objectCount: number;
  errorCode?: string | null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Start a bulk query operation. Returns the bulk operation GID.
 *
 * @param admin  - The `admin` GraphQL client from `authenticate.admin(request)`
 *                 or the standalone `shopifyGraphQL` wrapper.
 * @param query  - A GraphQL query using `bulkOperationRunQuery`-compatible
 *                 syntax (connections only, no variables).
 */
export async function startBulkQuery(
  admin: any,
  query: string,
): Promise<string> {
  const response = await admin.graphql(BULK_OPERATION_RUN_QUERY_MUTATION, {
    variables: { query },
  });

  const json = await response.json();
  const data = json.data?.bulkOperationRunQuery;

  if (!data) {
    throw new Error(
      `Unexpected bulk operation response: ${JSON.stringify(json)}`,
    );
  }

  if (data.userErrors?.length > 0) {
    const messages = data.userErrors
      .map((e: { field: string[]; message: string }) => e.message)
      .join("; ");
    throw new Error(`Bulk operation failed to start: ${messages}`);
  }

  const operationId: string | undefined = data.bulkOperation?.id;
  if (!operationId) {
    throw new Error("Bulk operation started but no ID was returned");
  }

  console.log(`[BulkOps] Started bulk operation ${operationId}`);
  return operationId;
}

/**
 * Poll a running bulk operation until it reaches a terminal state.
 *
 * Returns the final status, result URL, and object count.
 *
 * @param admin       - GraphQL client
 * @param operationId - The GID returned by `startBulkQuery`
 * @param intervalMs  - Polling interval in milliseconds (default: 2 000)
 * @param maxAttempts - Maximum number of polls before giving up (default: 360,
 *                      i.e. ~12 minutes at 2 s intervals)
 */
export async function pollBulkOperation(
  admin: any,
  operationId: string,
  intervalMs = 2000,
  maxAttempts = 360,
): Promise<BulkOperationResult> {
  const activeStatuses = new Set(["CREATED", "RUNNING", "CANCELING"]);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await admin.graphql(BULK_OPERATION_BY_ID_QUERY, {
      variables: { id: operationId },
    });
    const json = await response.json();
    const operation = json.data?.node;

    if (!operation) {
      throw new Error(
        `Could not find bulk operation ${operationId}: ${JSON.stringify(json)}`,
      );
    }

    const { status, url, objectCount, errorCode } = operation;

    console.log(
      `[BulkOps] Poll #${attempt} - ${operationId}: status=${status}, objects=${objectCount ?? 0}`,
    );

    if (!activeStatuses.has(status)) {
      if (status === "FAILED") {
        throw new Error(
          `Bulk operation ${operationId} failed: ${errorCode ?? "UNKNOWN"}`,
        );
      }

      if (status === "CANCELED") {
        throw new Error(`Bulk operation ${operationId} was canceled`);
      }

      // COMPLETED (or any other terminal status)
      return {
        status,
        url: url ?? null,
        objectCount: objectCount ?? 0,
        errorCode: errorCode ?? null,
      };
    }

    await sleep(intervalMs);
  }

  throw new Error(
    `Bulk operation ${operationId} did not complete within ${maxAttempts} attempts`,
  );
}

/**
 * Fetch and parse the JSONL result file from a completed bulk operation.
 *
 * Yields one parsed object per line. Callers can use `for await...of` to
 * iterate lazily without buffering the entire result set in memory.
 */
export async function* parseBulkOperationResults(
  url: string,
): AsyncIterable<Record<string, any>> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Failed to fetch bulk operation results: ${response.status} ${response.statusText}`,
    );
  }

  const body = response.body;
  if (!body) {
    return;
  }

  const decoder = new TextDecoder();
  let buffer = "";

  // @ts-expect-error -- Node 20+ ReadableStream is async-iterable
  for await (const chunk of body) {
    buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);

      if (line.length > 0) {
        try {
          yield JSON.parse(line);
        } catch (err) {
          console.error("[BulkOps] Failed to parse JSONL line:", line, err);
        }
      }
    }
  }

  // Handle any remaining content after the last newline.
  const remaining = buffer.trim();
  if (remaining.length > 0) {
    try {
      yield JSON.parse(remaining);
    } catch (err) {
      console.error("[BulkOps] Failed to parse final JSONL line:", remaining, err);
    }
  }
}
