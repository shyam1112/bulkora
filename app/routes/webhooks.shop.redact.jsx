import { authenticate } from "../shopify.server";
import db from "../db.server";

/**
 * Mandatory GDPR webhook: shop/redact
 *
 * Shopify sends this 48 hours after an app is uninstalled,
 * requesting that all shop data be deleted.
 */
export const action = async ({ request }) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  // Clean up any remaining sessions for this shop
  await db.session.deleteMany({ where: { shop } });

  // If you store shop-specific data in MongoDB (Job, JobLog, Shop),
  // you may want to delete it here as well.

  return new Response();
};
