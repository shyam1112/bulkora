import { mongoose } from "~/db.mongo.server";

const scheduleSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, index: true },
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ["import", "export", "backup"],
      required: true,
    },
    resourceType: { type: String, required: true },
    cronExpression: { type: String, required: true },
    timezone: { type: String, default: "UTC" },
    enabled: { type: Boolean, default: true },
    options: { type: mongoose.Schema.Types.Mixed },
    lastRunAt: { type: Date },
    nextRunAt: { type: Date },
    lastJobId: { type: String },
  },
  { timestamps: true },
);

export const Schedule =
  mongoose.models.Schedule || mongoose.model("Schedule", scheduleSchema);
