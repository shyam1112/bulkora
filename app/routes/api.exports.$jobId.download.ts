import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { createReadableStreamFromReadable } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { connectMongo } from "~/db.mongo.server";
import { Job } from "~/models/index";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const { jobId } = params;

  if (!jobId) {
    return json({ error: "Job ID is required" }, { status: 400 });
  }

  try {
    await connectMongo();
    const job = await Job.findOne({ jobId, shopDomain }).lean();

    if (!job) {
      return json({ error: "Job not found" }, { status: 404 });
    }

    const jobData = job as any;

    if (jobData.status !== "completed") {
      return json({ error: "Job is not completed yet" }, { status: 400 });
    }

    const filePath = jobData.resultFile?.s3Key;
    if (!filePath) {
      return json({ error: "No result file available" }, { status: 404 });
    }

    // Verify file exists
    await stat(filePath);

    const filename = `${jobData.resourceType}-export-${jobId}.${jobData.format || "csv"}`;
    const contentType =
      jobData.format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "text/csv";

    const fileStream = createReadStream(filePath);
    const webStream = createReadableStreamFromReadable(fileStream);

    return new Response(webStream, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(jobData.resultFile.size || 0),
      },
    });
  } catch (error: any) {
    console.error("Download failed:", error);
    return json({ error: "Failed to download file" }, { status: 500 });
  }
}
