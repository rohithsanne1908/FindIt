import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import app from "../src/app.js";
import User from "../src/models/User.js";
import { authenticate, requireRole } from "../src/middleware/authMiddleware.js";
import authRoutes from "../src/routes/authRoutes.js";

process.env.JWT_SECRET = "findit-auth-test-secret-with-at-least-32-chars";
process.env.JWT_EXPIRES_IN = "1h";

let mongo;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { dbName: "findit-auth-tests" });
  await User.init();
});

after(async () => {
  await mongoose.disconnect();
  if (mongo) {
    await mongo.stop();
  }
});

test("registration hashes the password, returns a token, and assigns only the user role", async () => {
  const response = await request(app).post("/api/auth/register").send({
    name: "Test User",
    email: "User@Example.com",
    password: "correct-horse-battery",
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.user.email, "user@example.com");
  assert.equal(response.body.user.role, "user");
  assert.equal(typeof response.body.token, "string");
  assert.equal("passwordHash" in response.body.user, false);
  assert.equal("password" in response.body.user, false);

  const user = await User.findById(response.body.user._id).select("+passwordHash");
  assert.notEqual(user.passwordHash, "correct-horse-battery");
  assert.equal(await bcrypt.compare("correct-horse-battery", user.passwordHash), true);
});

test("registration validates inputs and rejects attempts to set a role", async () => {
  const response = await request(app).post("/api/auth/register").send({
    name: "Escalation Attempt",
    email: "admin@example.com",
    password: "correct-horse-battery",
    role: "admin",
  });

  assert.equal(response.status, 400);
  assert.equal(await User.countDocuments({ email: "admin@example.com" }), 0);

  const invalid = await request(app).post("/api/auth/register").send({
    name: "",
    email: "not-an-email",
    password: "short",
  });
  assert.equal(invalid.status, 400);

  const invalidLogin = await request(app).post("/api/auth/login").send({
    email: "not-an-email",
    password: "",
  });
  assert.equal(invalidLogin.status, 400);
});

test("concurrent registrations for the same email create exactly one account", async () => {
  const payload = {
    name: "Concurrent User",
    email: "concurrent@example.com",
    password: "correct-horse-battery",
  };
  const responses = await Promise.all([
    request(app).post("/api/auth/register").send(payload),
    request(app).post("/api/auth/register").send(payload),
  ]);

  assert.deepEqual(
    responses.map(({ status }) => status).sort(),
    [201, 409],
  );
  assert.equal(await User.countDocuments({ email: payload.email }), 1);
});

test("login uses generic credential errors and /me returns the authenticated user", async () => {
  const login = await request(app).post("/api/auth/login").send({
    email: "user@example.com",
    password: "correct-horse-battery",
  });
  assert.equal(login.status, 200);
  assert.equal("passwordHash" in login.body.user, false);
  assert.equal(typeof jwt.decode(login.body.token).exp, "number");

  const wrongPassword = await request(app).post("/api/auth/login").send({
    email: "user@example.com",
    password: "not-the-password",
  });
  const missingUser = await request(app).post("/api/auth/login").send({
    email: "missing@example.com",
    password: "not-the-password",
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(missingUser.status, 401);
  assert.equal(wrongPassword.body.message, missingUser.body.message);

  const currentUser = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${login.body.token}`);
  assert.equal(currentUser.status, 200);
  assert.equal(currentUser.body.user.email, "user@example.com");
  assert.equal("passwordHash" in currentUser.body.user, false);
});

test("authentication rejects invalid and expired JWTs", async () => {
  const invalid = await request(app).get("/api/auth/me").set("Authorization", "Bearer invalid");
  const expiredToken = jwt.sign(
    {},
    process.env.JWT_SECRET,
    { algorithm: "HS256", subject: new mongoose.Types.ObjectId().toString(), expiresIn: -1 },
  );
  const expired = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${expiredToken}`);

  assert.equal(invalid.status, 401);
  assert.equal(expired.status, 401);
});

test("role middleware allows admins and denies users", async () => {
  const admin = await User.create({
    name: "Test Admin",
    email: "role-admin@example.com",
    passwordHash: await bcrypt.hash("admin-password", 12),
    role: "admin",
  });
  const user = await User.findOne({ email: "user@example.com" });
  const roleApp = express();
  roleApp.get("/admin", authenticate, requireRole("admin"), (req, res) => res.sendStatus(204));

  const makeToken = (id) =>
    jwt.sign({}, process.env.JWT_SECRET, {
      algorithm: "HS256",
      subject: id,
      expiresIn: "1h",
    });
  const adminResponse = await request(roleApp)
    .get("/admin")
    .set("Authorization", `Bearer ${makeToken(admin.id)}`);
  const userResponse = await request(roleApp)
    .get("/admin")
    .set("Authorization", `Bearer ${makeToken(user.id)}`);

  assert.equal(adminResponse.status, 204);
  assert.equal(userResponse.status, 403);
});

test("registration is rate limited after ten authentication attempts", async () => {
  const rateLimitedApp = express();
  rateLimitedApp.use((req, res, next) => {
    Object.defineProperty(req, "ip", { configurable: true, value: "198.51.100.42" });
    next();
  });
  rateLimitedApp.use(express.json());
  rateLimitedApp.use("/api/auth", authRoutes);

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await request(rateLimitedApp).post("/api/auth/register").send({});
    assert.equal(response.status, 400);
  }

  const limited = await request(rateLimitedApp).post("/api/auth/register").send({});
  assert.equal(limited.status, 429);
});
