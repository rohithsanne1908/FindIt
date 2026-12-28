import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import {
  browseItems,
  createItem,
  deleteItem,
  getItem,
  getMyItems,
  updateItem,
} from "../controllers/itemController.js";
import { authenticate } from "../middleware/authMiddleware.js";

const router = Router();
const browseRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { success: false, message: "Too many browse requests. Try again later." },
});

router.get("/my", authenticate, getMyItems);
router.post("/", authenticate, createItem);
router.get("/", browseRateLimit, browseItems);
router.get("/:id", getItem);
router.patch("/:id", authenticate, updateItem);
router.delete("/:id", authenticate, deleteItem);

export default router;
