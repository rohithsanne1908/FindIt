import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  browseItems,
  createItem,
  deleteItem,
  getItem,
  getMyItems,
  getItemMatches,
  updateItem,
} from "../controllers/itemController.js";
import { authenticate } from "../middleware/authMiddleware.js";
import { areClaimIndexesReady } from "../services/claimService.js";
import { getItemClaims, submitClaim } from "../controllers/claimController.js";

const router = Router();
const browseRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many browse requests. Try again later." },
});
const matchingRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many matching requests. Try again later." },
});
const claimReadRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many claim requests. Try again later." },
});
const claimWriteRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many claim changes. Try again later." },
});

router.get("/my", authenticate, getMyItems);
router.post("/", authenticate, createItem);
router.get("/", browseRateLimit, browseItems);
router.get("/:id/matches", matchingRateLimit, authenticate, getItemMatches);
router.post("/:id/claims", claimWriteRateLimit, authenticate, requireClaimIndexes, submitClaim);
router.get("/:id/claims", claimReadRateLimit, authenticate, requireClaimIndexes, getItemClaims);
router.get("/:id", getItem);
router.patch("/:id", authenticate, updateItem);
router.delete("/:id", authenticate, deleteItem);

function requireClaimIndexes(req, res, next) {
  if (!areClaimIndexesReady()) {
    return res.status(503).json({ success: false, message: "Claim service is initializing" });
  }
  return next();
}

export default router;
