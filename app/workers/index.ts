import { createImportWorker } from "./import.worker";
import { createExportWorker } from "./export.worker";

let workersStarted = false;

export function startWorkers() {
  if (workersStarted) return;
  workersStarted = true;

  console.log("[Workers] Starting all workers...");

  try {
    createImportWorker();
    createExportWorker();
    console.log("[Workers] All workers started successfully");
  } catch (error) {
    console.error("[Workers] Failed to start workers:", error);
  }
}
