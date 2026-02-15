import { Worker, Job as BullJob } from "bullmq";
import { createReadStream } from "fs";
import { getRedisConnection, QUEUE_NAMES } from "~/queues/index";
import { Job } from "~/models/job.model";
import { JobLog } from "~/models/job-log.model";
import { Shop } from "~/models/shop.model";
import { createCSVParser } from "~/services/file-parser.service";
import { applyMapping } from "~/services/field-mapper.service";
import { validateRow } from "~/services/validator.service";
import { shopifyGraphQL } from "~/services/shopify-api.service";
import {
  mapRowToProductInput,
  findProductByHandle,
  PRODUCT_CREATE_MUTATION,
  PRODUCT_UPDATE_MUTATION,
  METAFIELDS_SET_MUTATION,
} from "~/lib/shopify/resources/products";
import { JOB_STATUSES } from "~/utils/constants";
import type { ImportJobData } from "~/queues/import.queue";
import pLimit from "p-limit";

async function processImport(bullJob: BullJob<ImportJobData>) {
  const { jobId, shopDomain, resourceType, s3Key, fieldMapping, metafieldMapping, options } =
    bullJob.data;

  console.log(`[ImportWorker] Processing job ${jobId}`);

  await Job.updateOne(
    { jobId },
    { status: JOB_STATUSES.PROCESSING, startedAt: new Date() },
  );

  await JobLog.create({
    jobId,
    shopDomain,
    level: "info",
    message: `Import started (updateExisting: ${options.updateExisting}, dryRun: ${options.dryRun})`,
  });

  let processedRows = 0;
  let successRows = 0;
  let errorRows = 0;
  let skippedRows = 0;
  const errors: Array<{ row: number; field: string; message: string }> = [];

  try {
    const stream = createReadStream(s3Key);
    const parser = createCSVParser(stream);
    const limit = pLimit(1); // sequential to avoid rate limits
    const batch: Array<{ rowNum: number; data: Record<string, string> }> = [];

    let rowNum = 0;
    for await (const row of parser) {
      // Check if cancelled every 50 rows
      if (processedRows % 50 === 0 && processedRows > 0) {
        const currentJob = await Job.findOne({ jobId }).lean();
        if (currentJob?.status === "cancelled") {
          await JobLog.create({
            jobId,
            shopDomain,
            level: "info",
            message: "Job cancelled during processing",
          });
          return;
        }
      }

      rowNum++;
      const mappedRow = applyMapping(row, fieldMapping);
      const validation = validateRow(mappedRow, resourceType);

      if (!validation.valid) {
        errorRows++;
        if (rowNum <= 5) {
          console.log(
            `[ImportWorker] Row ${rowNum} validation:`,
            JSON.stringify(validation.errors),
          );
        }
        errors.push(
          ...validation.errors.map((e) => ({
            row: rowNum,
            field: e.field,
            message: e.message,
          })),
        );
        processedRows++;
        if (!options.skipErrors) {
          throw new Error(
            `Validation failed at row ${rowNum}: ${validation.errors[0].message}`,
          );
        }
        continue;
      }

      batch.push({ rowNum, data: mappedRow });

      if (batch.length >= options.batchSize) {
        const results = await processBatch(
          batch.splice(0),
          shopDomain,
          resourceType,
          options,
          limit,
          metafieldMapping,
        );
        successRows += results.success;
        errorRows += results.errors.length;
        skippedRows += results.skipped;
        errors.push(...results.errors);
        processedRows +=
          results.success + results.errors.length + results.skipped;

        await Job.updateOne(
          { jobId },
          {
            "progress.processedRows": processedRows,
            "progress.successRows": successRows,
            "progress.errorRows": errorRows,
          },
        );
      }
    }

    // Process remaining
    if (batch.length > 0) {
      const results = await processBatch(
        batch,
        shopDomain,
        resourceType,
        options,
        limit,
        metafieldMapping,
      );
      successRows += results.success;
      errorRows += results.errors.length;
      skippedRows += results.skipped;
      errors.push(...results.errors);
      processedRows +=
        results.success + results.errors.length + results.skipped;
    }

    const finalStatus =
      errorRows > 0 && successRows === 0
        ? JOB_STATUSES.FAILED
        : JOB_STATUSES.COMPLETED;

    await Job.updateOne(
      { jobId },
      {
        status: finalStatus,
        completedAt: new Date(),
        "progress.processedRows": processedRows,
        "progress.successRows": successRows,
        "progress.errorRows": errorRows,
        "progress.percentage": 100,
        "progress.totalRows": processedRows,
        errors: errors.slice(0, 1000),
      },
    );

    await Shop.updateOne(
      { shopDomain },
      { $inc: { "stats.totalRowsProcessed": processedRows } },
    );

    const summary = `Import done: ${successRows} created/updated, ${errorRows} errors, ${skippedRows} skipped out of ${processedRows} rows`;
    await JobLog.create({ jobId, shopDomain, level: "info", message: summary });
    console.log(`[ImportWorker] Job ${jobId}: ${summary}`);
  } catch (error: any) {
    console.error(`[ImportWorker] Job ${jobId} failed:`, error.message);

    await Job.updateOne(
      { jobId },
      {
        status: JOB_STATUSES.FAILED,
        completedAt: new Date(),
        "progress.processedRows": processedRows,
        "progress.successRows": successRows,
        "progress.errorRows": errorRows,
        $push: {
          errors: { row: 0, field: "", message: error.message },
        },
      },
    );

    await JobLog.create({
      jobId,
      shopDomain,
      level: "error",
      message: `Import failed: ${error.message}`,
    });

    throw error;
  }
}

async function processBatch(
  batch: Array<{ rowNum: number; data: Record<string, string> }>,
  shopDomain: string,
  resourceType: string,
  options: ImportJobData["options"],
  limit: ReturnType<typeof pLimit>,
  metafieldMapping?: Record<string, { column: string; type: string }>,
): Promise<{
  success: number;
  skipped: number;
  errors: Array<{ row: number; field: string; message: string }>;
}> {
  let success = 0;
  let skipped = 0;
  const errors: Array<{ row: number; field: string; message: string }> = [];

  if (options.dryRun) {
    return { success: batch.length, skipped: 0, errors: [] };
  }

  const promises = batch.map((item) =>
    limit(async () => {
      try {
        if (resourceType === "products") {
          await processProductRow(item, shopDomain, options, errors, metafieldMapping);
          if (
            !errors.some((e) => e.row === item.rowNum)
          ) {
            success++;
          }
        }
      } catch (err: any) {
        console.error(
          `[ImportWorker] Row ${item.rowNum} exception:`,
          err.message,
        );
        errors.push({
          row: item.rowNum,
          field: "",
          message: err.message,
        });
      }
    }),
  );

  await Promise.all(promises);
  return { success, skipped, errors };
}

/**
 * Smart product import:
 * 1. Check if product exists by handle
 * 2. If exists → update product + set metafields
 * 3. If not exists → create product + set metafields
 */
async function processProductRow(
  item: { rowNum: number; data: Record<string, string> },
  shopDomain: string,
  options: ImportJobData["options"],
  errors: Array<{ row: number; field: string; message: string }>,
  metafieldMapping?: Record<string, { column: string; type: string }>,
) {
  const { product, variant, metafields: autoMetafields } = mapRowToProductInput(item.data);

  // Build manual metafields from metafieldMapping (user-selected column mappings)
  const manualMetafields: typeof autoMetafields = [];
  if (metafieldMapping) {
    for (const [nsKey, { column, type }] of Object.entries(metafieldMapping)) {
      const value = item.data[column];
      if (!value) continue;
      const dotIndex = nsKey.indexOf(".");
      if (dotIndex <= 0) continue;
      const namespace = nsKey.slice(0, dotIndex);
      const key = nsKey.slice(dotIndex + 1);
      manualMetafields.push({ namespace, key, value, type });
    }
  }

  // Merge: manual takes precedence over auto-detected
  const metafields = [
    ...autoMetafields.filter((mf) => {
      const k = `${mf.namespace}.${mf.key}`;
      return !manualMetafields.some((m) => `${m.namespace}.${m.key}` === k);
    }),
    ...manualMetafields,
  ];
  const handle = product.handle;

  // Don't send handle in the input when updating (causes "already in use" error)
  // Don't send options/variants in ProductInput (not supported in newer API)
  delete product.options;
  delete product.variants;

  console.log(
    `[ImportWorker] Row ${item.rowNum}: handle="${handle}", metafields=${metafields.length}, hasVariant=${!!variant}`,
  );

  let existingProduct: any = null;

  // Always check if product exists by handle for smart upsert
  if (handle) {
    existingProduct = await findProductByHandle(
      shopifyGraphQL,
      shopDomain,
      handle,
    );
  }

  let productId: string;

  if (existingProduct) {
    // UPDATE existing product
    const updateInput = { ...product, id: existingProduct.id };
    delete updateInput.handle; // Don't send handle on update

    const result = await shopifyGraphQL(
      shopDomain,
      PRODUCT_UPDATE_MUTATION,
      { input: updateInput },
    );

    const userErrors = result?.productUpdate?.userErrors || [];
    if (userErrors.length > 0) {
      console.log(
        `[ImportWorker] Row ${item.rowNum} update errors:`,
        JSON.stringify(userErrors),
      );
      errors.push({
        row: item.rowNum,
        field: userErrors[0].field?.join(".") ?? "",
        message: userErrors[0].message,
      });
      return;
    }

    productId = result.productUpdate.product.id;
    console.log(
      `[ImportWorker] Row ${item.rowNum}: Updated existing product ${productId}`,
    );
  } else {
    // CREATE new product
    const result = await shopifyGraphQL(
      shopDomain,
      PRODUCT_CREATE_MUTATION,
      { input: product },
    );

    const userErrors = result?.productCreate?.userErrors || [];
    if (userErrors.length > 0) {
      console.log(
        `[ImportWorker] Row ${item.rowNum} create errors:`,
        JSON.stringify(userErrors),
      );
      errors.push({
        row: item.rowNum,
        field: userErrors[0].field?.join(".") ?? "",
        message: userErrors[0].message,
      });
      return;
    }

    productId = result.productCreate.product.id;
    console.log(
      `[ImportWorker] Row ${item.rowNum}: Created new product ${productId}`,
    );
  }

  // Set metafields if any
  if (metafields.length > 0 && productId) {
    try {
      const metafieldsInput = metafields.map((mf) => ({
        ownerId: productId,
        namespace: mf.namespace,
        key: mf.key,
        value: mf.value,
        type: mf.type,
      }));

      const mfResult = await shopifyGraphQL(
        shopDomain,
        METAFIELDS_SET_MUTATION,
        { metafields: metafieldsInput },
      );

      const mfErrors = mfResult?.metafieldsSet?.userErrors || [];
      if (mfErrors.length > 0) {
        console.log(
          `[ImportWorker] Row ${item.rowNum} metafield errors:`,
          JSON.stringify(mfErrors),
        );
      } else {
        console.log(
          `[ImportWorker] Row ${item.rowNum}: Set ${metafields.length} metafield(s)`,
        );
      }
    } catch (mfErr: any) {
      console.log(
        `[ImportWorker] Row ${item.rowNum} metafield exception:`,
        mfErr.message,
      );
    }
  }
}

export function createImportWorker() {
  const worker = new Worker(QUEUE_NAMES.IMPORT, processImport, {
    connection: getRedisConnection(),
    concurrency: 2,
    limiter: { max: 5, duration: 1000 },
  });

  worker.on("completed", (job) => {
    console.log(`[ImportWorker] BullMQ job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[ImportWorker] BullMQ job ${job?.id} failed:`, err.message);
  });

  console.log("[ImportWorker] Worker started");
  return worker;
}
