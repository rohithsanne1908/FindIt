import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { getJwtSecret } from "../middleware/authMiddleware.js";
import { loginSchema, registerSchema } from "../validators/authSchemas.js";

const dummyPasswordHash = bcrypt.hash("FindIt invalid login placeholder", 10);

function createToken(user) {
  return jwt.sign({}, getJwtSecret(), {
    algorithm: "HS256",
    subject: user.id,
    expiresIn: getTokenExpiration(),
  });
}

function getTokenExpiration() {
  const expiresIn = process.env.JWT_EXPIRES_IN || "1h";
  const match = /^([1-9]\d*)(s|m|h|d)$/.exec(expiresIn);
  if (!match) {
    throw new Error("JWT_EXPIRES_IN must use a positive s, m, h, or d duration");
  }

  const unitsInSeconds = { s: 1, m: 60, h: 3600, d: 86400 };
  if (Number(match[1]) * unitsInSeconds[match[2]] > 31_536_000) {
    throw new Error("JWT_EXPIRES_IN cannot exceed one year");
  }

  return expiresIn;
}

function invalidInput(res, error) {
  return res.status(400).json({
    success: false,
    message: "Invalid request",
    errors: error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
  });
}

export async function register(req, res, next) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }

  try {
    getJwtSecret();
    getTokenExpiration();
    await User.init();
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: "user",
    });
    const token = createToken(user);
    return res.status(201).json({ success: true, token, user });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Email is already registered" });
    }
    return next(error);
  }
}

export async function login(req, res, next) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }

  try {
    getJwtSecret();
    getTokenExpiration();
    const user = await User.findOne({ email: parsed.data.email }).select("+passwordHash");
    const passwordHash = user?.passwordHash ?? (await dummyPasswordHash);
    const passwordMatches = await bcrypt.compare(parsed.data.password, passwordHash);
    if (!user || !passwordMatches) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }

    const token = createToken(user);
    return res.json({ success: true, token, user });
  } catch (error) {
    return next(error);
  }
}

export function getCurrentUser(req, res) {
  return res.json({ success: true, user: req.user });
}
