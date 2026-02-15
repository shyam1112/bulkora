import { mongoose } from "~/db.mongo.server";

const templateSchema = new mongoose.Schema(
  {
    shopDomain: { type: String, required: true, index: true },
    name: { type: String, required: true },
    type: {
      type: String,
      enum: ["import", "export"],
      required: true,
    },
    resourceType: { type: String, required: true },
    fieldMapping: { type: mongoose.Schema.Types.Mixed },
    options: {
      batchSize: { type: Number },
      updateExisting: { type: Boolean },
      skipErrors: { type: Boolean },
      exportFields: [{ type: String }],
      exportFilters: { type: mongoose.Schema.Types.Mixed },
    },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

templateSchema.index({ shopDomain: 1, type: 1, resourceType: 1 });

export const Template =
  mongoose.models.Template || mongoose.model("Template", templateSchema);
