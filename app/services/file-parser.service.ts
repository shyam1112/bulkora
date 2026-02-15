import { parse } from "csv-parse";
import ExcelJS from "exceljs";
import type { Readable } from "node:stream";
import { PassThrough } from "node:stream";
import { FILE_FORMATS } from "~/utils/constants";
import type { FileFormat } from "~/utils/constants";

export interface ParsePreviewResult {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * Parse the first N rows of a CSV stream for preview purposes.
 * Consumes only as many rows as needed, then destroys the stream.
 */
export async function parseCSVPreview(
  stream: Readable,
  maxRows = 10,
): Promise<ParsePreviewResult> {
  return new Promise((resolve, reject) => {
    const rows: Record<string, string>[] = [];
    let headers: string[] = [];

    const parser = stream.pipe(
      parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: true,
      }),
    );

    parser.on("data", (record: Record<string, string>) => {
      if (headers.length === 0) {
        headers = Object.keys(record);
      }
      rows.push(record);
      if (rows.length >= maxRows) {
        parser.destroy();
        resolve({ headers, rows });
      }
    });

    parser.on("end", () => {
      if (headers.length === 0 && rows.length === 0) {
        resolve({ headers: [], rows: [] });
        return;
      }
      resolve({ headers, rows });
    });

    parser.on("error", (err: Error) => {
      // If we destroyed the parser after collecting enough rows, ignore the error
      if (rows.length >= maxRows) {
        return;
      }
      reject(new Error(`CSV parse error: ${err.message}`));
    });
  });
}

/**
 * Create a streaming async-iterable CSV parser.
 * Each yielded value is a row as a Record keyed by column headers.
 */
export async function* createCSVParser(
  stream: Readable,
): AsyncIterable<Record<string, string>> {
  const parser = stream.pipe(
    parse({
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: true,
    }),
  );

  for await (const record of parser) {
    yield record as Record<string, string>;
  }
}

/**
 * Parse the first N rows of an XLSX buffer for preview.
 */
export async function parseXLSXPreview(
  buffer: Buffer,
  maxRows = 10,
): Promise<ParsePreviewResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount === 0) {
    return { headers: [], rows: [] };
  }

  const headers: string[] = [];
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = String(cell.value ?? "").trim();
  });

  // Filter out any trailing empty header entries
  const cleanHeaders = headers.filter((h) => h.length > 0);

  const rows: Record<string, string>[] = [];
  const totalRows = Math.min(worksheet.rowCount, maxRows + 1); // +1 for header

  for (let rowIndex = 2; rowIndex <= totalRows; rowIndex++) {
    const row = worksheet.getRow(rowIndex);
    const record: Record<string, string> = {};
    let hasValue = false;

    cleanHeaders.forEach((header, colIndex) => {
      const cellValue = row.getCell(colIndex + 1).value;
      const stringValue = cellValue != null ? String(cellValue).trim() : "";
      record[header] = stringValue;
      if (stringValue.length > 0) {
        hasValue = true;
      }
    });

    if (hasValue) {
      rows.push(record);
    }
  }

  return { headers: cleanHeaders, rows };
}

/**
 * Iterate over all rows in an XLSX buffer as an async iterable.
 * Each yielded value is a row Record keyed by column headers.
 */
export async function* createXLSXParser(
  buffer: Buffer,
): AsyncIterable<Record<string, string>> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount === 0) {
    return;
  }

  const headers: string[] = [];
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = String(cell.value ?? "").trim();
  });

  const cleanHeaders = headers.filter((h) => h.length > 0);

  for (let rowIndex = 2; rowIndex <= worksheet.rowCount; rowIndex++) {
    const row = worksheet.getRow(rowIndex);
    const record: Record<string, string> = {};
    let hasValue = false;

    cleanHeaders.forEach((header, colIndex) => {
      const cellValue = row.getCell(colIndex + 1).value;
      const stringValue = cellValue != null ? String(cellValue).trim() : "";
      record[header] = stringValue;
      if (stringValue.length > 0) {
        hasValue = true;
      }
    });

    if (hasValue) {
      yield record;
    }
  }
}

/**
 * Count the total number of data rows in a file stream.
 * For CSV: counts newlines (excluding the header).
 * For XLSX: pass the buffer content as a stream; it will be fully consumed.
 */
export async function countRows(
  stream: Readable,
  format: string,
): Promise<number> {
  if (format === FILE_FORMATS.XLSX) {
    return countXLSXRows(stream);
  }
  return countCSVRows(stream);
}

async function countCSVRows(stream: Readable): Promise<number> {
  let count = 0;
  const parser = stream.pipe(
    parse({
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: true,
    }),
  );

  for await (const _ of parser) {
    count++;
  }

  return count;
}

async function countXLSXRows(stream: Readable): Promise<number> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount <= 1) {
    return 0;
  }

  // Subtract 1 for the header row. Also account for trailing empty rows.
  let count = 0;
  const headers: string[] = [];
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = String(cell.value ?? "").trim();
  });

  for (let rowIndex = 2; rowIndex <= worksheet.rowCount; rowIndex++) {
    const row = worksheet.getRow(rowIndex);
    let hasValue = false;
    headers.forEach((_header, colIndex) => {
      const cellValue = row.getCell(colIndex + 1).value;
      if (cellValue != null && String(cellValue).trim().length > 0) {
        hasValue = true;
      }
    });
    if (hasValue) {
      count++;
    }
  }

  return count;
}
