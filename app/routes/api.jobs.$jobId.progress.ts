import { type LoaderFunctionArgs } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { Job } from "~/models/index";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const { jobId } = params;

  if (!jobId) {
    return new Response("Job ID is required", { status: 400 });
  }

  // Verify the job exists and belongs to this shop
  const job = await Job.findOne({ jobId, shopDomain }).lean();
  if (!job) {
    return new Response("Job not found", { status: 404 });
  }

  const terminalStatuses = new Set(["completed", "failed", "cancelled"]);

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const sendEvent = (data: Record<string, any>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      const poll = async () => {
        try {
          const currentJob = await Job.findOne({ jobId, shopDomain }).lean();

          if (!currentJob) {
            sendEvent({ error: "Job not found" });
            controller.close();
            return;
          }

          const progress = (currentJob as any).progress || {};
          const status = (currentJob as any).status;

          sendEvent({
            processedRows: progress.processedRows || 0,
            totalRows: progress.totalRows || 0,
            percentage: progress.percentage || 0,
            status,
            successRows: progress.successRows || 0,
            errorRows: progress.errorRows || 0,
          });

          if (terminalStatuses.has(status)) {
            controller.close();
            return;
          }

          // Poll again after 1 second
          await new Promise((resolve) => setTimeout(resolve, 1000));
          await poll();
        } catch (error) {
          console.error("SSE polling error:", error);
          try {
            sendEvent({ error: "Internal server error" });
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      };

      await poll();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
