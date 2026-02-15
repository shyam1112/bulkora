import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { connectMongo } from "~/db.mongo.server";
import { Shop } from "~/models/shop.model";
import { createCSVWriter } from "~/services/file-writer.service";
import { shopifyGraphQL } from "~/services/shopify-api.service";
import {
  PRODUCTS_QUERY,
  mapProductToRow,
} from "~/lib/shopify/resources/products";

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  const body = await request.json();
  const { resourceType, format, fields, filters } = body;

  await connectMongo();

  const rows: Record<string, string>[] = [];

  if (resourceType === "products") {
    let hasNextPage = true;
    let cursor: string | null = null;

    while (hasNextPage) {
      const variables: Record<string, any> = { first: 50 };
      if (cursor) variables.after = cursor;

      let queryFilter = "";
      if (filters?.status) queryFilter += `status:${filters.status}`;
      if (filters?.vendor) queryFilter += ` vendor:'${filters.vendor}'`;
      if (queryFilter) variables.query = queryFilter.trim();

      const result = await shopifyGraphQL(shopDomain, PRODUCTS_QUERY, variables);
      const products = result?.products;
      if (!products) break;

      for (const edge of products.edges) {
        const productRows = mapProductToRow(edge.node);
        if (Array.isArray(productRows)) {
          rows.push(...productRows);
        } else {
          rows.push(productRows);
        }
      }

      hasNextPage = products.pageInfo.hasNextPage;
      if (products.edges.length > 0) {
        cursor = products.edges[products.edges.length - 1].cursor;
      }
    }
  }

  // Collect all unique columns across all rows (metafield columns vary per product)
  let columns: string[];
  if (fields?.length > 0) {
    columns = fields;
  } else {
    const columnSet = new Set<string>();
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        columnSet.add(key);
      }
    }
    columns = Array.from(columnSet);
  }

  const writer = createCSVWriter(columns);
  for (const row of rows) {
    writer.write(row);
  }
  const csvBuffer = await writer.end();

  // Update shop stats
  await Shop.updateOne(
    { shopDomain },
    {
      $inc: {
        "stats.totalExports": 1,
        "stats.totalRowsProcessed": rows.length,
      },
      $set: { "stats.lastJobAt": new Date() },
    },
    { upsert: true },
  );

  const filename = `${resourceType}-export-${Date.now()}.${format || "csv"}`;

  return new Response(csvBuffer, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(csvBuffer.length),
    },
  });
}
