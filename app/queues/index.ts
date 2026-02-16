import { Queue } from "bullmq";
import IORedis from "ioredis";

let connection: IORedis | null = null;

export function getRedisConnection(): IORedis {
  if (!connection) {
    const url = process.env.REDIS_URL || "redis://localhost:6379";
    connection = new IORedis(url, {
      maxRetriesPerRequest: null,
      tls: url.startsWith("rediss://") ? {} : undefined,
    });
    connection.on("error", (err) => console.error("[Redis] Error:", err));
    connection.on("connect", () => console.log("[Redis] Connected"));
  }
  return connection;
}

export const QUEUE_NAMES = {
  IMPORT: "bulkora-import",
  EXPORT: "bulkora-export",
  MIGRATION: "bulkora-migration",
  BACKUP: "bulkora-backup",
  SCHEDULED: "bulkora-scheduled",
} as const;

const queues = new Map<string, Queue>();

function getOrCreateQueue(name: string): Queue {
  if (!queues.has(name)) {
    queues.set(
      name,
      new Queue(name, {
        connection: getRedisConnection(),
        defaultJobOptions: {
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 50 },
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
        },
      }),
    );
  }
  return queues.get(name)!;
}

export const importQueue = () => getOrCreateQueue(QUEUE_NAMES.IMPORT);
export const exportQueue = () => getOrCreateQueue(QUEUE_NAMES.EXPORT);
export const migrationQueue = () => getOrCreateQueue(QUEUE_NAMES.MIGRATION);
export const backupQueue = () => getOrCreateQueue(QUEUE_NAMES.BACKUP);
export const scheduledQueue = () => getOrCreateQueue(QUEUE_NAMES.SCHEDULED);
