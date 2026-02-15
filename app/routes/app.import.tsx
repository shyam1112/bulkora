import { useState, useCallback } from "react";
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
  DropZone,
  Banner,
  Checkbox,
  TextField,
  DataTable,
  ProgressBar,
  Badge,
  Divider,
  Box,
  Modal,
  Spinner,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import { SHOPIFY_PRODUCT_FIELDS } from "~/utils/constants";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return json({ shopDomain: session.shop });
}

type WizardStep = "upload" | "map" | "options" | "running";

export default function ImportPage() {
  const { shopDomain } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const [step, setStep] = useState<WizardStep>("upload");
  const [resourceType, setResourceType] = useState("products");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [s3Key, setS3Key] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<Record<string, string>[]>([]);
  const [fieldMapping, setFieldMapping] = useState<Record<string, string>>({});
  const [updateExisting, setUpdateExisting] = useState(false);
  const [dryRun, setDryRun] = useState(false);
  const [skipErrors, setSkipErrors] = useState(true);
  const [batchSize, setBatchSize] = useState("250");
  const [totalRows, setTotalRows] = useState(0);
  const [jobId, setJobId] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [metafieldModalOpen, setMetafieldModalOpen] = useState(false);
  const [metafieldDefs, setMetafieldDefs] = useState<
    Array<{ namespace: string; key: string; name: string; type: string; description: string }>
  >([]);
  const [metafieldMapping, setMetafieldMapping] = useState<
    Record<string, { column: string; type: string }>
  >({});
  const [loadingMetafields, setLoadingMetafields] = useState(false);

  const resourceOptions = [
    { value: "products", label: "Products" },
  ];

  const targetFieldOptions = [
    { value: "", label: "-- Skip this column --" },
    ...SHOPIFY_PRODUCT_FIELDS.map((f) => ({ value: f, label: f })),
  ];

  const handleDrop = useCallback(
    (_dropFiles: File[], acceptedFiles: File[]) => {
      if (acceptedFiles.length > 0) {
        setFile(acceptedFiles[0]);
        setError("");
      }
    },
    [],
  );

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const result = await res.json();
      if (result.error) throw new Error(result.error);

      setS3Key(result.filePath);
      setHeaders(result.headers);
      setPreviewRows(result.previewRows);
      setTotalRows(result.totalRows);

      // Auto-map fields
      const autoMapping: Record<string, string> = {};
      for (const header of result.headers) {
        const normalized = header.toLowerCase().trim();
        const match = SHOPIFY_PRODUCT_FIELDS.find(
          (f) => f.toLowerCase() === normalized,
        );
        if (match) autoMapping[header] = match;
      }
      setFieldMapping(autoMapping);

      setStep("map");
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleMappingChange = (sourceCol: string, targetField: string) => {
    setFieldMapping((prev) => ({
      ...prev,
      [sourceCol]: targetField,
    }));
  };

  const handleOpenMetafieldModal = async () => {
    setMetafieldModalOpen(true);
    if (metafieldDefs.length > 0) return; // already fetched
    setLoadingMetafields(true);
    try {
      const res = await fetch("/api/metafield-definitions");
      const data = await res.json();
      if (data.definitions) {
        setMetafieldDefs(data.definitions);
      }
    } catch (err: any) {
      console.error("Failed to fetch metafield definitions:", err);
    } finally {
      setLoadingMetafields(false);
    }
  };

  const handleMetafieldMappingChange = (nsKey: string, type: string, column: string) => {
    setMetafieldMapping((prev) => {
      if (!column) {
        const next = { ...prev };
        delete next[nsKey];
        return next;
      }
      return { ...prev, [nsKey]: { column, type } };
    });
  };

  const mappedMetafieldCount = Object.keys(metafieldMapping).length;

  const handleStartImport = async () => {
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "import",
          resourceType,
          format: file?.name.endsWith(".xlsx") ? "xlsx" : "csv",
          s3Key,
          originalName: file?.name,
          fileSize: file?.size,
          fieldMapping,
          metafieldMapping: mappedMetafieldCount > 0 ? metafieldMapping : undefined,
          totalRows,
          options: {
            batchSize: parseInt(batchSize),
            updateExisting,
            dryRun,
            skipErrors,
          },
        }),
      });

      const data = await res.json();
      if (data.error) throw new Error(data.error);

      const jobId = data.job?.jobId || data.jobId;
      setJobId(jobId);
      navigate(`/app/jobs/${jobId}`);
    } catch (err: any) {
      setError(err.message || "Failed to start import");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Page
      title="Import Data"
      backAction={{ onAction: () => navigate("/app") }}
    >
      <BlockStack gap="500">
        {error && (
          <Banner tone="critical" onDismiss={() => setError("")}>
            {error}
          </Banner>
        )}

        {/* Step indicator */}
        <Card>
          <InlineStack gap="400" align="center">
            <Badge tone={step === "upload" ? "info" : "success"}>
              1. Upload
            </Badge>
            <Badge
              tone={
                step === "map"
                  ? "info"
                  : step === "options" || step === "running"
                    ? "success"
                    : undefined
              }
            >
              2. Map Fields
            </Badge>
            <Badge
              tone={
                step === "options"
                  ? "info"
                  : step === "running"
                    ? "success"
                    : undefined
              }
            >
              3. Options
            </Badge>
            <Badge tone={step === "running" ? "info" : undefined}>
              4. Import
            </Badge>
          </InlineStack>
        </Card>

        {/* Step 1: Upload */}
        {step === "upload" && (
          <Layout>
            <Layout.Section>
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Upload File
                  </Text>

                  <Select
                    label="Resource Type"
                    options={resourceOptions}
                    value={resourceType}
                    onChange={setResourceType}
                  />

                  <DropZone
                    onDrop={handleDrop}
                    accept=".csv,.xlsx"
                    type="file"
                    allowMultiple={false}
                  >
                    {file ? (
                      <Box padding="400">
                        <BlockStack gap="200">
                          <Text as="p" variant="bodyMd" fontWeight="semibold">
                            {file.name}
                          </Text>
                          <Text as="p" variant="bodySm" tone="subdued">
                            {(file.size / 1024).toFixed(1)} KB
                          </Text>
                        </BlockStack>
                      </Box>
                    ) : (
                      <DropZone.FileUpload
                        actionTitle="Add file"
                        actionHint="Accepts CSV and XLSX files"
                      />
                    )}
                  </DropZone>

                  <InlineStack align="end">
                    <Button
                      variant="primary"
                      onClick={handleUpload}
                      loading={uploading}
                      disabled={!file}
                    >
                      Upload & Preview
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            </Layout.Section>
          </Layout>
        )}

        {/* Step 2: Map Fields */}
        {step === "map" && (
          <Layout>
            <Layout.Section>
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Map Fields
                  </Text>
                  <Text as="p" variant="bodySm" tone="subdued">
                    Map your CSV columns to Shopify fields. Unmapped columns
                    will be skipped.
                  </Text>

                  <BlockStack gap="300">
                    {headers.map((header) => (
                      <InlineStack key={header} gap="400" align="center" blockAlign="center">
                        <Box minWidth="200px">
                          <Text as="span" variant="bodyMd" fontWeight="semibold">
                            {header}
                          </Text>
                        </Box>
                        <Text as="span" variant="bodyMd">
                          →
                        </Text>
                        <Box minWidth="250px">
                          <Select
                            label=""
                            labelHidden
                            options={targetFieldOptions}
                            value={fieldMapping[header] || ""}
                            onChange={(val) => handleMappingChange(header, val)}
                          />
                        </Box>
                      </InlineStack>
                    ))}
                  </BlockStack>

                  {resourceType === "products" && (
                    <>
                      <Divider />
                      <InlineStack gap="300" align="start" blockAlign="center">
                        <Button onClick={handleOpenMetafieldModal}>
                          Map Metafields
                        </Button>
                        {mappedMetafieldCount > 0 && (
                          <Badge tone="info">
                            {`${mappedMetafieldCount} metafield${mappedMetafieldCount !== 1 ? "s" : ""} mapped`}
                          </Badge>
                        )}
                      </InlineStack>
                    </>
                  )}

                  <Divider />

                  <Text as="h3" variant="headingSm">
                    Preview ({previewRows.length} of {totalRows} rows)
                  </Text>
                  {previewRows.length > 0 && (
                    <DataTable
                      columnContentTypes={headers.map(() => "text" as const)}
                      headings={headers}
                      rows={previewRows.map((row) =>
                        headers.map((h) => row[h] || ""),
                      )}
                      truncate
                    />
                  )}

                  <InlineStack align="end" gap="300">
                    <Button onClick={() => setStep("upload")}>Back</Button>
                    <Button variant="primary" onClick={() => setStep("options")}>
                      Next: Options
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            </Layout.Section>
          </Layout>
        )}

        {/* Step 3: Options */}
        {step === "options" && (
          <Layout>
            <Layout.Section>
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Import Options
                  </Text>

                  <TextField
                    label="Batch Size"
                    type="number"
                    value={batchSize}
                    onChange={setBatchSize}
                    helpText="Number of rows to process per batch (1-1000)"
                    autoComplete="off"
                  />

                  <Checkbox
                    label="Update existing records"
                    checked={updateExisting}
                    onChange={setUpdateExisting}
                    helpText="If a matching record exists (by Handle/ID), update it instead of creating a new one"
                  />

                  <Checkbox
                    label="Skip errors and continue"
                    checked={skipErrors}
                    onChange={setSkipErrors}
                    helpText="Continue processing even if some rows fail"
                  />

                  <Checkbox
                    label="Dry run (preview only)"
                    checked={dryRun}
                    onChange={setDryRun}
                    helpText="Validate all rows without making any changes to your store"
                  />

                  <Divider />

                  <BlockStack gap="200">
                    <Text as="p" variant="bodySm">
                      <strong>Resource:</strong>{" "}
                      Products
                    </Text>
                    <Text as="p" variant="bodySm">
                      <strong>File:</strong> {file?.name}
                    </Text>
                    <Text as="p" variant="bodySm">
                      <strong>Total rows:</strong> {totalRows}
                    </Text>
                    <Text as="p" variant="bodySm">
                      <strong>Mapped fields:</strong>{" "}
                      {Object.values(fieldMapping).filter(Boolean).length} of{" "}
                      {headers.length}
                    </Text>
                    {mappedMetafieldCount > 0 && (
                      <Text as="p" variant="bodySm">
                        <strong>Mapped metafields:</strong> {mappedMetafieldCount}
                      </Text>
                    )}
                  </BlockStack>

                  <InlineStack align="end" gap="300">
                    <Button onClick={() => setStep("map")}>Back</Button>
                    <Button
                      variant="primary"
                      onClick={handleStartImport}
                      loading={submitting}
                    >
                      {dryRun ? "Start Dry Run" : "Start Import"}
                    </Button>
                  </InlineStack>
                </BlockStack>
              </Card>
            </Layout.Section>
          </Layout>
        )}
        {/* Metafield Mapping Modal */}
        <Modal
          open={metafieldModalOpen}
          onClose={() => setMetafieldModalOpen(false)}
          title="Map Metafields"
          primaryAction={{
            content: "Done",
            onAction: () => setMetafieldModalOpen(false),
          }}
          secondaryActions={[
            {
              content: "Clear all",
              onAction: () => setMetafieldMapping({}),
              destructive: true,
            },
          ]}
        >
          <Modal.Section>
            {loadingMetafields ? (
              <InlineStack align="center" gap="300">
                <Spinner size="small" />
                <Text as="p" variant="bodyMd">
                  Loading metafield definitions...
                </Text>
              </InlineStack>
            ) : metafieldDefs.length === 0 ? (
              <Banner tone="info">
                No metafield definitions found for products in your store. Create
                metafield definitions in Shopify admin first.
              </Banner>
            ) : (
              <BlockStack gap="400">
                <Text as="p" variant="bodySm" tone="subdued">
                  Select a CSV column for each metafield you want to import.
                  Leave empty to skip.
                </Text>
                {metafieldDefs.map((def) => {
                  const nsKey = `${def.namespace}.${def.key}`;
                  const csvColumnOptions = [
                    { value: "", label: "-- Skip --" },
                    ...headers.map((h) => ({ value: h, label: h })),
                  ];
                  return (
                    <InlineStack key={nsKey} gap="400" align="space-between" blockAlign="center">
                      <Box minWidth="280px">
                        <BlockStack gap="100">
                          <Text as="span" variant="bodyMd" fontWeight="semibold">
                            {def.name || nsKey}
                          </Text>
                          <Text as="span" variant="bodySm" tone="subdued">
                            {nsKey} ({def.type})
                          </Text>
                        </BlockStack>
                      </Box>
                      <Box minWidth="250px">
                        <Select
                          label=""
                          labelHidden
                          options={csvColumnOptions}
                          value={metafieldMapping[nsKey]?.column || ""}
                          onChange={(val) => handleMetafieldMappingChange(nsKey, def.type, val)}
                        />
                      </Box>
                    </InlineStack>
                  );
                })}
              </BlockStack>
            )}
          </Modal.Section>
        </Modal>
      </BlockStack>
    </Page>
  );
}
