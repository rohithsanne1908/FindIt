import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import app from "../src/app.js";
import Item from "../src/models/Item.js";
import itemRoutes from "../src/routes/itemRoutes.js";
import { backfillItemLocations } from "../src/scripts/backfillItemLocations.js";
import { initializeClaimIndexes } from "../src/services/claimService.js";
import User from "../src/models/User.js";

process.env.JWT_SECRET = "findit-item-test-secret-with-at-least-32-chars";
process.env.JWT_EXPIRES_IN = "1h";

const categories = [
  "Electronics",
  "Documents",
  "Wallets",
  "Keys",
  "Bags",
  "Clothing",
  "Accessories",
  "Other",
];
const report = (overrides = {}) => ({
  title: "Blue backpack",
  description: "A blue backpack with a notebook inside",
  type: "lost",
  category: "Bags",
  location: "Central Library",
  incidentDate: "2026-06-01",
  ...overrides,
});

let mongo;
let owner;
let otherUser;
let ownerToken;
let otherToken;

function tokenFor(user) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: "HS256",
    subject: user.id,
    expiresIn: "1h",
  });
}

function authenticated(token = ownerToken) {
  return { Authorization: `Bearer ${token}` };
}

before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: "findit-item-tests" });
  await initializeClaimIndexes();
  owner = await User.create({
    name: "Report Owner",
    email: "owner@example.com",
    passwordHash: "test-hash",
  });
  otherUser = await User.create({
    name: "Other Reporter",
    email: "other@example.com",
    passwordHash: "other-test-hash",
  });
  ownerToken = tokenFor(owner);
  otherToken = tokenFor(otherUser);
});

beforeEach(async () => {
  await Item.deleteMany({});
});

after(async () => {
  await mongoose.disconnect();
  if (mongo) {
    await mongo.stop();
  }
});

test("creating a report requires authentication, validates input, and always starts open", async () => {
  const unauthorized = await request(app).post("/api/items").send(report());
  assert.equal(unauthorized.status, 401);

  const created = await request(app)
    .post("/api/items")
    .set(authenticated())
    .send(report());
  assert.equal(created.status, 201);
  assert.equal(created.body.success, true);
  assert.equal(created.body.item.status, "open");
  assert.equal(created.body.item.title, "Blue backpack");
  assert.equal("reportedBy" in created.body.item, false);
  assert.equal("email" in created.body.item, false);
  assert.equal("passwordHash" in created.body.item, false);

  const override = await request(app)
    .post("/api/items")
    .set(authenticated())
    .send(report({ status: "resolved" }));
  assert.equal(override.status, 400);
  assert.equal(await Item.countDocuments({}), 1);
});

test("creation rejects unknown fields, invalid categories, invalid dates, and future incident dates", async () => {
  const unknown = await request(app)
    .post("/api/items")
    .set(authenticated())
    .send(report({ admin: true }));
  const badCategory = await request(app)
    .post("/api/items")
    .set(authenticated())
    .send(report({ category: "Pets" }));
  const malformedDate = await request(app)
    .post("/api/items")
    .set(authenticated())
    .send(report({ incidentDate: "2026-02-30" }));
  const futureDate = await request(app)
    .post("/api/items")
    .set(authenticated())
    .send(report({ incidentDate: "2999-01-01" }));

  assert.equal(unknown.status, 400);
  assert.equal(badCategory.status, 400);
  assert.equal(malformedDate.status, 400);
  assert.equal(futureDate.status, 400);
  assert.equal(await Item.countDocuments({}), 0);
});

test("public browse and detail omit reporter information and support filters", async () => {
  const created = await Item.create([
    { ...report(), reportedBy: owner._id },
    { ...report({ title: "Found keys", type: "found", category: "Keys" }), reportedBy: otherUser._id },
    { ...report({ title: "Lost phone", category: "Electronics" }), reportedBy: owner._id },
  ]);

  const response = await request(app).get("/api/items").query({ type: "found", category: "Keys" });
  assert.equal(response.status, 200);
  assert.equal(response.body.items.length, 1);
  assert.equal(response.body.items[0].title, "Found keys");
  assert.equal("reportedBy" in response.body.items[0], false);
  assert.equal("email" in response.body.items[0], false);
  assert.equal("passwordHash" in response.body.items[0], false);

  const detail = await request(app).get(`/api/items/${created[0].id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.item.title, "Blue backpack");
  assert.equal("reportedBy" in detail.body.item, false);
});

test("browse validates filters and pagination, defaults to ten, and caps the page at 100", async () => {
  await Item.insertMany(
    Array.from({ length: 12 }, (_, index) => ({
      ...report({ title: `Report ${index}` }),
      reportedBy: owner._id,
    })),
  );
  const defaults = await request(app).get("/api/items");
  assert.equal(defaults.status, 200);
  assert.equal(defaults.body.items.length, 10);
  assert.equal(defaults.body.pagination.limit, 10);
  assert.equal(defaults.body.pagination.total, 12);

  const maxLimit = await request(app).get("/api/items").query({ limit: 50 });
  assert.equal(maxLimit.status, 200);
  assert.equal(maxLimit.body.items.length, 12);
  assert.deepEqual(Object.keys(defaults.body.pagination), ["page", "limit", "total", "pages"]);

  const maxPage = await request(app).get("/api/items").query({ page: 100 });
  assert.equal(maxPage.status, 200);
  assert.equal(maxPage.body.pagination.page, 100);

  for (const query of [
    { limit: 51 },
    { page: 0 },
    { page: 101 },
    { page: 999999999999999999999999999999 },
    { page: "not-a-number" },
    { type: "missing" },
    { status: "claimed" },
    { unexpected: "value" },
  ]) {
    const invalid = await request(app).get("/api/items").query(query);
    assert.equal(invalid.status, 400);
  }
});

test("location filtering is case- and whitespace-normalized exact matching", async () => {
  await Item.create([
    { ...report({ location: " Central   Library " }), reportedBy: owner._id },
    { ...report({ title: "Central Station", location: "Central Station" }), reportedBy: owner._id },
  ]);

  const normalizedMatch = await request(app).get("/api/items").query({ location: "  central  library " });
  const partialMatch = await request(app).get("/api/items").query({ location: "central" });
  assert.equal(normalizedMatch.status, 200);
  assert.deepEqual(normalizedMatch.body.items.map(({ title }) => title), ["Blue backpack"]);
  assert.equal(partialMatch.status, 200);
  assert.deepEqual(partialMatch.body.items, []);
});

test("location backfill normalizes existing records and removes the redundant location index", async () => {
  const legacy = await Item.collection.insertOne({
    title: "Legacy report",
    description: "Existing item without normalized location",
    type: "lost",
    category: "Other",
    location: "  Old   Hall ",
    incidentDate: new Date("2026-06-01T00:00:00.000Z"),
    status: "open",
    reportedBy: owner._id,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await Item.collection.createIndex({ location: 1, createdAt: -1, _id: -1 });

  assert.equal(await backfillItemLocations(), 1);
  const normalized = await Item.collection.findOne({ _id: legacy.insertedId });
  const indexes = await Item.collection.indexes();
  assert.equal(normalized.locationKey, "old hall");
  assert.equal(
    indexes.some(
      (index) =>
        JSON.stringify(index.key) ===
        JSON.stringify({ location: 1, createdAt: -1, _id: -1 }),
    ),
    false,
  );
  assert.equal(
    indexes.some(
      (index) =>
        JSON.stringify(index.key) ===
        JSON.stringify({ createdAt: -1, _id: -1 }),
    ),
    true,
  );
});

test("public browse is rate limited independently at 120 requests per minute", async () => {
  const rateLimitedApp = express();
  rateLimitedApp.use((req, res, next) => {
    Object.defineProperty(req, "ip", { configurable: true, value: "198.51.100.88" });
    next();
  });
  rateLimitedApp.use("/api/items", itemRoutes);

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const response = await request(rateLimitedApp).get("/api/items");
    assert.equal(response.status, 200);
  }
  const limited = await request(rateLimitedApp).get("/api/items");
  assert.equal(limited.status, 429);
});

test("browse ordering is stable by createdAt and then _id, both descending", async () => {
  const createdAt = new Date("2026-06-01T12:00:00.000Z");
  const docs = await Item.create([
    { ...report({ title: "First ID" }), reportedBy: owner._id, createdAt },
    { ...report({ title: "Second ID" }), reportedBy: owner._id, createdAt },
    { ...report({ title: "Newer" }), reportedBy: owner._id, createdAt: new Date(createdAt.getTime() + 1000) },
  ]);
  const sameTime = docs.slice(0, 2).sort((a, b) => b._id.toString().localeCompare(a._id.toString()));
  const response = await request(app).get("/api/items");

  assert.equal(response.status, 200);
  assert.deepEqual(
    response.body.items.map(({ _id }) => _id),
    [docs[2].id, ...sameTime.map(({ id }) => id)],
  );
});

test("personal reports require authentication and contain only the current user's reports", async () => {
  await Item.create([
    { ...report(), reportedBy: owner._id },
    { ...report({ title: "Other person's report" }), reportedBy: otherUser._id },
  ]);

  const unauthorized = await request(app).get("/api/items/my");
  assert.equal(unauthorized.status, 401);

  const response = await request(app).get("/api/items/my").set(authenticated());
  assert.equal(response.status, 200);
  assert.equal(response.body.items.length, 1);
  assert.equal(response.body.items[0].title, "Blue backpack");
  assert.equal("reportedBy" in response.body.items[0], false);
});

test("only owners can update and delete, and PATCH validates ownership and fields", async () => {
  const item = await Item.create({ ...report(), reportedBy: owner._id });

  const forbiddenPatch = await request(app)
    .patch(`/api/items/${item.id}`)
    .set(authenticated(otherToken))
    .send({ title: "Hijacked" });
  const forbiddenDelete = await request(app)
    .delete(`/api/items/${item.id}`)
    .set(authenticated(otherToken));
  assert.equal(forbiddenPatch.status, 403);
  assert.equal(forbiddenDelete.status, 403);

  const empty = await request(app)
    .patch(`/api/items/${item.id}`)
    .set(authenticated())
    .send({});
  const unknown = await request(app)
    .patch(`/api/items/${item.id}`)
    .set(authenticated())
    .send({ reportedBy: otherUser.id });
  assert.equal(empty.status, 400);
  assert.equal(unknown.status, 400);
  assert.equal((await Item.findById(item.id)).title, "Blue backpack");

  const updated = await request(app)
    .patch(`/api/items/${item.id}`)
    .set(authenticated())
    .send({ status: "resolved", title: "Updated backpack" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.item.status, "resolved");
  assert.equal(updated.body.item.title, "Updated backpack");

  const deleted = await request(app).delete(`/api/items/${item.id}`).set(authenticated());
  assert.equal(deleted.status, 200);
  assert.equal(await Item.exists({ _id: item._id }), null);
});

test("item routes distinguish invalid IDs, nonexistent items, and ownership failures", async () => {
  const invalidGet = await request(app).get("/api/items/not-an-object-id");
  const shortGet = await request(app).get("/api/items/123456789012");
  const missingGet = await request(app).get(`/api/items/${new mongoose.Types.ObjectId()}`);
  const invalidPatch = await request(app)
    .patch("/api/items/not-an-object-id")
    .set(authenticated())
    .send({ title: "Changed" });
  const missingPatch = await request(app)
    .patch(`/api/items/${new mongoose.Types.ObjectId()}`)
    .set(authenticated())
    .send({ title: "Changed" });
  const missingDelete = await request(app)
    .delete(`/api/items/${new mongoose.Types.ObjectId()}`)
    .set(authenticated());

  assert.equal(invalidGet.status, 400);
  assert.equal(shortGet.status, 400);
  assert.equal(missingGet.status, 404);
  assert.equal(invalidPatch.status, 400);
  assert.equal(missingPatch.status, 404);
  assert.equal(missingDelete.status, 404);
});

test("all fixed item categories are accepted", async () => {
  for (const category of categories) {
    const response = await request(app)
      .post("/api/items")
      .set(authenticated())
      .send(report({ category }));
    assert.equal(response.status, 201, `category ${category}`);
  }
});

test("item matching requires authentication, validates IDs, and verifies ownership", async () => {
  const source = await Item.create({ ...report(), reportedBy: owner._id });

  const unauthorized = await request(app).get(`/api/items/${source.id}/matches`);
  assert.equal(unauthorized.status, 401);

  const forbidden = await request(app)
    .get(`/api/items/${source.id}/matches`)
    .set(authenticated(otherToken));
  assert.equal(forbidden.status, 403);

  const invalid = await request(app)
    .get("/api/items/not-an-object-id/matches")
    .set(authenticated());
  assert.equal(invalid.status, 400);

  const missing = await request(app)
    .get(`/api/items/${new mongoose.Types.ObjectId()}/matches`)
    .set(authenticated());
  assert.equal(missing.status, 404);
});

test("lost-to-found matching returns public privacy-safe weighted matches", async () => {
  const source = await Item.create({
    ...report(),
    reportedBy: owner._id,
  });
  await Item.create([
    {
      ...report({
        title: "Blue backpack",
        description: "A blue backpack with a notebook inside",
        type: "found",
      }),
      incidentDate: "2026-06-01",
      reportedBy: otherUser._id,
    },
    {
      ...report({
        title: "Blue backpack",
        description: "A blue backpack with a notebook inside",
        type: "found",
        category: "Keys",
      }),
      incidentDate: "2026-06-01",
      reportedBy: otherUser._id,
    },
  ]);

  const response = await request(app)
    .get(`/api/items/${source.id}/matches`)
    .set(authenticated());

  assert.equal(response.status, 200);
  assert.equal(response.body.matches.length, 1);
  const match = response.body.matches[0];
  assert.equal(match.score, 100);
  assert.equal(match.matchLevel, "strong");
  assert.equal("reportedBy" in match.item, false);
  assert.equal("locationKey" in match.item, false);
  assert.equal("email" in match.item, false);
  assert.deepEqual(Object.keys(match.scoreBreakdown), [
    "title",
    "category",
    "description",
    "location",
    "incidentDate",
  ]);
});

test("found-to-lost matching rejects lost reports predating the found report", async () => {
  const source = await Item.create({
    ...report({ type: "found", title: "Found blue backpack" }),
    reportedBy: owner._id,
  });
  await Item.create([
    {
      ...report({
        title: "Blue backpack",
        type: "lost",
        incidentDate: "2026-06-02",
      }),
      reportedBy: otherUser._id,
    },
    {
      ...report({
        title: "Blue backpack",
        type: "lost",
        incidentDate: "2026-05-31",
      }),
      reportedBy: otherUser._id,
    },
  ]);

  const response = await request(app)
    .get(`/api/items/${source.id}/matches`)
    .set(authenticated());

  assert.equal(response.status, 200);
  assert.equal(response.body.matches.length, 1);
  assert.equal(response.body.matches[0].item.incidentDate.startsWith("2026-05-31"), true);
});

test("closed sources return an empty match list and are not automatically changed", async () => {
  const source = await Item.create({
    ...report({ status: "resolved" }),
    reportedBy: owner._id,
  });
  await Item.create({
    ...report({ type: "found" }),
    reportedBy: otherUser._id,
  });

  const response = await request(app)
    .get(`/api/items/${source.id}/matches`)
    .set(authenticated());

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.matches, []);
  assert.equal((await Item.findById(source.id)).status, "resolved");
});

test("candidate eligibility excludes same-user, same-type, wrong-category and resolved candidates", async () => {
  const source = await Item.create({
    ...report({ incidentDate: "2026-06-01" }),
    reportedBy: owner._id,
  });
  await Item.create([
    { ...report({ title: "Owner lost", incidentDate: "2026-06-01" }), reportedBy: owner._id },
    { ...report({ title: "Wrong category", category: "Keys", type: "found" }), reportedBy: otherUser._id },
    { ...report({ title: "Resolved", type: "found", status: "resolved" }), reportedBy: otherUser._id },
    { ...report({ title: "Predating", type: "found", incidentDate: "2026-05-31" }), reportedBy: otherUser._id },
  ]);

  const response = await request(app)
    .get(`/api/items/${source.id}/matches`)
    .set(authenticated());

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.matches, []);
});

test("matching is capped at ten results and is deterministically ordered", async () => {
  const source = await Item.create({
    ...report({ incidentDate: "2026-06-01" }),
    reportedBy: owner._id,
  });
  await Item.insertMany(
    Array.from({ length: 12 }, (_, index) => ({
      ...report({
        title: "Blue backpack",
        description: "A blue backpack with a notebook inside",
        type: "found",
        incidentDate: "2026-06-01",
      }),
      reportedBy: otherUser._id,
    })),
  );

  const first = await request(app).get(`/api/items/${source.id}/matches`).set(authenticated());
  const second = await request(app).get(`/api/items/${source.id}/matches`).set(authenticated());

  assert.equal(first.status, 200);
  assert.equal(first.body.matches.length, 10);
  assert.deepEqual(
    first.body.matches.map(({ item }) => item._id),
    second.body.matches.map(({ item }) => item._id),
  );
});

test("candidate retrieval is capped at 500 eligible candidates", async () => {
  const source = await Item.create({
    ...report({ incidentDate: "2026-06-01" }),
    reportedBy: owner._id,
  });
  await Item.insertMany([
    ...Array.from({ length: 10 }, (_, index) => ({
      ...report({
        title: "Blue backpack",
        description: "A blue backpack with a notebook inside",
        type: "found",
        incidentDate: "2026-06-01",
      }),
      reportedBy: otherUser._id,
    })),
    ...Array.from({ length: 490 }, (_, index) => ({
      ...report({
        title: `Low candidate ${index}`,
        description: "Nothing in common",
        type: "found",
        incidentDate: "2026-06-01",
      }),
      reportedBy: otherUser._id,
    })),
  ]);
  const outsideFirst500 = await Item.create({
    ...report({
      title: "Blue backpack",
      description: "A blue backpack with a notebook inside",
      type: "found",
      incidentDate: "2026-06-02",
    }),
    reportedBy: otherUser._id,
  });

  const response = await request(app)
    .get(`/api/items/${source.id}/matches`)
    .set(authenticated());

  assert.equal(response.status, 200);
  assert.equal(response.body.matches.length, 10);
  assert.equal(
    response.body.matches.some(({ item }) => item._id === outsideFirst500.id),
    false,
  );
});

test("matching queries use the compound index without blocking sorts in both directions", async () => {
  await Item.create({
    ...report({ incidentDate: "2026-06-01" }),
    reportedBy: owner._id,
  });
  await Item.create({
    ...report({ type: "found", incidentDate: "2026-06-02" }),
    reportedBy: otherUser._id,
  });

  const source = await Item.findOne({ reportedBy: owner._id }).select("+reportedBy");
  const baseFilter = {
    status: "open",
    category: source.category,
    reportedBy: { $ne: source.reportedBy },
  };

  function assertNoBlockingSort(explanation) {
    function containsStage(stage, name) {
      if (!stage) {
        return false;
      }
      if (stage.stage === name) {
        return true;
      }
      if (stage.inputStage) {
        return containsStage(stage.inputStage, name);
      }
      if (stage.inputStages) {
        return stage.inputStages.some((inputStage) => containsStage(inputStage, name));
      }
      return false;
    }

    const winningPlan = explanation.queryPlanner?.winningPlan;
    const serializedWinningPlan = JSON.stringify(winningPlan);
    assert.equal(
      serializedWinningPlan.includes("status_1_type_1_category_1_incidentDate_1__id_1"),
      true,
      serializedWinningPlan,
    );
    assert.equal(containsStage(winningPlan, "SORT"), false, serializedWinningPlan);
    assert.equal(
      containsStage(explanation.executionStats?.executionStages, "SORT"),
      false,
      JSON.stringify(explanation.executionStats?.executionStages),
    );
  }

  const lostDirection = await Item.find({
    ...baseFilter,
    type: "found",
    incidentDate: { $gte: source.incidentDate },
  })
    .sort({ incidentDate: 1, _id: 1 })
    .limit(500)
    .explain("executionStats");
  assertNoBlockingSort(lostDirection);

  const foundSource = await Item.findOne({ type: "found" }).select("+reportedBy");
  const foundDirection = await Item.find({
    ...baseFilter,
    type: "lost",
    incidentDate: { $lte: foundSource.incidentDate },
  })
    .sort({ incidentDate: -1, _id: -1 })
    .limit(500)
    .explain("executionStats");
  assertNoBlockingSort(foundDirection);
});

test("matching requests are independently rate limited at 30 per minute", async () => {
  const rateLimitedApp = express();
  rateLimitedApp.use((req, res, next) => {
    Object.defineProperty(req, "ip", { configurable: true, value: "198.51.100.89" });
    next();
  });
  rateLimitedApp.use("/api/items", itemRoutes);

  for (let attempt = 0; attempt < 30; attempt += 1) {
    await request(rateLimitedApp).get("/api/items/not-an-object-id/matches");
  }
  const limited = await request(rateLimitedApp).get("/api/items/not-an-object-id/matches");
  assert.equal(limited.status, 429);
});
