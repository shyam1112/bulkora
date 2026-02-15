import { mongoose } from "~/db.mongo.server";

const jobSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, unique: true, index: true },
    shopDomain: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ["import", "export", "backup", "migration"],
      required: true,
    },
    status: {
      type: String,
      enum: [
        "pending",
        "queued",
        "processing",
        "completed",
        "failed",
        "cancelled",
      ],
      default: "pending",
      index: true,
    },
    resourceType: { type: String, required: true },
    format: { type: String, enum: ["csv", "xlsx"], default: "csv" },
    sourceFile: {
      s3Key: { type: String },
      originalName: { type: String },
      size: { type: Number },
      mimeType: { type: String },
    },
    resultFile: {
      s3Key: { type: String },
      size: { type: Number },
    },
    errorFile: {
      s3Key: { type: String },
      size: { type: Number },
    },
    progress: {
      totalRows: { type: Number, default: 0 },
      processedRows: { type: Number, default: 0 },
      successRows: { type: Number, default: 0 },
      errorRows: { type: Number, default: 0 },
      percentage: { type: Number, default: 0 },
    },
    options: {
      batchSize: { type: Number, default: 250 },
      fieldMapping: { type: mongoose.Schema.Types.Mixed },
      updateExisting: { type: Boolean, default: false },
      dryRun: { type: Boolean, default: false },
      skipErrors: { type: Boolean, default: true },
      exportFields: [{ type: String }],
      exportFilters: { type: mongoose.Schema.Types.Mixed },
    },
    errors: [
      {
        row: Number,
        field: String,
        message: String,
        data: mongoose.Schema.Types.Mixed,
      },
    ],
    bullJobId: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

jobSchema.index({ shopDomain: 1, createdAt: -1 });
jobSchema.index({ status: 1, createdAt: -1 });

export const Job = mongoose.models.Job || mongoose.model("Job", jobSchema);
