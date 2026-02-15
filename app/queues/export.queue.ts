import { exportQueue } from "./index";

export interface ExportJobData {
  jobId: string;
  shopDomain: string;
  resourceType: string;
  format: string;
  fields: string[];
  filters: Record<string, any>;
  options: {
    batchSize: number;
  };
}

export async function enqueueExportJob(data: ExportJobData) {
  const job = await exportQueue().add("export", data, {
    jobId: data.jobId,
    priority: 1,
  });
  console.log(`[ExportQueue] Job ${data.jobId} enqueued as BullMQ ${job.id}`);
  return job;
}
