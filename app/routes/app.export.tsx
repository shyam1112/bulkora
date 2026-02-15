import { useState } from "react";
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
  Select,
  Checkbox,
  Banner,
  Divider,
  ChoiceList,
  TextField,
  Box,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import {
  SHOPIFY_PRODUCT_FIELDS,
  FILE_FORMATS,
} from "~/utils/constants";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return json({ shopDomain: session.shop });
}

export default function ExportPage() {
  const { shopDomain } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const [resourceType, setResourceType] = useState("products");
  const [format, setFormat] = useState("csv");
  const [selectedFields, setSelectedFields] = useState<string[]>([
    ...SHOPIFY_PRODUCT_FIELDS,
  ]);
  const [selectAll, setSelectAll] = useState(true);
  const [includeMetafields, setIncludeMetafields] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [vendorFilter, setVendorFilter] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const resourceOptions = [
    { value: "products", label: "Products" },
  ];

  const formatOptions = [
    { value: "csv", label: "CSV" },
    { value: "xlsx", label: "Excel (XLSX)" },
  ];

  const handleSelectAll = (checked: boolean) => {
    setSelectAll(checked);
    setSelectedFields(checked ? [...SHOPIFY_PRODUCT_FIELDS] : []);
  };

  const handleFieldToggle = (field: string) => {
    setSelectedFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field],
    );
  };

  const handleStartExport = async () => {
    setSubmitting(true);
    setError("");

    try {
      const filters: Record<string, string> = {};
      if (statusFilter) filters.status = statusFilter;
      if (vendorFilter) filters.vendor = vendorFilter;

      // When includeMetafields is on, pass empty fields so backend
      // dynamically discovers all columns including metafields
      const res = await fetch("/api/export/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceType,
          format,
          fields: includeMetafields ? [] : selectedFields,
          filters,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Export failed");
      }

      // Trigger browser download
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${resourceType}-export-${Date.now()}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || "Failed to export");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Page
      title="Export Data"
      backAction={{ onAction: () => navigate("/app") }}
    >
      <BlockStack gap="500">
        {error && (
          <Banner tone="critical" onDismiss={() => setError("")}>
            {error}
          </Banner>
        )}

        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Export Settings
                </Text>

                <Select
                  label="Resource Type"
                  options={resourceOptions}
                  value={resourceType}
                  onChange={setResourceType}
                />

                <Select
                  label="File Format"
                  options={formatOptions}
                  value={format}
                  onChange={setFormat}
                />
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Fields to Export
                </Text>

                <Checkbox
                  label="Include all metafields"
                  checked={includeMetafields}
                  onChange={setIncludeMetafields}
                  helpText="Export all product and variant metafields as separate columns (Metafield: namespace.key). Recommended for store-to-store sync."
                />

                <Divider />

                {!includeMetafields && (
                  <>
                    <Checkbox
                      label="Select all standard fields"
                      checked={selectAll}
                      onChange={handleSelectAll}
                    />

                    <BlockStack gap="100">
                      {SHOPIFY_PRODUCT_FIELDS.map((field) => (
                        <Checkbox
                          key={field}
                          label={field}
                          checked={selectedFields.includes(field)}
                          onChange={() => handleFieldToggle(field)}
                        />
                      ))}
                    </BlockStack>
                  </>
                )}

                {includeMetafields && (
                  <Banner tone="info">
                    All standard fields and all metafields will be exported. Each metafield becomes its own column (e.g. "Metafield: custom.color").
                  </Banner>
                )}
              </BlockStack>
            </Card>

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Filters (Optional)
                </Text>

                <Select
                  label="Product Status"
                  options={[
                    { value: "", label: "All statuses" },
                    { value: "active", label: "Active" },
                    { value: "draft", label: "Draft" },
                    { value: "archived", label: "Archived" },
                  ]}
                  value={statusFilter}
                  onChange={setStatusFilter}
                />

                <TextField
                  label="Vendor"
                  value={vendorFilter}
                  onChange={setVendorFilter}
                  placeholder="Filter by vendor name"
                  autoComplete="off"
                />
              </BlockStack>
            </Card>

            <Box paddingBlockStart="400">
              <InlineStack align="end" gap="300">
                <Button onClick={() => navigate("/app")}>Cancel</Button>
                <Button
                  variant="primary"
                  onClick={handleStartExport}
                  loading={submitting}
                  disabled={!includeMetafields && selectedFields.length === 0}
                >
                  Start Export
                </Button>
              </InlineStack>
            </Box>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
