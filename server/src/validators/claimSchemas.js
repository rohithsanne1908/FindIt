import mongoose from "mongoose";
import { z } from "zod";

const objectIdSchema = z.string().refine((value) => mongoose.isObjectIdOrHexString(value), {
  message: "Must be a valid object id",
});

const evidenceSchema = z
  .object({
    ownershipEvidence: z.string().trim().min(20).max(2000),
    identifyingDetails: z
      .object({
        distinctiveFeatures: z.string().trim().min(1).max(1000).optional(),
        contents: z.string().trim().min(1).max(1000).optional(),
        identifyingMark: z.string().trim().min(1).max(500).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const createClaimSchema = z
  .object({
    lostReportId: objectIdSchema.optional(),
    evidence: evidenceSchema,
  })
  .strict();

export const decisionSchema = z
  .object({
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export const cancellationSchema = z
  .object({
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export const handoverConfirmationSchema = z
  .object({
    confirm: z.literal(true),
  })
  .strict();

const positiveInteger = (maximum) =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().max(maximum));

export const claimQuerySchema = z
  .object({
    page: positiveInteger(100).default(1),
    limit: positiveInteger(50).default(10),
    status: z.enum(["pending", "approved", "rejected", "withdrawn", "cancelled", "completed"]).optional(),
  })
  .strict();
