import { json } from "@remix-run/node";
import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigate, useSearchParams } from "@remix-run/react";
import {
  Page,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
  Badge,
  DataTable,
  Select,
  Filters,
  EmptyState,
  Pagination,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import { connectMongo } from "~/db.mongo.server";
import { Job } from "~/models/job.model";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const url = new URL(request.url);

  const page = parseInt(url.searchParams.get("page") || "1");
  const limit = parseInt(url.searchParams.get("limit") || "20");
  const type = url.searchParams.get("type") || "";
  const status = url.searchParams.get("status") || "";
  const resourceType = url.searchParams.get("resourceType") || "";

  await connectMongo();

  const filter: Record<string, any> = { shopDomain };
  if (type) filter.type = type;
  if (status) filter.status = status;
  if (resourceType) filter.resourceType = resourceType;

  const [jobs, total] = await Promise.all([
    Job.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Job.countDocuments(filter),
  ]);

  return json({
    jobs: jobs.map((j) => ({
      jobId: j.jobId,
      type: j.type,
      status: j.status,
      resourceType: j.resourceType,
      format: j.format,
      progress: j.progress,
      sourceFile: j.sourceFile,
      createdAt: j.createdAt,
      completedAt: j.completedAt,
    })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  });
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { tone: any; label: string }> = {
    pending: { tone: "info", label: "Pending" },
    queued: { tone: "info", label: "Queued" },
    processing: { tone: "attention", label: "Processing" },
    completed: { tone: "success", label: "Completed" },
    failed: { tone: "critical", label: "Failed" },
    cancelled: { tone: undefined, label: "Cancelled" },
  };
  const s = map[status] || { tone: undefined, label: status };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export default function JobsPage() {
  const { jobs, total, page, totalPages } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const typeFilter = searchParams.get("type") || "";
  const statusFilter = searchParams.get("status") || "";

  const updateFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.set("page", "1");
    setSearchParams(params);
  };

  return (
    <Page
      title="Jobs"
      backAction={{ onAction: () => navigate("/app") }}
    >
      <BlockStack gap="500">
        <Card>
          <BlockStack gap="400">
            <InlineStack gap="300">
              <Select
                label="Type"
                labelInline
                options={[
                  { value: "", label: "All types" },
                  { value: "import", label: "Import" },
                  { value: "export", label: "Export" },
                  { value: "backup", label: "Backup" },
                ]}
                value={typeFilter}
                onChange={(val) => updateFilter("type", val)}
              />
              <Select
                label="Status"
                labelInline
                options={[
                  { value: "", label: "All statuses" },
                  { value: "pending", label: "Pending" },
                  { value: "queued", label: "Queued" },
                  { value: "processing", label: "Processing" },
                  { value: "completed", label: "Completed" },
                  { value: "failed", label: "Failed" },
                  { value: "cancelled", label: "Cancelled" },
                ]}
                value={statusFilter}
                onChange={(val) => updateFilter("status", val)}
              />
            </InlineStack>

            {jobs.length > 0 ? (
              <DataTable
                columnContentTypes={[
                  "text",
                  "text",
                  "text",
                  "text",
                  "text",
                  "text",
                  "text",
                ]}
                headings={[
                  "Job ID",
                  "Type",
                  "Resource",
                  "Status",
                  "Progress",
                  "File",
                  "Created",
                ]}
                rows={jobs.map((job) => [
                  <Button
                    key={job.jobId}
                    variant="plain"
                    onClick={() => navigate(`/app/jobs/${job.jobId}`)}
                  >
                    {job.jobId.slice(0, 16)}
                  </Button>,
                  job.type,
                  job.resourceType,
                  <StatusBadge key={`s-${job.jobId}`} status={job.status} />,
                  `${job.progress?.successRows ?? 0}/${job.progress?.totalRows ?? 0}`,
                  job.sourceFile?.originalName || "-",
                  new Date(job.createdAt).toLocaleString(),
                ])}
              />
            ) : (
              <EmptyState
                heading="No jobs found"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
              >
                <p>No jobs match your current filters.</p>
              </EmptyState>
            )}

            {totalPages > 1 && (
              <InlineStack align="center">
                <Pagination
                  hasPrevious={page > 1}
                  hasNext={page < totalPages}
                  onPrevious={() => updateFilter("page", String(page - 1))}
                  onNext={() => updateFilter("page", String(page + 1))}
                />
              </InlineStack>
            )}

            <Text as="p" variant="bodySm" tone="subdued" alignment="center">
              {total} total jobs
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
