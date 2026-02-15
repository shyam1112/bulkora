import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { Job } from "~/models/index";
import { createImportJob } from "~/services/import.service";
import { createExportJob } from "~/services/export.service";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  const url = new URL(request.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(
    100,
    Math.max(1, parseInt(url.searchParams.get("limit") || "20", 10)),
  );
  const type = url.searchParams.get("type");
  const status = url.searchParams.get("status");
  const resourceType = url.searchParams.get("resourceType");

  const filter: Record<string, any> = { shopDomain };

  if (type) {
    filter.type = type;
  }
  if (status) {
    filter.status = status;
  }
  if (resourceType) {
    filter.resourceType = resourceType;
  }

  const skip = (page - 1) * limit;

  const [jobs, total] = await Promise.all([
    Job.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Job.countDocuments(filter),
  ]);

  return json({
    jobs,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, { status: 405 });
  }

  try {
    const body = await request.json();
    const { type } = body;

    if (type === "import") {
      const {
        resourceType,
        format,
        s3Key,
        originalName,
        fileSize,
        fieldMapping,
        metafieldMapping,
        totalRows,
        options,
      } = body;

      if (!resourceType || !format || !s3Key || !originalName || !fieldMapping) {
        return json(
          { error: "Missing required fields for import job" },
          { status: 400 },
        );
      }

      const job = await createImportJob({
        shopDomain,
        resourceType,
        format,
        s3Key,
        originalName,
        fileSize: fileSize || 0,
        fieldMapping,
        metafieldMapping,
        totalRows: totalRows || 0,
        options,
      });

      return json({ job }, { status: 201 });
    }

    if (type === "export") {
      const { resourceType, format, fields, filters, options } = body;

      if (!resourceType || !format || !fields) {
        return json(
          { error: "Missing required fields for export job" },
          { status: 400 },
        );
      }

      const job = await createExportJob({
        shopDomain,
        resourceType,
        format,
        fields,
        filters,
        options,
      });

      return json({ job }, { status: 201 });
    }

    return json(
      { error: "Invalid job type. Must be 'import' or 'export'" },
      { status: 400 },
    );
  } catch (error) {
    console.error("Job creation failed:", error);
    const message =
      error instanceof Error ? error.message : "Failed to create job";
    return json({ error: message }, { status: 500 });
  }
}
