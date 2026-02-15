import { mongoose } from "~/db.mongo.server";

const jobLogSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, index: true },
    shopDomain: { type: String, required: true },
    level: {
      type: String,
      enum: ["info", "warn", "error", "debug"],
      default: "info",
    },
    message: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 30 * 24 * 60 * 60, // TTL: 30 days
    },
  },
  { timestamps: false },
);

jobLogSchema.index({ jobId: 1, createdAt: 1 });

export const JobLog =
  mongoose.models.JobLog || mongoose.model("JobLog", jobLogSchema);
