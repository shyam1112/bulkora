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
  DataTable,
  EmptyState,
  Icon,
  Box,
  InlineGrid,
} from "@shopify/polaris";
import {
  ImportIcon,
  ExportIcon,
  ClockIcon,
  CheckIcon,
  AlertTriangleIcon,
} from "@shopify/polaris-icons";
import { authenticate } from "~/shopify.server";
import { connectMongo } from "~/db.mongo.server";
import { Job } from "~/models/job.model";
import { Shop } from "~/models/shop.model";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  await connectMongo();

  const [recentJobs, stats, jobCounts] = await Promise.all([
    Job.find({ shopDomain })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    Shop.findOne({ shopDomain }).lean(),
    Job.aggregate([
      { $match: { shopDomain } },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const countsByStatus: Record<string, number> = {};
  for (const item of jobCounts) {
    countsByStatus[item._id] = item.count;
  }

  return json({
    shopDomain,
    recentJobs: recentJobs.map((j) => ({
      jobId: j.jobId,
      type: j.type,
      status: j.status,
      resourceType: j.resourceType,
      progress: j.progress,
      createdAt: j.createdAt,
      completedAt: j.completedAt,
    })),
    stats: {
      totalImports: stats?.stats?.totalImports ?? 0,
      totalExports: stats?.stats?.totalExports ?? 0,
      totalRowsProcessed: stats?.stats?.totalRowsProcessed ?? 0,
    },
    countsByStatus,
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

export default function Dashboard() {
  const { recentJobs, stats, countsByStatus } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const hasJobs = recentJobs.length > 0;

  return (
    <Page title="Dashboard">
      <BlockStack gap="500">
        <InlineGrid columns={{ xs: 1, sm: 2, md: 4 }} gap="400">
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm" tone="subdued">
                Total Imports
              </Text>
              <Text as="p" variant="headingLg">
                {stats.totalImports}
              </Text>
            </BlockStack>
          </Card>
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm" tone="subdued">
                Total Exports
              </Text>
              <Text as="p" variant="headingLg">
                {stats.totalExports}
              </Text>
            </BlockStack>
          </Card>
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm" tone="subdued">
                Rows Processed
              </Text>
              <Text as="p" variant="headingLg">
                {stats.totalRowsProcessed.toLocaleString()}
              </Text>
            </BlockStack>
          </Card>
          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm" tone="subdued">
                Active Jobs
              </Text>
              <Text as="p" variant="headingLg">
                {(countsByStatus.processing ?? 0) + (countsByStatus.queued ?? 0)}
              </Text>
            </BlockStack>
          </Card>
        </InlineGrid>

        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between">
              <Text as="h2" variant="headingMd">
                Quick Actions
              </Text>
            </InlineStack>
            <InlineStack gap="300">
              <Button
                variant="primary"
                icon={ImportIcon}
                onClick={() => navigate("/app/import")}
              >
                Import Data
              </Button>
              <Button
                icon={ExportIcon}
                onClick={() => navigate("/app/export")}
              >
                Export Data
              </Button>
              <Button onClick={() => navigate("/app/jobs")}>View All Jobs</Button>
            </InlineStack>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between">
              <Text as="h2" variant="headingMd">
                Recent Jobs
              </Text>
              {hasJobs && (
                <Button variant="plain" onClick={() => navigate("/app/jobs")}>
                  View all
                </Button>
              )}
            </InlineStack>

            {hasJobs ? (
              <DataTable
                columnContentTypes={[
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
                  "Created",
                ]}
                rows={recentJobs.map((job) => [
                  <Button
                    key={job.jobId}
                    variant="plain"
                    onClick={() => navigate(`/app/jobs/${job.jobId}`)}
                  >
                    {job.jobId.slice(0, 12)}
                  </Button>,
                  job.type,
                  job.resourceType,
                  <StatusBadge key={`s-${job.jobId}`} status={job.status} />,
                  `${job.progress?.successRows ?? 0}/${job.progress?.totalRows ?? 0}`,
                  new Date(job.createdAt).toLocaleDateString(),
                ])}
              />
            ) : (
              <EmptyState
                heading="No jobs yet"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
              >
                <p>
                  Get started by importing or exporting your Shopify data.
                </p>
              </EmptyState>
            )}
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
