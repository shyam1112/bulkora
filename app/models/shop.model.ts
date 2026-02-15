import { mongoose } from "~/db.mongo.server";

const shopSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, unique: true, index: true },
    settings: {
      defaultFormat: { type: String, enum: ["csv", "xlsx"], default: "csv" },
      batchSize: { type: Number, default: 250 },
      timezone: { type: String, default: "UTC" },
    },
    subscription: {
      plan: {
        type: String,
        enum: ["free", "basic", "pro", "enterprise"],
        default: "free",
      },
      chargeId: { type: String },
      activatedAt: { type: Date },
      trialEndsAt: { type: Date },
    },
    stats: {
      totalImports: { type: Number, default: 0 },
      totalExports: { type: Number, default: 0 },
      totalRowsProcessed: { type: Number, default: 0 },
      lastJobAt: { type: Date },
    },
    installedAt: { type: Date, default: Date.now },
    uninstalledAt: { type: Date },
  },
  { timestamps: true },
);

export const Shop =
  mongoose.models.Shop || mongoose.model("Shop", shopSchema);
