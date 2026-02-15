import { importQueue } from "./index";

export interface ImportJobData {
  jobId: string;
  shopDomain: string;
  resourceType: string;
  format: string;
  s3Key: string;
  fieldMapping: Record<string, string>;
  metafieldMapping?: Record<string, { column: string; type: string }>;
  options: {
    batchSize: number;
    updateExisting: boolean;
    dryRun: boolean;
    skipErrors: boolean;
  };
}

export async function enqueueImportJob(data: ImportJobData) {
  const job = await importQueue().add("import", data, {
    jobId: data.jobId,
    priority: 1,
  });
  console.log(`[ImportQueue] Job ${data.jobId} enqueued as BullMQ ${job.id}`);
  return job;
}
