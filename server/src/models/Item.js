import mongoose from "mongoose";

export const itemCategories = [
  "Electronics",
  "Documents",
  "Wallets",
  "Keys",
  "Bags",
  "Clothing",
  "Accessories",
  "Other",
];

export function normalizeLocation(location) {
  return location.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

const itemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    type: {
      type: String,
      enum: ["lost", "found"],
      required: true,
    },
    category: {
      type: String,
      enum: itemCategories,
      required: true,
    },
    location: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    locationKey: {
      type: String,
      required: true,
      select: false,
    },
    incidentDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["open", "resolved"],
      default: "open",
      required: true,
    },
    coordinationRevision: {
      type: Number,
      default: 0,
      select: false,
      min: 0,
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
      select: false,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

itemSchema.pre("validate", function setLocationKey() {
  if (this.location) {
    this.locationKey = normalizeLocation(this.location);
  }
});

itemSchema.index({ type: 1, category: 1, status: 1, createdAt: -1, _id: -1 });
itemSchema.index({ reportedBy: 1, createdAt: -1, _id: -1 });
itemSchema.index({ createdAt: -1, _id: -1 });
itemSchema.index({ locationKey: 1, createdAt: -1, _id: -1 });
itemSchema.index({ status: 1, type: 1, category: 1, incidentDate: 1, _id: 1 });

const Item = mongoose.model("Item", itemSchema);

export default Item;
