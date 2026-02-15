import { mongoose } from "~/db.mongo.server";

const backupSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, index: true },
    name: { type: String, required: true },
    resourceTypes: [{ type: String }],
    status: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
    },
    files: [
      {
        resourceType: String,
        s3Key: String,
        size: Number,
        rowCount: Number,
      },
    ],
    totalSize: { type: Number, default: 0 },
    jobId: { type: String },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

export const Backup =
  mongoose.models.Backup || mongoose.model("Backup", backupSchema);
