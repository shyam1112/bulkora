import { mongoose } from "~/db.mongo.server";

const migrationSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, index: true },
    name: { type: String, required: true },
    sourcePlatform: {
      type: String,
      enum: [
        "woocommerce",
        "magento",
        "bigcommerce",
        "wordpress",
        "lightspeed",
        "csv",
        "other",
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ["draft", "in_progress", "completed", "failed"],
      default: "draft",
    },
    resourceTypes: [{ type: String }],
    jobs: [{ type: String }], // job IDs
    progress: {
      totalResources: { type: Number, default: 0 },
      completedResources: { type: Number, default: 0 },
    },
    completedAt: { type: Date },
  },
  { timestamps: true },
);

export const Migration =
  mongoose.models.Migration || mongoose.model("Migration", migrationSchema);
