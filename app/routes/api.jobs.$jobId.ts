import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { Job } from "~/models/index";
import { cancelImportJob } from "~/services/import.service";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const { jobId } = params;

  if (!jobId) {
    return json({ error: "Job ID is required" }, { status: 400 });
  }

  const job = await Job.findOne({ jobId, shopDomain }).lean();

  if (!job) {
    return json({ error: "Job not found" }, { status: 404 });
  }

  return json({ job });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const { jobId } = params;

  if (request.method !== "DELETE") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  if (!jobId) {
    return json({ error: "Job ID is required" }, { status: 400 });
  }

  try {
    // Verify the job belongs to this shop
    const job = await Job.findOne({ jobId, shopDomain }).lean();

    if (!job) {
      return json({ error: "Job not found" }, { status: 404 });
    }

    const result = await cancelImportJob(jobId);
    return json(result);
  } catch (error) {
    console.error("Job cancellation failed:", error);
    const message =
      error instanceof Error ? error.message : "Failed to cancel job";
    return json({ error: message }, { status: 500 });
  }
}
