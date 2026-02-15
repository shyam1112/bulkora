import {
  json,
  unstable_parseMultipartFormData,
  unstable_createFileUploadHandler,
  type ActionFunctionArgs,
} from "@remix-run/node";
import { createReadStream } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { nanoid } from "nanoid";
import { authenticate } from "~/shopify.server";
import {
  parseCSVPreview,
  parseXLSXPreview,
  countRows,
} from "~/services/file-parser.service";

const UPLOADS_DIR = join(process.cwd(), "storage", "uploads");

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  try {
    const uploadHandler = unstable_createFileUploadHandler({
      directory: join(UPLOADS_DIR, shopDomain),
      maxPartSize: 100 * 1024 * 1024, // 100MB
      file: ({ filename }) => `${nanoid()}-${filename}`,
    });

    const formData = await unstable_parseMultipartFormData(
      request,
      uploadHandler,
    );

    const file = formData.get("file") as File & { filepath?: string; name: string };
    if (!file) {
      return json({ error: "No file uploaded" }, { status: 400 });
    }

    // Remix's file upload handler stores the file and gives us a File-like object
    // The actual path is stored internally - we access it via the name
    const filePath = join(UPLOADS_DIR, shopDomain, file.name);
    const format = file.name.endsWith(".xlsx") ? "xlsx" : "csv";

    let headers: string[];
    let previewRows: Record<string, string>[];

    if (format === "csv") {
      const stream = createReadStream(filePath);
      const preview = await parseCSVPreview(stream, 10);
      headers = preview.headers;
      previewRows = preview.rows;
    } else {
      const buffer = await readFile(filePath);
      const preview = await parseXLSXPreview(buffer, 10);
      headers = preview.headers;
      previewRows = preview.rows;
    }

    // Count total rows
    const countStream = createReadStream(filePath);
    const totalRows = await countRows(countStream, format);

    return json({
      filePath,
      originalName: file.name,
      size: file.size,
      headers,
      previewRows,
      totalRows,
    });
  } catch (error: any) {
    console.error("Upload failed:", error);
    return json({ error: error.message || "Upload failed" }, { status: 500 });
  }
}
