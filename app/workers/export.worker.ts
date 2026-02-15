import { Worker, Job as BullJob } from "bullmq";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { getRedisConnection, QUEUE_NAMES } from "~/queues/index";
import { Job } from "~/models/job.model";
import { JobLog } from "~/models/job-log.model";
import { Shop } from "~/models/shop.model";
import { createCSVWriter } from "~/services/file-writer.service";
import { shopifyGraphQL } from "~/services/shopify-api.service";
import {
  PRODUCTS_QUERY,
  mapProductToRow,
} from "~/lib/shopify/resources/products";
import { JOB_STATUSES } from "~/utils/constants";
import type { ExportJobData } from "~/queues/export.queue";

const EXPORTS_DIR = join(process.cwd(), "storage", "exports");

async function ensureExportsDir(shopDomain: string) {
  const dir = join(EXPORTS_DIR, shopDomain);
  await mkdir(dir, { recursive: true });
  return dir;
}

async function processExport(bullJob: BullJob<ExportJobData>) {
  const { jobId, shopDomain, resourceType, format, fields, filters, options } =
    bullJob.data;

  console.log(`[ExportWorker] Processing job ${jobId}`);

  await Job.updateOne(
    { jobId },
    { status: JOB_STATUSES.PROCESSING, startedAt: new Date() },
  );

  await JobLog.create({
    jobId,
    shopDomain,
    level: "info",
    message: "Export processing started",
  });

  try {
    const rows: Record<string, string>[] = [];

    if (resourceType === "products") {
      await exportProducts(shopDomain, fields, filters, rows, jobId);
    }

    // Collect all unique columns (metafield columns vary per product)
    let columns: string[];
    if (fields.length > 0) {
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

    // Save to local filesystem
    const dir = await ensureExportsDir(shopDomain);
    const filename = `${jobId}.${format}`;
    const filePath = join(dir, filename);
    await writeFile(filePath, csvBuffer);

    // Update job
    await Job.updateOne(
      { jobId },
      {
        status: JOB_STATUSES.COMPLETED,
        completedAt: new Date(),
        resultFile: { s3Key: filePath, size: csvBuffer.length },
        "progress.totalRows": rows.length,
        "progress.processedRows": rows.length,
        "progress.successRows": rows.length,
        "progress.percentage": 100,
      },
    );

    await Shop.updateOne(
      { shopDomain },
      {
        $inc: { "stats.totalRowsProcessed": rows.length },
      },
    );

    await JobLog.create({
      jobId,
      shopDomain,
      level: "info",
      message: `Export completed: ${rows.length} rows`,
    });

    console.log(`[ExportWorker] Job ${jobId} completed: ${rows.length} rows`);
  } catch (error: any) {
    console.error(`[ExportWorker] Job ${jobId} failed:`, error);

    await Job.updateOne(
      { jobId },
      {
        status: JOB_STATUSES.FAILED,
        completedAt: new Date(),
        $push: {
          errors: { row: 0, field: "", message: error.message },
        },
      },
    );

    await JobLog.create({
      jobId,
      shopDomain,
      level: "error",
      message: `Export failed: ${error.message}`,
    });

    throw error;
  }
}

async function exportProducts(
  shopDomain: string,
  fields: string[],
  filters: Record<string, any>,
  rows: Record<string, string>[],
  jobId: string,
) {
  let hasNextPage = true;
  let cursor: string | null = null;
  let totalFetched = 0;

  while (hasNextPage) {
    const variables: Record<string, any> = { first: 50 };
    if (cursor) variables.after = cursor;

    // Build query filter string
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
      totalFetched++;
    }

    hasNextPage = products.pageInfo.hasNextPage;
    if (products.edges.length > 0) {
      cursor = products.edges[products.edges.length - 1].cursor;
    }

    // Update progress periodically
    if (totalFetched % 100 === 0) {
      await Job.updateOne(
        { jobId },
        { "progress.processedRows": totalFetched },
      );
    }
  }
}

export function createExportWorker() {
  const worker = new Worker(QUEUE_NAMES.EXPORT, processExport, {
    connection: getRedisConnection(),
    concurrency: 2,
    limiter: { max: 5, duration: 1000 },
  });

  worker.on("completed", (job) => {
    console.log(`[ExportWorker] BullMQ job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[ExportWorker] BullMQ job ${job?.id} failed:`, err.message);
  });

  console.log("[ExportWorker] Worker started");
  return worker;
}
