import { nanoid } from "nanoid";
import { Job } from "~/models/job.model";
import { JobLog } from "~/models/job-log.model";
import { Shop } from "~/models/shop.model";
import { enqueueImportJob } from "~/queues/import.queue";
import type { ImportJobData } from "~/queues/import.queue";
import { JOB_STATUSES } from "~/utils/constants";

export interface CreateImportJobInput {
  shopDomain: string;
  resourceType: string;
  format: string;
  s3Key: string;
  originalName: string;
  fileSize: number;
  fieldMapping: Record<string, string>;
  metafieldMapping?: Record<string, { column: string; type: string }>;
  totalRows: number;
  options?: {
    batchSize?: number;
    updateExisting?: boolean;
    dryRun?: boolean;
    skipErrors?: boolean;
  };
}

export async function createImportJob(input: CreateImportJobInput) {
  const jobId = `imp_${nanoid(12)}`;

  const job = await Job.create({
    jobId,
    shopDomain: input.shopDomain,
    type: "import",
    status: JOB_STATUSES.PENDING,
    resourceType: input.resourceType,
    format: input.format,
    sourceFile: {
      s3Key: input.s3Key,
      originalName: input.originalName,
      size: input.fileSize,
    },
    progress: {
      totalRows: input.totalRows,
    },
    options: {
      batchSize: input.options?.batchSize ?? 250,
      fieldMapping: input.fieldMapping,
      metafieldMapping: input.metafieldMapping,
      updateExisting: input.options?.updateExisting ?? false,
      dryRun: input.options?.dryRun ?? false,
      skipErrors: input.options?.skipErrors ?? true,
    },
  });

  await JobLog.create({
    jobId,
    shopDomain: input.shopDomain,
    level: "info",
    message: `Import job created for ${input.resourceType} from ${input.originalName}`,
  });

  const queueData: ImportJobData = {
    jobId,
    shopDomain: input.shopDomain,
    resourceType: input.resourceType,
    format: input.format,
    s3Key: input.s3Key,
    fieldMapping: input.fieldMapping,
    metafieldMapping: input.metafieldMapping,
    options: {
      batchSize: input.options?.batchSize ?? 250,
      updateExisting: input.options?.updateExisting ?? false,
      dryRun: input.options?.dryRun ?? false,
      skipErrors: input.options?.skipErrors ?? true,
    },
  };

  const bullJob = await enqueueImportJob(queueData);

  await Job.updateOne(
    { jobId },
    { status: JOB_STATUSES.QUEUED, bullJobId: bullJob.id },
  );

  await Shop.updateOne(
    { shopDomain: input.shopDomain },
    {
      $inc: { "stats.totalImports": 1 },
      $set: { "stats.lastJobAt": new Date() },
    },
    { upsert: true },
  );

  return job;
}

export async function cancelImportJob(jobId: string) {
  const job = await Job.findOne({ jobId });
  if (!job) throw new Error("Job not found");
  if (job.status === "completed" || job.status === "cancelled") {
    throw new Error(`Job is already ${job.status}`);
  }

  await Job.updateOne(
    { jobId },
    { status: JOB_STATUSES.CANCELLED, completedAt: new Date() },
  );

  await JobLog.create({
    jobId,
    shopDomain: job.shopDomain,
    level: "info",
    message: "Job cancelled by user",
  });

  return { success: true };
}
