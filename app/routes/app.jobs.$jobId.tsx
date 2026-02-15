import { useState, useEffect, useCallback } from "react";
import { json } from "@remix-run/node";
import type { LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
  Badge,
  ProgressBar,
  Banner,
  DataTable,
  Divider,
  Box,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import { connectMongo } from "~/db.mongo.server";
import { Job } from "~/models/job.model";
import { JobLog } from "~/models/job-log.model";
import { RESOURCE_LABELS } from "~/utils/constants";

export async function loader({ request, params }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;
  const { jobId } = params;

  await connectMongo();

  const job = await Job.findOne({ jobId, shopDomain }).lean();
  if (!job) {
    throw new Response("Job not found", { status: 404 });
  }

  const logs = await JobLog.find({ jobId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return json({
    job: {
      jobId: job.jobId,
      type: job.type,
      status: job.status,
      resourceType: job.resourceType,
      format: job.format,
      sourceFile: job.sourceFile,
      resultFile: job.resultFile,
      progress: job.progress,
      options: job.options,
      errors: (job.errors || []).slice(0, 50),
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
    },
    logs: logs.map((l) => ({
      level: l.level,
      message: l.message,
      createdAt: l.createdAt,
    })),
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

export default function JobDetailPage() {
  const { job, logs } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [progress, setProgress] = useState(job.progress);
  const [status, setStatus] = useState(job.status);
  const [cancelling, setCancelling] = useState(false);

  const isActive = status === "processing" || status === "queued";

  // SSE for real-time progress
  useEffect(() => {
    if (!isActive) return;

    const eventSource = new EventSource(
      `/api/jobs/${job.jobId}/progress`,
    );

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setProgress(data);
        if (data.status) setStatus(data.status);
        if (
          data.status === "completed" ||
          data.status === "failed" ||
          data.status === "cancelled"
        ) {
          eventSource.close();
        }
      } catch {}
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => eventSource.close();
  }, [job.jobId, isActive]);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await fetch(`/api/jobs/${job.jobId}`, { method: "DELETE" });
      setStatus("cancelled");
    } catch {}
    setCancelling(false);
  };

  const handleDownload = () => {
    window.open(`/api/exports/${job.jobId}/download`, "_blank");
  };

  return (
    <Page
      title={`Job ${job.jobId}`}
      backAction={{ onAction: () => navigate("/app/jobs") }}
      secondaryActions={
        isActive
          ? [
              {
                content: "Cancel Job",
                destructive: true,
                loading: cancelling,
                onAction: handleCancel,
              },
            ]
          : []
      }
    >
      <BlockStack gap="500">
        {status === "failed" && (
          <Banner tone="critical">
            This job has failed. Check the error log below for details.
          </Banner>
        )}

        {status === "completed" && (
          <Banner tone="success">
            Job completed successfully!
            {job.type === "export" && job.resultFile && (
              <>
                {" "}
                <Button variant="plain" onClick={handleDownload}>
                  Download export file
                </Button>
              </>
            )}
          </Banner>
        )}

        <Layout>
          <Layout.Section>
            {/* Progress */}
            <Card>
              <BlockStack gap="400">
                <InlineStack align="space-between">
                  <Text as="h2" variant="headingMd">
                    Progress
                  </Text>
                  <StatusBadge status={status} />
                </InlineStack>

                <ProgressBar
                  progress={progress?.percentage ?? 0}
                  tone={status === "failed" ? "critical" : "primary"}
                  size="small"
                />

                <InlineStack gap="400">
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">
                      Processed
                    </Text>
                    <Text as="p" variant="headingSm">
                      {progress?.processedRows ?? 0} / {progress?.totalRows ?? 0}
                    </Text>
                  </BlockStack>
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">
                      Success
                    </Text>
                    <Text as="p" variant="headingSm">
                      {progress?.successRows ?? 0}
                    </Text>
                  </BlockStack>
                  <BlockStack gap="100">
                    <Text as="p" variant="bodySm" tone="subdued">
                      Errors
                    </Text>
                    <Text as="p" variant="headingSm">
                      {progress?.errorRows ?? 0}
                    </Text>
                  </BlockStack>
                </InlineStack>
              </BlockStack>
            </Card>

            {/* Job Details */}
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Details
                </Text>
                <BlockStack gap="200">
                  <InlineStack gap="200">
                    <Text as="span" variant="bodySm" tone="subdued">
                      Type:
                    </Text>
                    <Text as="span" variant="bodySm">
                      {job.type}
                    </Text>
                  </InlineStack>
                  <InlineStack gap="200">
                    <Text as="span" variant="bodySm" tone="subdued">
                      Resource:
                    </Text>
                    <Text as="span" variant="bodySm">
                      {RESOURCE_LABELS[job.resourceType as keyof typeof RESOURCE_LABELS] ||
                        job.resourceType}
                    </Text>
                  </InlineStack>
                  <InlineStack gap="200">
                    <Text as="span" variant="bodySm" tone="subdued">
                      Format:
                    </Text>
                    <Text as="span" variant="bodySm">
                      {job.format?.toUpperCase()}
                    </Text>
                  </InlineStack>
                  {job.sourceFile?.originalName && (
                    <InlineStack gap="200">
                      <Text as="span" variant="bodySm" tone="subdued">
                        File:
                      </Text>
                      <Text as="span" variant="bodySm">
                        {job.sourceFile.originalName} (
                        {((job.sourceFile.size || 0) / 1024).toFixed(1)} KB)
                      </Text>
                    </InlineStack>
                  )}
                  <InlineStack gap="200">
                    <Text as="span" variant="bodySm" tone="subdued">
                      Created:
                    </Text>
                    <Text as="span" variant="bodySm">
                      {new Date(job.createdAt).toLocaleString()}
                    </Text>
                  </InlineStack>
                  {job.startedAt && (
                    <InlineStack gap="200">
                      <Text as="span" variant="bodySm" tone="subdued">
                        Started:
                      </Text>
                      <Text as="span" variant="bodySm">
                        {new Date(job.startedAt).toLocaleString()}
                      </Text>
                    </InlineStack>
                  )}
                  {job.completedAt && (
                    <InlineStack gap="200">
                      <Text as="span" variant="bodySm" tone="subdued">
                        Completed:
                      </Text>
                      <Text as="span" variant="bodySm">
                        {new Date(job.completedAt).toLocaleString()}
                      </Text>
                    </InlineStack>
                  )}
                </BlockStack>
              </BlockStack>
            </Card>

            {/* Errors */}
            {job.errors && job.errors.length > 0 && (
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Errors ({job.errors.length})
                  </Text>
                  <DataTable
                    columnContentTypes={["numeric", "text", "text"]}
                    headings={["Row", "Field", "Message"]}
                    rows={job.errors.map((e: any) => [
                      e.row,
                      e.field || "-",
                      e.message,
                    ])}
                  />
                </BlockStack>
              </Card>
            )}

            {/* Logs */}
            {logs.length > 0 && (
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Activity Log
                  </Text>
                  <DataTable
                    columnContentTypes={["text", "text", "text"]}
                    headings={["Level", "Message", "Time"]}
                    rows={logs.map((l: any) => [
                      l.level,
                      l.message,
                      new Date(l.createdAt).toLocaleString(),
                    ])}
                  />
                </BlockStack>
              </Card>
            )}
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
