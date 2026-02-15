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
  TextField,
  Select,
  Button,
  Banner,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  await authenticate.admin(request);
  return json({});
}

const ISSUE_TYPE_OPTIONS = [
  { value: "", label: "-- Select an issue type --" },
  { value: "Import Issue", label: "Import Issue" },
  { value: "Export Issue", label: "Export Issue" },
  { value: "Data Sync Issue", label: "Data Sync Issue" },
  { value: "Performance Issue", label: "Performance Issue" },
  { value: "Bug Report", label: "Bug Report" },
  { value: "Other", label: "Other" },
];

export default function TroubleshootPage() {
  useLoaderData<typeof loader>();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [issueType, setIssueType] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const canSubmit = name && email && issueType && message;

  const handleSubmit = async () => {
    setSubmitting(true);
    setError("");
    setSuccess(false);

    try {
      const res = await fetch("/api/troubleshoot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, issueType, message }),
      });

      const data = await res.json();
      if (data.error) throw new Error(data.error);

      setSuccess(true);
      setName("");
      setEmail("");
      setIssueType("");
      setMessage("");
    } catch (err: any) {
      setError(err.message || "Failed to submit. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Page
      title="Contact Us"
      backAction={{ onAction: () => navigate("/app") }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="500">
            {success && (
              <Banner
                tone="success"
                onDismiss={() => setSuccess(false)}
              >
                Your message has been sent successfully. We'll get back to you
                soon.
              </Banner>
            )}

            {error && (
              <Banner tone="critical" onDismiss={() => setError("")}>
                {error}
              </Banner>
            )}

            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Contact Support
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Having trouble? Fill out the form below and we'll help you
                  resolve your issue.
                </Text>

                <TextField
                  label="Name"
                  value={name}
                  onChange={setName}
                  autoComplete="name"
                />

                <TextField
                  label="Email"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  autoComplete="email"
                />

                <Select
                  label="Issue Type"
                  options={ISSUE_TYPE_OPTIONS}
                  value={issueType}
                  onChange={setIssueType}
                />

                <TextField
                  label="Message"
                  value={message}
                  onChange={setMessage}
                  multiline={4}
                  autoComplete="off"
                />

                <Button
                  variant="primary"
                  onClick={handleSubmit}
                  loading={submitting}
                  disabled={!canSubmit}
                >
                  Submit
                </Button>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
