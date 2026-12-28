import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  approveClaimRequest,
  cancelClaimRequest,
  confirmHandoverRequest,
  getMyClaims,
  rejectClaimRequest,
  withdrawClaimRequest,
} from "../controllers/claimController.js";
import { authenticate } from "../middleware/authMiddleware.js";
import { areClaimIndexesReady } from "../services/claimService.js";

const router = Router();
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

router.use(authenticate);
router.use((req, res, next) => {
  if (!areClaimIndexesReady()) {
    return res.status(503).json({ success: false, message: "Claim service is initializing" });
  }
  return next();
});
router.get("/mine", claimReadRateLimit, getMyClaims);
router.post("/:claimId/approve", claimWriteRateLimit, approveClaimRequest);
router.post("/:claimId/reject", claimWriteRateLimit, rejectClaimRequest);
router.post("/:claimId/withdraw", claimWriteRateLimit, withdrawClaimRequest);
router.post("/:claimId/cancellation", claimWriteRateLimit, cancelClaimRequest);
router.post("/:claimId/handover-confirmation", claimWriteRateLimit, confirmHandoverRequest);

export default router;
