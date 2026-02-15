import { stringify } from "csv-stringify";
import ExcelJS from "exceljs";
import { PassThrough } from "node:stream";

export interface CSVWriter {
  /** The underlying PassThrough stream (useful for piping to S3 uploads). */
  writable: PassThrough;
  /** Write a single row to the CSV output. */
  write(row: Record<string, string>): void;
  /** Signal that writing is complete and return the full CSV as a Buffer. */
  end(): Promise<Buffer>;
}

/**
 * Create a streaming CSV writer that outputs rows matching the given columns.
 *
 * Usage:
 *   const writer = createCSVWriter(["Handle", "Title", "Vendor"]);
 *   writer.write({ Handle: "my-product", Title: "My Product", Vendor: "Acme" });
 *   const buffer = await writer.end();
 */
export function createCSVWriter(columns: string[]): CSVWriter {
  const passthrough = new PassThrough();
  const chunks: Buffer[] = [];

  passthrough.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });

  const stringifier = stringify({
    header: true,
    columns,
    bom: true,
  });

  stringifier.pipe(passthrough);

  return {
    writable: passthrough,

    write(row: Record<string, string>): void {
      const values = columns.map((col) => row[col] ?? "");
      stringifier.write(values);
    },

    end(): Promise<Buffer> {
      return new Promise((resolve, reject) => {
        passthrough.on("end", () => {
          resolve(Buffer.concat(chunks));
        });
        passthrough.on("error", reject);
        stringifier.end();
      });
    },
  };
}

/**
 * Create an XLSX workbook from the given columns and rows, and return the
 * result as a Buffer.
 *
 * This buffers the entire workbook in memory, so it is best suited for
 * export files of moderate size (< ~500k rows). For very large exports,
 * prefer CSV output with streaming.
 */
export async function createXLSXWriter(
  columns: string[],
  rows: Record<string, any>[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Bulkora";
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet("Sheet1");

  // Define columns with header and key
  worksheet.columns = columns.map((col) => ({
    header: col,
    key: col,
    width: Math.max(col.length + 2, 12),
  }));

  // Style the header row
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.alignment = { vertical: "middle" };

  // Add data rows
  for (const row of rows) {
    const values: Record<string, any> = {};
    for (const col of columns) {
      values[col] = row[col] ?? "";
    }
    worksheet.addRow(values);
  }

  // Write to buffer
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
