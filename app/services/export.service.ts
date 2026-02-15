import { nanoid } from "nanoid";
import { Job } from "~/models/job.model";
import { JobLog } from "~/models/job-log.model";
import { Shop } from "~/models/shop.model";
import { enqueueExportJob } from "~/queues/export.queue";
import type { ExportJobData } from "~/queues/export.queue";
import { JOB_STATUSES } from "~/utils/constants";

export interface CreateExportJobInput {
  shopDomain: string;
  resourceType: string;
  format: string;
  fields: string[];
  filters?: Record<string, any>;
  options?: {
    batchSize?: number;
  };
}

export async function createExportJob(input: CreateExportJobInput) {
  const jobId = `exp_${nanoid(12)}`;

  const job = await Job.create({
    jobId,
    shopDomain: input.shopDomain,
    type: "export",
    status: JOB_STATUSES.PENDING,
    resourceType: input.resourceType,
    format: input.format,
    options: {
      batchSize: input.options?.batchSize ?? 250,
      exportFields: input.fields,
      exportFilters: input.filters ?? {},
    },
  });

  await JobLog.create({
    jobId,
    shopDomain: input.shopDomain,
    level: "info",
    message: `Export job created for ${input.resourceType}`,
  });

  const queueData: ExportJobData = {
    jobId,
    shopDomain: input.shopDomain,
    resourceType: input.resourceType,
    format: input.format,
    fields: input.fields,
    filters: input.filters ?? {},
    options: {
      batchSize: input.options?.batchSize ?? 250,
    },
  };

  const bullJob = await enqueueExportJob(queueData);

  await Job.updateOne(
    { jobId },
    { status: JOB_STATUSES.QUEUED, bullJobId: bullJob.id },
  );

  await Shop.updateOne(
    { shopDomain: input.shopDomain },
    {
      $inc: { "stats.totalExports": 1 },
      $set: { "stats.lastJobAt": new Date() },
    },
    { upsert: true },
  );

  return job;
}
