import { authenticate } from "../shopify.server";

/**
 * Mandatory GDPR webhook: customers/redact
 *
 * Shopify sends this when a store owner requests deletion of
 * a customer's data. Since this app only handles product data
 * and does not store any customer personal data, we acknowledge
 * the request and return an empty response.
 */
export const action = async ({ request }) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);
  console.log(`Customer redact request for customer id: ${payload.customer?.id}`);

  // This app does not store customer personal data.
  // No data to delete.

  return new Response();
};
