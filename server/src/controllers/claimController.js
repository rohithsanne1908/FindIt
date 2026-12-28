import mongoose from "mongoose";
import Claim from "../models/Claim.js";
import Item from "../models/Item.js";
import {
  approveClaim,
  cancelApprovedClaim,
  ClaimServiceError,
  confirmHandover,
  createClaim,
  rejectClaim,
  withdrawClaim,
} from "../services/claimService.js";
import {
  cancellationSchema,
  claimQuerySchema,
  createClaimSchema,
  decisionSchema,
  handoverConfirmationSchema,
} from "../validators/claimSchemas.js";

function invalidInput(res, error) {
  return res.status(400).json({
    success: false,
    message: "Invalid request",
    errors: error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
  });
}

function handleError(res, error) {
  if (error instanceof ClaimServiceError) {
    return res.status(error.status).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
  if (error?.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "This claim conflicts with an existing active or approved claim.",
      code: "CLAIM_CONFLICT",
    });
  }
  throw error;
}

function serializeClaim(claim, { includeEvidence }) {
  const source = typeof claim.toObject === "function" ? claim.toObject() : claim;
  const result = {
    _id: source._id,
    foundItemId: source.foundItem,
    status: source.status,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    decision: source.decision
      ? {
          actor: source.decision.actor,
          decidedAt: source.decision.decidedAt,
          reason: source.decision.reason,
        }
      : undefined,
    handover: source.handover,
  };
  if (includeEvidence) {
    result.evidence = source.evidence;
    if (source.lostReport) {
      result.lostReportId = source.lostReport;
    }
    if (source.cancellation) {
      result.cancellation = {
        reason: source.cancellation.reason,
        initiatedAt: source.cancellation.initiatedAt,
        cancelledAt: source.cancellation.cancelledAt,
      };
    }
  }
  return result;
}

function parseClaimQuery(req, res) {
  const parsed = claimQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    invalidInput(res, parsed.error);
    return null;
  }
  return parsed.data;
}

function validId(res, value, label) {
  if (mongoose.isObjectIdOrHexString(value)) {
    return true;
  }
  res.status(400).json({ success: false, message: `Invalid ${label} id` });
  return false;
}

async function runService(res, operation, includeEvidence = true) {
  try {
    const claim = await operation();
    return res.json({ success: true, claim: serializeClaim(claim, { includeEvidence }) });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function submitClaim(req, res, next) {
  if (!validId(res, req.params.id, "item")) {
    return;
  }
  const parsed = createClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }
  try {
    const claim = await createClaim({
      foundItemId: req.params.id,
      claimantId: req.user._id,
      lostReportId: parsed.data.lostReportId,
      evidence: parsed.data.evidence,
    });
    return res.status(201).json({ success: true, claim: serializeClaim(claim, { includeEvidence: true }) });
  } catch (error) {
    try {
      return handleError(res, error);
    } catch (unhandled) {
      return next(unhandled);
    }
  }
}

export async function getMyClaims(req, res, next) {
  const query = parseClaimQuery(req, res);
  if (!query) {
    return;
  }
  const filter = { claimant: req.user._id, ...(query.status ? { status: query.status } : {}) };
  const skip = (query.page - 1) * query.limit;
  try {
    const [claims, total] = await Promise.all([
      Claim.find(filter)
        .select("+claimant +foundItem +lostReport +evidence +active +cancellation")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      Claim.countDocuments(filter),
    ]);
    return res.json({
      success: true,
      claims: claims.map((claim) => serializeClaim(claim, { includeEvidence: true })),
      pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getItemClaims(req, res, next) {
  if (!validId(res, req.params.id, "item")) {
    return;
  }
  const query = parseClaimQuery(req, res);
  if (!query) {
    return;
  }
  try {
    const item = await Item.findById(req.params.id).select("+reportedBy").lean();
    if (!item) {
      return res.status(404).json({ success: false, message: "Item not found" });
    }
    if (!item.reportedBy.equals(req.user._id)) {
      return res.status(403).json({ success: false, message: "Only the found-item owner can view received claims" });
    }
    if (item.type !== "found") {
      return res.status(400).json({ success: false, message: "Claims are only available for found items" });
    }
    const filter = { foundItem: item._id, ...(query.status ? { status: query.status } : {}) };
    const skip = (query.page - 1) * query.limit;
    const [claims, total] = await Promise.all([
      Claim.find(filter)
        .select("+claimant +foundItem +lostReport +evidence +active +cancellation")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean(),
      Claim.countDocuments(filter),
    ]);
    return res.json({
      success: true,
      claims: claims.map((claim) => serializeClaim(claim, { includeEvidence: true })),
      pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
    });
  } catch (error) {
    return next(error);
  }
}

export function approveClaimRequest(req, res, next) {
  if (!validId(res, req.params.claimId, "claim")) {
    return;
  }
  return runService(
    res,
    () => approveClaim({ claimId: req.params.claimId, finderId: req.user._id }),
  ).catch(next);
}

export function rejectClaimRequest(req, res, next) {
  if (!validId(res, req.params.claimId, "claim")) {
    return;
  }
  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }
  return runService(
    res,
    () => rejectClaim({ claimId: req.params.claimId, finderId: req.user._id, reason: parsed.data.reason }),
  ).catch(next);
}

export function withdrawClaimRequest(req, res, next) {
  if (!validId(res, req.params.claimId, "claim")) {
    return;
  }
  return runService(
    res,
    () => withdrawClaim({ claimId: req.params.claimId, claimantId: req.user._id }),
  ).catch(next);
}

export function cancelClaimRequest(req, res, next) {
  if (!validId(res, req.params.claimId, "claim")) {
    return;
  }
  const parsed = cancellationSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }
  return runService(
    res,
    () =>
      cancelApprovedClaim({
        claimId: req.params.claimId,
        userId: req.user._id,
        reason: parsed.data.reason,
      }),
  ).catch(next);
}

export function confirmHandoverRequest(req, res, next) {
  if (!validId(res, req.params.claimId, "claim")) {
    return;
  }
  const parsed = handoverConfirmationSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }
  return runService(
    res,
    () => confirmHandover({ claimId: req.params.claimId, userId: req.user._id }),
  ).catch(next);
}
