import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import app from "../src/app.js";
import Claim from "../src/models/Claim.js";
import Item from "../src/models/Item.js";
import User from "../src/models/User.js";
import { areClaimIndexesReady, initializeClaimIndexes } from "../src/services/claimService.js";

process.env.JWT_SECRET = "findit-claim-test-secret-with-at-least-32-chars";
process.env.JWT_EXPIRES_IN = "1h";

const itemInput = (overrides = {}) => ({
  title: "Blue backpack",
  description: "Blue backpack with a silver keychain",
  type: "found",
  category: "Bags",
  location: "Central Library",
  incidentDate: new Date("2026-06-01T00:00:00.000Z"),
  reportedBy: finder._id,
  ...overrides,
});

const evidence = (overrides = {}) => ({
  ownershipEvidence: "The backpack has a small tear beside its left zipper.",
  identifyingDetails: {
    distinctiveFeatures: "A blue thread is sewn into the inside seam.",
    contents: "It contains a sketchbook with a green elastic strap.",
  },
  ...overrides,
});

let mongo;
let finder;
let claimant;
let otherClaimant;
let stranger;

function tokenFor(user) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: "HS256",
    subject: user.id,
    expiresIn: "1h",
  });
}

function auth(user = claimant) {
  return { Authorization: `Bearer ${tokenFor(user)}` };
}

async function createFoundItem(overrides = {}) {
  return Item.create(itemInput(overrides));
}

async function createLostReport(user = claimant, overrides = {}) {
  return Item.create(
    itemInput({
      title: "My lost backpack",
      type: "lost",
      incidentDate: new Date("2026-05-31T00:00:00.000Z"),
      reportedBy: user._id,
      ...overrides,
    }),
  );
}

async function submitClaim(foundItem, user = claimant, body = { evidence: evidence() }) {
  return request(app)
    .post(`/api/items/${foundItem.id}/claims`)
    .set(auth(user))
    .send(body);
}

async function approve(claim, user = finder) {
  return request(app).post(`/api/claims/${claim._id}/approve`).set(auth(user)).send({});
}

async function insertApprovedIndexProbe({ lostReport, includeLostReport = false }) {
  const claim = {
    _id: new mongoose.Types.ObjectId(),
    foundItem: new mongoose.Types.ObjectId(),
    claimant: new mongoose.Types.ObjectId(),
    status: "approved",
    active: false,
    evidence: { ownershipEvidence: "Index probe ownership evidence" },
  };
  if (includeLostReport) {
    claim.lostReport = lostReport;
  }
  return Claim.collection.insertOne(claim);
}

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: "findit-claim-tests" });
  await initializeClaimIndexes();
  finder = await User.create({
    name: "Finder",
    email: "finder-claims@example.com",
    passwordHash: "finder-test-hash",
  });
  claimant = await User.create({
    name: "Claimant",
    email: "claimant-claims@example.com",
    passwordHash: "claimant-test-hash",
  });
  otherClaimant = await User.create({
    name: "Other Claimant",
    email: "other-claimant-claims@example.com",
    passwordHash: "other-test-hash",
  });
  stranger = await User.create({
    name: "Stranger",
    email: "stranger-claims@example.com",
    passwordHash: "stranger-test-hash",
  });
});

beforeEach(async () => {
  await Claim.deleteMany({});
  await Item.deleteMany({});
});

after(async () => {
  await mongoose.disconnect();
  if (mongo) {
    await mongo.stop();
  }
});

test("claim indexes are initialized before claim routes accept requests", async () => {
  assert.equal(areClaimIndexesReady(), true);
  const indexes = await Claim.collection.indexes();
  assert.equal(indexes.some((index) => index.unique && index.key.foundItem === 1), true);
  const lostReportIndex = indexes.find((index) => index.unique && index.key.lostReport === 1);
  assert.equal(Boolean(lostReportIndex), true);
  assert.equal(lostReportIndex.partialFilterExpression.status, "approved");
  assert.equal(lostReportIndex.partialFilterExpression.lostReport.$type, "objectId");
});

test("lost-report unique index ignores missing and null values but protects ObjectId references", async () => {
  await insertApprovedIndexProbe({});
  await insertApprovedIndexProbe({});
  await insertApprovedIndexProbe({ includeLostReport: true, lostReport: null });
  await insertApprovedIndexProbe({ includeLostReport: true, lostReport: null });

  const linkedReportId = new mongoose.Types.ObjectId();
  await insertApprovedIndexProbe({ includeLostReport: true, lostReport: linkedReportId });
  await assert.rejects(
    insertApprovedIndexProbe({ includeLostReport: true, lostReport: linkedReportId }),
    (error) => error.code === 11000,
  );
  assert.equal(await Claim.countDocuments({ status: "approved" }), 5);
});

test("submission requires authentication and valid, bounded ownership evidence", async () => {
  const found = await createFoundItem();
  const unauthorized = await request(app).post(`/api/items/${found.id}/claims`).send({ evidence: evidence() });
  const tooShort = await submitClaim(found, claimant, { evidence: evidence({ ownershipEvidence: "Blue bag" }) });
  const sensitiveField = await submitClaim(found, claimant, {
    evidence: evidence({ password: "not-accepted" }),
  });
  const unknownBody = await submitClaim(found, claimant, {
    evidence: evidence(),
    governmentIdNumber: "not-accepted",
  });

  assert.equal(unauthorized.status, 401);
  assert.equal(tooShort.status, 400);
  assert.equal(sensitiveField.status, 400);
  assert.equal(unknownBody.status, 400);
  assert.equal(await Claim.countDocuments({}), 0);
});

test("claim submission succeeds and evidence is visible only to the claimant and finder", async () => {
  const found = await createFoundItem();
  const submitted = await submitClaim(found);
  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.claim.status, "pending");
  assert.equal(submitted.body.claim.evidence.ownershipEvidence, evidence().ownershipEvidence);
  for (const privateField of ["claimant", "active", "coordinationRevision", "passwordHash"]) {
    assert.equal(privateField in submitted.body.claim, false);
  }

  const mine = await request(app).get("/api/claims/mine").set(auth(claimant));
  const received = await request(app).get(`/api/items/${found.id}/claims`).set(auth(finder));
  const outOfBounds = await request(app).get("/api/claims/mine").set(auth(claimant)).query({ limit: 51 });
  const unexpectedQuery = await request(app).get("/api/claims/mine").set(auth(claimant)).query({ all: true });
  const unauthorizedList = await request(app).get("/api/claims/mine");
  const strangerReceived = await request(app).get(`/api/items/${found.id}/claims`).set(auth(stranger));
  assert.equal(mine.status, 200);
  assert.equal(received.status, 200);
  assert.equal(outOfBounds.status, 400);
  assert.equal(unexpectedQuery.status, 400);
  assert.equal(mine.body.claims[0].evidence.ownershipEvidence, evidence().ownershipEvidence);
  assert.equal(received.body.claims[0].evidence.ownershipEvidence, evidence().ownershipEvidence);
  assert.equal(unauthorizedList.status, 401);
  assert.equal(strangerReceived.status, 403);
  assert.equal("passwordHash" in received.body.claims[0], false);
});

test("claimants cannot claim their own item and duplicate active claims conflict", async () => {
  const found = await createFoundItem();
  const ownItem = await createFoundItem({ reportedBy: claimant._id });
  const selfClaim = await submitClaim(ownItem);
  const first = await submitClaim(found);
  const duplicate = await submitClaim(found);

  assert.equal(selfClaim.status, 403);
  assert.equal(first.status, 201);
  assert.equal(duplicate.status, 409);
  assert.equal(await Claim.countDocuments({ foundItem: found._id }), 1);
});

test("optional lost reports must belong to claimant and be open, lost, compatible reports", async () => {
  const found = await createFoundItem();
  const foreign = await createLostReport(otherClaimant);
  const wrongType = await createLostReport(claimant, { type: "found" });
  const closed = await createLostReport(claimant, { status: "resolved" });
  const wrongCategory = await createLostReport(claimant, { category: "Keys" });
  const incompatibleDate = await createLostReport(claimant, { incidentDate: new Date("2026-06-02T00:00:00.000Z") });
  for (const invalid of [foreign, wrongType, closed, wrongCategory, incompatibleDate]) {
    const response = await submitClaim(found, claimant, {
      evidence: evidence(),
      lostReportId: invalid.id,
    });
    assert.equal(response.status, invalid === foreign ? 409 : invalid === wrongCategory || invalid === incompatibleDate ? 400 : 409);
  }
  const compatible = await createLostReport(claimant);
  const accepted = await submitClaim(found, claimant, { evidence: evidence(), lostReportId: compatible.id });

  assert.equal(accepted.status, 201);
  assert.equal(accepted.body.claim.lostReportId, compatible.id);
});

test("finder can approve or reject pending claims; claimant can withdraw only pending claims", async () => {
  const found = await createFoundItem();
  const first = await submitClaim(found);
  const unauthorizedDecision = await approve(first.body.claim, stranger);
  const approved = await approve(first.body.claim);
  const withdrawApproved = await request(app)
    .post(`/api/claims/${first.body.claim._id}/withdraw`)
    .set(auth(claimant))
    .send({});
  const second = await submitClaim(found, otherClaimant);
  const rejected = await request(app)
    .post(`/api/claims/${second.body.claim._id}/reject`)
    .set(auth(finder))
    .send({ reason: "The identifying details did not match." });
  const withdrawalItem = await createFoundItem({ title: "Withdrawal test item" });
  const withdrawn = await submitClaim(withdrawalItem, claimant);
  const withdrawResponse = await request(app)
    .post(`/api/claims/${withdrawn.body.claim._id}/withdraw`)
    .set(auth(claimant))
    .send({});
  const repeatReject = await request(app)
    .post(`/api/claims/${second.body.claim._id}/reject`)
    .set(auth(finder))
    .send({});

  assert.equal(unauthorizedDecision.status, 403);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.claim.status, "approved");
  assert.equal(withdrawApproved.status, 400);
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.claim.status, "rejected");
  assert.equal(withdrawResponse.status, 200);
  assert.equal(withdrawResponse.body.claim.status, "withdrawn");
  assert.equal(repeatReject.status, 400);
  assert.equal(await Claim.countDocuments({ foundItem: found._id, active: true }), 1);
  assert.equal(
    await Claim.countDocuments({
      status: { $in: ["rejected", "withdrawn"] },
      active: false,
    }),
    2,
  );
});

test("concurrent approvals cannot reserve the same found item twice", async () => {
  const found = await createFoundItem();
  const first = await submitClaim(found);
  const second = await submitClaim(found, otherClaimant);
  const results = await Promise.all([approve(first.body.claim), approve(second.body.claim)]);
  const statuses = results.map((result) => result.status).sort();

  assert.deepEqual(statuses, [200, 409]);
  assert.equal(await Claim.countDocuments({ foundItem: found._id, status: "approved" }), 1);
});

test("only both handover confirmations resolve reports and reject competing pending claims", async () => {
  const found = await createFoundItem();
  const lost = await createLostReport();
  const approvedResponse = await submitClaim(found, claimant, {
    evidence: evidence(),
    lostReportId: lost.id,
  });
  const competingResponse = await submitClaim(found, otherClaimant);
  assert.equal(approvedResponse.status, 201);
  assert.equal(competingResponse.status, 201);
  await approve(approvedResponse.body.claim);

  const claimantConfirmation = await request(app)
    .post(`/api/claims/${approvedResponse.body.claim._id}/handover-confirmation`)
    .set(auth(claimant))
    .send({ confirm: true });
  assert.equal(claimantConfirmation.status, 200);
  assert.equal(claimantConfirmation.body.claim.status, "approved");
  assert.equal((await Item.findById(found.id)).status, "open");
  assert.equal((await Item.findById(lost.id)).status, "open");

  const finderConfirmation = await request(app)
    .post(`/api/claims/${approvedResponse.body.claim._id}/handover-confirmation`)
    .set(auth(finder))
    .send({ confirm: true });
  assert.equal(finderConfirmation.status, 200);
  assert.equal(finderConfirmation.body.claim.status, "completed");
  assert.equal((await Item.findById(found.id)).status, "resolved");
  assert.equal((await Item.findById(lost.id)).status, "resolved");

  const competing = await Claim.findById(competingResponse.body.claim._id).select("+active");
  assert.equal(competing.status, "rejected");
  assert.equal(competing.active, false);
  assert.equal(competing.decision.reason, "Another ownership claim was confirmed and the item was returned.");
  assert.equal("active" in finderConfirmation.body.claim, false);
});

test("handover rejects pending claims on other found items sharing the resolved lost report", async () => {
  const lost = await createLostReport();
  const returnedItem = await createFoundItem();
  const otherFoundItem = await createFoundItem({ title: "Another matching backpack" });
  const completedResponse = await submitClaim(returnedItem, claimant, {
    evidence: evidence(),
    lostReportId: lost.id,
  });
  const pendingResponse = await submitClaim(otherFoundItem, claimant, {
    evidence: evidence(),
    lostReportId: lost.id,
  });
  await approve(completedResponse.body.claim);

  await request(app)
    .post(`/api/claims/${completedResponse.body.claim._id}/handover-confirmation`)
    .set(auth(claimant))
    .send({ confirm: true });
  const returned = await request(app)
    .post(`/api/claims/${completedResponse.body.claim._id}/handover-confirmation`)
    .set(auth(finder))
    .send({ confirm: true });

  const pending = await Claim.findById(pendingResponse.body.claim._id).select("+active");
  const otherItem = await Item.findById(otherFoundItem.id);
  const editable = await request(app)
    .patch(`/api/items/${otherFoundItem.id}`)
    .set(auth(finder))
    .send({ title: "Updated after linked claim rejection" });

  assert.equal(returned.status, 200);
  assert.equal(pending.status, "rejected");
  assert.equal(pending.active, false);
  assert.equal(pending.decision.actor, "system");
  assert.equal(pending.decision.reason, "The linked lost report was resolved after another item was returned.");
  assert.equal(otherItem.status, "open");
  assert.notEqual(await Claim.exists({ _id: pending._id }), null);
  assert.equal(editable.status, 200);
  assert.equal((await Item.findById(otherFoundItem.id)).title, "Updated after linked claim rejection");
});

test("a linked lost report cannot back multiple approved claims", async () => {
  const lost = await createLostReport();
  const firstFound = await createFoundItem();
  const secondFound = await createFoundItem({ title: "Another blue backpack" });
  const first = await submitClaim(firstFound, claimant, { evidence: evidence(), lostReportId: lost.id });
  const second = await submitClaim(secondFound, claimant, { evidence: evidence(), lostReportId: lost.id });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);

  const firstApproval = await approve(first.body.claim);
  const secondApproval = await approve(second.body.claim);
  assert.equal(firstApproval.status, 200);
  assert.equal(secondApproval.status, 409);
  assert.equal(await Claim.countDocuments({ lostReport: lost._id, status: "approved" }), 1);
});

test("concurrent approvals on different found items cannot reserve one lost report twice", async () => {
  const lost = await createLostReport();
  const firstFound = await createFoundItem();
  const secondFound = await createFoundItem({ title: "Competing found item" });
  const first = await submitClaim(firstFound, claimant, { evidence: evidence(), lostReportId: lost.id });
  const second = await submitClaim(secondFound, claimant, { evidence: evidence(), lostReportId: lost.id });

  const approvals = await Promise.all([approve(first.body.claim), approve(second.body.claim)]);
  assert.deepEqual(approvals.map(({ status }) => status).sort(), [200, 409]);
  const storedClaims = await Claim.find({ lostReport: lost._id }).select("+active");
  assert.equal(storedClaims.filter(({ status }) => status === "approved").length, 1);
  assert.equal(storedClaims.filter(({ status, active }) => status === "pending" && active).length, 1);
  assert.equal((await Item.findById(lost.id)).status, "open");
  assert.equal((await Item.findById(firstFound.id)).status, "open");
  assert.equal((await Item.findById(secondFound.id)).status, "open");
});

test("active claims prevent conflicting updates, resolution, and deletion of both reports", async () => {
  const found = await createFoundItem();
  const lost = await createLostReport();
  const claim = await submitClaim(found, claimant, { evidence: evidence(), lostReportId: lost.id });
  assert.equal(claim.status, 201);

  const foundUpdate = await request(app).patch(`/api/items/${found.id}`).set(auth(finder)).send({ title: "Changed" });
  const foundResolve = await request(app).patch(`/api/items/${found.id}`).set(auth(finder)).send({ status: "resolved" });
  const foundDelete = await request(app).delete(`/api/items/${found.id}`).set(auth(finder));
  const lostUpdate = await request(app).patch(`/api/items/${lost.id}`).set(auth(claimant)).send({ title: "Changed" });
  const lostDelete = await request(app).delete(`/api/items/${lost.id}`).set(auth(claimant));

  for (const response of [foundUpdate, foundResolve, foundDelete, lostUpdate, lostDelete]) {
    assert.equal(response.status, 409);
  }
});

test("item resolution racing claim submission cannot leave an invalid open claim", async () => {
  const found = await createFoundItem();
  const [claimResult, updateResult] = await Promise.all([
    submitClaim(found),
    request(app).patch(`/api/items/${found.id}`).set(auth(finder)).send({ status: "resolved" }),
  ]);
  assert.ok(
    (claimResult.status === 201 && updateResult.status === 409) ||
      (claimResult.status === 409 && updateResult.status === 200),
    `unexpected statuses: claim=${claimResult.status}, update=${updateResult.status}`,
  );
  const storedItem = await Item.findById(found.id);
  const storedClaims = await Claim.find({ foundItem: found._id });
  if (storedItem.status === "resolved") {
    assert.equal(storedClaims.length, 0);
  } else {
    assert.equal(storedItem.status, "open");
    assert.equal(storedClaims.length, 1);
  }
});

test("linked lost-report updates racing claim submission cannot invalidate the claim", async () => {
  const found = await createFoundItem();
  const lost = await createLostReport();
  const [claimResult, updateResult] = await Promise.all([
    submitClaim(found, claimant, { evidence: evidence(), lostReportId: lost.id }),
    request(app).patch(`/api/items/${lost.id}`).set(auth(claimant)).send({ status: "resolved" }),
  ]);

  assert.ok(
    (claimResult.status === 201 && updateResult.status === 409) ||
      (claimResult.status === 409 && updateResult.status === 200),
    `unexpected statuses: claim=${claimResult.status}, update=${updateResult.status}`,
  );
  const storedLostReport = await Item.findById(lost.id);
  const claims = await Claim.find({ lostReport: lost._id });
  if (storedLostReport.status === "resolved") {
    assert.equal(claims.length, 0);
  } else {
    assert.equal(storedLostReport.status, "open");
    assert.equal(claims.length, 1);
  }
});

test("item deletion racing claim submission either deletes cleanly or preserves the claim", async () => {
  const found = await createFoundItem();
  const [claimResult, deleteResult] = await Promise.all([
    submitClaim(found),
    request(app).delete(`/api/items/${found.id}`).set(auth(finder)),
  ]);
  const storedItem = await Item.findById(found.id);
  const storedClaims = await Claim.find({ foundItem: found._id }).select("+active");

  assert.ok(
    (claimResult.status === 201 && deleteResult.status === 409) ||
      (claimResult.status === 404 && deleteResult.status === 200),
    `unexpected statuses: claim=${claimResult.status}, delete=${deleteResult.status}`,
  );
  if (storedItem) {
    assert.equal(storedItem.status, "open");
    assert.equal(storedClaims.length, 1);
    assert.equal(storedClaims[0].status, "pending");
    assert.equal(storedClaims[0].active, true);
  } else {
    assert.equal(storedClaims.length, 0);
  }
});

test("approved claims can be cancelled safely before or after handover starts", async () => {
  const found = await createFoundItem();
  const claimResponse = await submitClaim(found);
  await approve(claimResponse.body.claim);
  const directCancellation = await request(app)
    .post(`/api/claims/${claimResponse.body.claim._id}/cancellation`)
    .set(auth(finder))
    .send({ reason: "The claimant could not attend." });
  assert.equal(directCancellation.status, 200);
  assert.equal(directCancellation.body.claim.status, "cancelled");
  const cancelled = await Claim.findById(claimResponse.body.claim._id).select("+active +cancellation");
  assert.equal(cancelled.active, false);
  assert.equal(cancelled.cancellation.cancelledAt instanceof Date, true);
  const releasedClaim = await submitClaim(found, otherClaimant);
  const releasedApproval = await approve(releasedClaim.body.claim);
  assert.equal(releasedClaim.status, 201);
  assert.equal(releasedApproval.status, 200);

  const secondFound = await createFoundItem({ title: "Second found item" });
  const second = await submitClaim(secondFound);
  await approve(second.body.claim);
  const confirm = await request(app)
    .post(`/api/claims/${second.body.claim._id}/handover-confirmation`)
    .set(auth(claimant))
    .send({ confirm: true });
  const firstConsent = await request(app)
    .post(`/api/claims/${second.body.claim._id}/cancellation`)
    .set(auth(claimant))
    .send({ reason: "Handover did not happen." });
  const stillApproved = await Claim.findById(second.body.claim._id);
  const mutualConsent = await request(app)
    .post(`/api/claims/${second.body.claim._id}/cancellation`)
    .set(auth(finder))
    .send({});

  assert.equal(confirm.status, 200);
  assert.equal(firstConsent.status, 200);
  assert.equal(stillApproved.status, "approved");
  assert.equal(mutualConsent.status, 200);
  assert.equal(mutualConsent.body.claim.status, "cancelled");
});

test("approved-claim cancellation racing handover preserves one consistent terminal state", async () => {
  const found = await createFoundItem();
  const lost = await createLostReport();
  const submitted = await submitClaim(found, claimant, {
    evidence: evidence(),
    lostReportId: lost.id,
  });
  await approve(submitted.body.claim);
  const firstConfirmation = await request(app)
    .post(`/api/claims/${submitted.body.claim._id}/handover-confirmation`)
    .set(auth(claimant))
    .send({ confirm: true });
  assert.equal(firstConfirmation.status, 200);

  const [claimantCancellation, finderCancellation, finderConfirmation] = await Promise.all([
    request(app)
      .post(`/api/claims/${submitted.body.claim._id}/cancellation`)
      .set(auth(claimant))
      .send({ reason: "Handover could not be completed." }),
    request(app)
      .post(`/api/claims/${submitted.body.claim._id}/cancellation`)
      .set(auth(finder))
      .send({ reason: "Handover could not be completed." }),
    request(app)
      .post(`/api/claims/${submitted.body.claim._id}/handover-confirmation`)
      .set(auth(finder))
      .send({ confirm: true }),
  ]);
  for (const result of [claimantCancellation, finderCancellation, finderConfirmation]) {
    assert.ok([200, 400].includes(result.status), `unexpected status: ${result.status}`);
  }

  const claim = await Claim.findById(submitted.body.claim._id).select("+active +cancellation");
  const storedFound = await Item.findById(found.id);
  const storedLost = await Item.findById(lost.id);
  assert.equal(claim.active, false);
  if (claim.status === "completed") {
    assert.equal(storedFound.status, "resolved");
    assert.equal(storedLost.status, "resolved");
    assert.equal(Boolean(claim.handover.claimantConfirmedAt), true);
    assert.equal(Boolean(claim.handover.finderConfirmedAt), true);
  } else {
    assert.equal(claim.status, "cancelled");
    assert.equal(storedFound.status, "open");
    assert.equal(storedLost.status, "open");
    assert.equal(claim.cancellation.consents.length, 2);
    assert.equal(claim.cancellation.cancelledAt instanceof Date, true);
  }
});

test("resolved found items cannot receive claims and claim history prevents deletion", async () => {
  const resolved = await createFoundItem({ status: "resolved" });
  const denied = await submitClaim(resolved);
  assert.equal(denied.status, 409);

  const found = await createFoundItem();
  const submitted = await submitClaim(found);
  const rejected = await request(app)
    .post(`/api/claims/${submitted.body.claim._id}/reject`)
    .set(auth(finder))
    .send({});
  const deletion = await request(app).delete(`/api/items/${found.id}`).set(auth(finder));
  assert.equal(rejected.status, 200);
  assert.equal(deletion.status, 409);
});

test("invalid transitions and unconfirmed handover requests are rejected", async () => {
  const found = await createFoundItem();
  const pending = await submitClaim(found);
  const prematureConfirmation = await request(app)
    .post(`/api/claims/${pending.body.claim._id}/handover-confirmation`)
    .set(auth(claimant))
    .send({ confirm: true });
  const invalidConfirmation = await request(app)
    .post(`/api/claims/${pending.body.claim._id}/handover-confirmation`)
    .set(auth(claimant))
    .send({ confirm: false });
  const unauthorizedConfirmation = await request(app)
    .post(`/api/claims/${pending.body.claim._id}/handover-confirmation`)
    .set(auth(stranger))
    .send({ confirm: true });

  assert.equal(prematureConfirmation.status, 400);
  assert.equal(invalidConfirmation.status, 400);
  assert.equal(unauthorizedConfirmation.status, 403);
  assert.equal((await Item.findById(found.id)).status, "open");
});

test("claim requests remain unavailable when unique-index initialization fails", async () => {
  const found = await createFoundItem();
  const createIndexes = Claim.createIndexes;
  Claim.createIndexes = async () => {
    throw new Error("simulated index creation failure");
  };
  try {
    await assert.rejects(initializeClaimIndexes(), /simulated index creation failure/);
    assert.equal(areClaimIndexesReady(), false);
    const response = await submitClaim(found);
    assert.equal(response.status, 503);
    assert.equal(await Claim.countDocuments({}), 0);
  } finally {
    Claim.createIndexes = createIndexes;
    await initializeClaimIndexes();
  }
});
