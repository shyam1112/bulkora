import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { authenticate } from "~/shopify.server";

const METAFIELD_DEFINITIONS_QUERY = `#graphql
  query MetafieldDefinitions($after: String) {
    metafieldDefinitions(ownerType: PRODUCT, first: 100, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          namespace
          key
          name
          type {
            name
          }
          description
        }
      }
    }
  }
`;

export async function loader({ request }: LoaderFunctionArgs) {
  const { admin } = await authenticate.admin(request);

  const definitions: Array<{
    namespace: string;
    key: string;
    name: string;
    type: string;
    description: string;
  }> = [];

  let hasNextPage = true;
  let after: string | null = null;

  while (hasNextPage) {
    const response: any = await admin.graphql(METAFIELD_DEFINITIONS_QUERY, {
      variables: { after },
    });

    const { data }: any = await response.json();
    const connection: any = data.metafieldDefinitions;

    for (const edge of connection.edges) {
      const node = edge.node;
      definitions.push({
        namespace: node.namespace,
        key: node.key,
        name: node.name,
        type: node.type.name,
        description: node.description ?? "",
      });
    }

    hasNextPage = connection.pageInfo.hasNextPage;
    after = connection.pageInfo.endCursor;
  }

  return json({ definitions });
}
