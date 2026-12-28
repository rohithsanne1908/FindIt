import mongoose from "mongoose";
import Claim from "../models/Claim.js";
import Item from "../models/Item.js";
import { isDateCompatible } from "./itemMatchingService.js";

const ACTIVE_STATUSES = new Set(["pending", "approved"]);
const HANDOVER_REJECTION_REASON = "Another ownership claim was confirmed and the item was returned.";
const LINKED_REPORT_REJECTION_REASON = "The linked lost report was resolved after another item was returned.";
let claimIndexesReady = false;

export class ClaimServiceError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = "ClaimServiceError";
    this.status = status;
    this.code = code;
  }
}

function conflict(message) {
  return new ClaimServiceError(409, message, "CLAIM_CONFLICT");
}

function notFound(message) {
  return new ClaimServiceError(404, message, "NOT_FOUND");
}

function forbidden(message) {
  return new ClaimServiceError(403, message, "FORBIDDEN");
}

function badRequest(message) {
  return new ClaimServiceError(400, message, "INVALID_TRANSITION");
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

async function withTransaction(operation) {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw conflict("This claim conflicts with an existing active or approved claim.");
    }
    if (error?.code === 112 || error?.codeName === "WriteConflict") {
      throw conflict("The item or claim changed during this request. Please retry.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export { withTransaction as runClaimTransaction };

async function lockFoundItem(foundItemId, session, claimantId) {
  const item = await Item.findOneAndUpdate(
    {
      _id: foundItemId,
      type: "found",
      status: "open",
      ...(claimantId ? { reportedBy: { $ne: claimantId } } : {}),
    },
    { $inc: { coordinationRevision: 1 } },
    { returnDocument: "after", session },
  ).select("+reportedBy");
  if (!item) {
    const existing = await Item.findById(foundItemId).select("+reportedBy").session(session);
    if (!existing) {
      throw notFound("Found item not found.");
    }
    if (claimantId && existing.reportedBy.equals(claimantId)) {
      throw forbidden("You cannot claim your own found item.");
    }
    throw conflict("Only open found items can be claimed.");
  }
  return item;
}

export async function lockItemForMutation({ itemId, ownerId, session, includeHistory = false }) {
  const item = await Item.findOneAndUpdate(
    { _id: itemId, reportedBy: ownerId },
    { $inc: { coordinationRevision: 1 } },
    { returnDocument: "after", session },
  ).select("+reportedBy");
  if (!item) {
    const existing = await Item.findById(itemId).select("+reportedBy").session(session);
    if (!existing) {
      throw notFound("Item not found.");
    }
    throw forbidden("You do not own this item.");
  }

  const claimFilter = item.type === "found" ? { foundItem: itemId } : { lostReport: itemId };
  const claimsExist = await Claim.exists({
    ...claimFilter,
    ...(includeHistory ? {} : { active: true }),
  }).session(session);
  if (claimsExist) {
    throw conflict(
      includeHistory
        ? "Items with claim history cannot be deleted."
        : "This item is linked to an active claim and cannot be changed.",
    );
  }
  return item;
}

async function lockLostReport(lostReportId, claimantId, foundItem, session, { requireOpen = true } = {}) {
  const report = await Item.findOneAndUpdate(
    {
      _id: lostReportId,
      type: "lost",
      reportedBy: claimantId,
      ...(requireOpen ? { status: "open" } : {}),
    },
    { $inc: { coordinationRevision: 1 } },
    { returnDocument: "after", session },
  );
  if (!report) {
    throw conflict("The linked lost report must belong to you and remain open.");
  }
  if (report.category !== foundItem.category || !isDateCompatible(report, foundItem)) {
    throw new ClaimServiceError(400, "The linked lost report is incompatible with this found item.", "INCOMPATIBLE_REPORT");
  }
  return report;
}

async function requireClaim(claimId, session) {
  const claim = await Claim.findById(claimId)
    .select("+foundItem +claimant +lostReport +active +cancellation +evidence")
    .session(session);
  if (!claim) {
    throw notFound("Claim not found.");
  }
  return claim;
}

function assertActive(claim, status) {
  if (!ACTIVE_STATUSES.has(claim.status) || (status && claim.status !== status) || claim.active !== true) {
    throw badRequest("This claim cannot make that status transition.");
  }
}

async function authorizeFinder(claim, userId, session) {
  const item = await Item.findById(claim.foundItem).select("+reportedBy").session(session);
  if (!item) {
    throw notFound("Found item not found.");
  }
  if (!item.reportedBy.equals(userId)) {
    throw forbidden("Only the found-item owner can perform this action.");
  }
  return item;
}

async function rejectPendingClaims(foundItemId, approvedClaimId, session, lostReportId) {
  const decidedAt = new Date();
  await Claim.updateMany(
    {
      foundItem: foundItemId,
      _id: { $ne: approvedClaimId },
      status: "pending",
      active: true,
    },
    {
      $set: {
        status: "rejected",
        active: false,
        "decision.actor": "system",
        "decision.decidedAt": decidedAt,
        "decision.reason": HANDOVER_REJECTION_REASON,
      },
    },
    { session },
  );
  if (lostReportId) {
    await Claim.updateMany(
      {
        lostReport: lostReportId,
        foundItem: { $ne: foundItemId },
        _id: { $ne: approvedClaimId },
        status: "pending",
        active: true,
      },
      {
        $set: {
          status: "rejected",
          active: false,
          "decision.actor": "system",
          "decision.decidedAt": decidedAt,
          "decision.reason": LINKED_REPORT_REJECTION_REASON,
        },
      },
      { session },
    );
  }
}

export async function initializeClaimIndexes() {
  claimIndexesReady = false;
  await Claim.createIndexes();
  claimIndexesReady = true;
}

export function areClaimIndexesReady() {
  return claimIndexesReady;
}

export async function createClaim({ foundItemId, claimantId, lostReportId, evidence }) {
  return withTransaction(async (session) => {
    const foundItem = await lockFoundItem(foundItemId, session, claimantId);
    if (lostReportId) {
      await lockLostReport(lostReportId, claimantId, foundItem, session);
    }
    const [claim] = await Claim.create(
      [{
        foundItem: foundItem._id,
        claimant: claimantId,
        ...(lostReportId ? { lostReport: lostReportId } : {}),
        evidence,
        status: "pending",
        active: true,
      }],
      { session },
    );
    return claim;
  });
}

export async function approveClaim({ claimId, finderId }) {
  return withTransaction(async (session) => {
    const claim = await requireClaim(claimId, session);
    await authorizeFinder(claim, finderId, session);
    assertActive(claim, "pending");
    const foundItem = await lockFoundItem(claim.foundItem, session);
    if (!foundItem.reportedBy.equals(finderId)) {
      throw forbidden("Only the found-item owner can approve this claim.");
    }
    if (claim.lostReport) {
      await lockLostReport(claim.lostReport, claim.claimant, foundItem, session);
    }
    claim.status = "approved";
    claim.active = true;
    claim.decision = { decidedBy: finderId, actor: "finder", decidedAt: new Date() };
    await claim.save({ session });
    return claim;
  });
}

export async function rejectClaim({ claimId, finderId, reason }) {
  return withTransaction(async (session) => {
    const claim = await requireClaim(claimId, session);
    await authorizeFinder(claim, finderId, session);
    assertActive(claim, "pending");
    claim.status = "rejected";
    claim.active = false;
    claim.decision = {
      decidedBy: finderId,
      actor: "finder",
      decidedAt: new Date(),
      ...(reason ? { reason } : {}),
    };
    await claim.save({ session });
    return claim;
  });
}

export async function withdrawClaim({ claimId, claimantId }) {
  return withTransaction(async (session) => {
    const claim = await requireClaim(claimId, session);
    if (!claim.claimant.equals(claimantId)) {
      throw forbidden("Only the claimant can withdraw this claim.");
    }
    assertActive(claim, "pending");
    claim.status = "withdrawn";
    claim.active = false;
    claim.decision = { decidedBy: claimantId, actor: "claimant", decidedAt: new Date() };
    await claim.save({ session });
    return claim;
  });
}

export async function cancelApprovedClaim({ claimId, userId, reason }) {
  return withTransaction(async (session) => {
    const claim = await requireClaim(claimId, session);
    const foundItem = await authorizeFinder(claim, userId, session).catch((error) => {
      if (error.status !== 403) {
        throw error;
      }
      return null;
    });
    const isClaimant = claim.claimant.equals(userId);
    if (!isClaimant && !foundItem) {
      throw forbidden("Only the claimant or found-item owner can cancel this claim.");
    }
    const finder = foundItem || await Item.findById(claim.foundItem).select("+reportedBy").session(session);
    if (!finder) {
      throw notFound("Found item not found.");
    }
    assertActive(claim, "approved");
    await lockFoundItem(claim.foundItem, session);
    if (claim.lostReport) {
      await lockLostReport(claim.lostReport, claim.claimant, finder, session);
    }
    const handoverStarted = Boolean(claim.handover?.claimantConfirmedAt || claim.handover?.finderConfirmedAt);
    const now = new Date();
    if (!handoverStarted) {
      claim.status = "cancelled";
      claim.active = false;
      claim.cancellation = {
        reason,
        initiatedBy: userId,
        initiatedAt: now,
        consents: [{ user: userId, confirmedAt: now }],
        cancelledAt: now,
      };
    } else {
      const consents = claim.cancellation?.consents ?? [];
      if (!consents.some(({ user }) => user.equals(userId))) {
        consents.push({ user: userId, confirmedAt: now });
      }
      claim.cancellation = {
        reason: reason ?? claim.cancellation?.reason,
        initiatedBy: claim.cancellation?.initiatedBy ?? userId,
        initiatedAt: claim.cancellation?.initiatedAt ?? now,
        consents,
      };
      const parties = new Set(consents.map(({ user }) => user.toString()));
      if (parties.has(claim.claimant.toString()) && parties.has(finder.reportedBy.toString())) {
        claim.status = "cancelled";
        claim.active = false;
        claim.cancellation.cancelledAt = now;
      }
    }
    await claim.save({ session });
    return claim;
  });
}

export async function confirmHandover({ claimId, userId }) {
  return withTransaction(async (session) => {
    const claim = await requireClaim(claimId, session);
    const currentFoundItem = await Item.findById(claim.foundItem).select("+reportedBy").session(session);
    if (!currentFoundItem) {
      throw notFound("Found item not found.");
    }
    const isClaimant = claim.claimant.equals(userId);
    const isFinder = currentFoundItem.reportedBy.equals(userId);
    if (!isClaimant && !isFinder) {
      throw forbidden("Only the claimant or found-item owner can confirm handover.");
    }
    assertActive(claim, "approved");
    const foundItem = await lockFoundItem(claim.foundItem, session);
    let lostReport;
    if (claim.lostReport) {
      lostReport = await lockLostReport(claim.lostReport, claim.claimant, foundItem, session);
    }
    const field = isClaimant ? "claimantConfirmedAt" : "finderConfirmedAt";
    if (claim.handover?.[field]) {
      throw badRequest("You have already confirmed this handover.");
    }
    claim.handover ??= {};
    claim.handover[field] = new Date();
    const hasBothConfirmations =
      Boolean(claim.handover.claimantConfirmedAt) && Boolean(claim.handover.finderConfirmedAt);

    if (hasBothConfirmations) {
      foundItem.status = "resolved";
      await foundItem.save({ session });
      if (lostReport) {
        lostReport.status = "resolved";
        await lostReport.save({ session });
      }
      claim.status = "completed";
      claim.active = false;
      await rejectPendingClaims(claim.foundItem, claim._id, session, claim.lostReport);
    }
    await claim.save({ session });
    return claim;
  });
}

export { HANDOVER_REJECTION_REASON };
