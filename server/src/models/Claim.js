import mongoose from "mongoose";

const evidenceSchema = new mongoose.Schema(
  {
    ownershipEvidence: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    identifyingDetails: {
      distinctiveFeatures: { type: String, trim: true, maxlength: 1000 },
      contents: { type: String, trim: true, maxlength: 1000 },
      identifyingMark: { type: String, trim: true, maxlength: 500 },
    },
  },
  { _id: false },
);

const cancellationSchema = new mongoose.Schema(
  {
    reason: { type: String, trim: true, maxlength: 500 },
    initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    initiatedAt: { type: Date, required: true },
    consents: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        confirmedAt: { type: Date, required: true },
      },
    ],
    cancelledAt: Date,
  },
  { _id: false },
);

const claimSchema = new mongoose.Schema(
  {
    foundItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Item",
      required: true,
      immutable: true,
      select: false,
    },
    claimant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
      select: false,
    },
    lostReport: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Item",
      immutable: true,
      select: false,
    },
    evidence: {
      type: evidenceSchema,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "withdrawn", "cancelled", "completed"],
      default: "pending",
      required: true,
    },
    active: {
      type: Boolean,
      default: true,
      required: true,
      select: false,
    },
    decision: {
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", select: false },
      actor: { type: String, enum: ["claimant", "finder", "system"] },
      decidedAt: Date,
      reason: { type: String, trim: true, maxlength: 500 },
    },
    cancellation: { type: cancellationSchema, select: false },
    handover: {
      claimantConfirmedAt: Date,
      finderConfirmedAt: Date,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  },
);

claimSchema.pre("validate", function synchronizeActiveMarker() {
  this.active = this.status === "pending" || this.status === "approved";
});

claimSchema.index(
  { foundItem: 1, claimant: 1, active: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
claimSchema.index(
  { foundItem: 1 },
  { unique: true, partialFilterExpression: { status: "approved" } },
);
claimSchema.index(
  { lostReport: 1 },
  { unique: true, partialFilterExpression: { status: "approved", lostReport: { $type: "objectId" } } },
);
claimSchema.index({ claimant: 1, createdAt: -1, _id: -1 });
claimSchema.index({ foundItem: 1, status: 1, createdAt: -1, _id: -1 });

const Claim = mongoose.model("Claim", claimSchema);

export default Claim;
