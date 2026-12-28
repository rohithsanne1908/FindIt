import mongoose from "mongoose";
import Item, { normalizeLocation } from "../models/Item.js";
import {
  createItemSchema,
  itemQuerySchema,
  updateItemSchema,
} from "../validators/itemSchemas.js";
import { findItemMatches } from "../services/itemMatchingService.js";
import {
  ClaimServiceError,
  lockItemForMutation,
  runClaimTransaction,
} from "../services/claimService.js";

const publicItemFields = [
  "_id",
  "title",
  "description",
  "type",
  "category",
  "location",
  "incidentDate",
  "status",
  "createdAt",
  "updatedAt",
];

function toPublicItem(item) {
  const source = typeof item.toObject === "function" ? item.toObject() : item;
  return Object.fromEntries(publicItemFields.map((field) => [field, source[field]]));
}

function invalidInput(res, error) {
  return res.status(400).json({
    success: false,
    message: "Invalid request",
    errors: error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
  });
}

function parseQuery(req, res) {
  const parsed = itemQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    invalidInput(res, parsed.error);
    return null;
  }
  return parsed.data;
}

function filtersFromQuery(query) {
  const filters = {};
  for (const field of ["type", "category", "status"]) {
    if (query[field]) {
      filters[field] = query[field];
    }
  }
  if (query.location) {
    filters.locationKey = normalizeLocation(query.location);
  }
  return filters;
}

async function listItems(req, res, next, ownerId) {
  try {
    const query = parseQuery(req, res);
    if (!query) {
      return;
    }
    const filters = filtersFromQuery(query);
    if (ownerId) {
      filters.reportedBy = ownerId;
    }
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      Item.find(filters).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).lean(),
      Item.countDocuments(filters),
    ]);
    return res.json({
      success: true,
      items: items.map(toPublicItem),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createItem(req, res, next) {
  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }

  try {
    const item = await Item.create({ ...parsed.data, reportedBy: req.user._id });
    return res.status(201).json({ success: true, item: toPublicItem(item) });
  } catch (error) {
    return next(error);
  }
}

export function browseItems(req, res, next) {
  return listItems(req, res, next);
}

export function getMyItems(req, res, next) {
  return listItems(req, res, next, req.user._id);
}

export async function getItem(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid item id" });
  }

  try {
    const item = await Item.findById(req.params.id).lean();
    if (!item) {
      return res.status(404).json({ success: false, message: "Item not found" });
    }
    return res.json({ success: true, item: toPublicItem(item) });
  } catch (error) {
    return next(error);
  }
}

export async function getItemMatches(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid item id" });
  }

  try {
    const ownedItem = await findOwnedItem(req, res);
    if (!ownedItem) {
      return;
    }

    const matches = await findItemMatches(ownedItem);
    return res.json({
      success: true,
      matches: matches.map(({ item, score, matchLevel, scoreBreakdown }) => ({
        item: toPublicItem(item),
        score,
        matchLevel,
        scoreBreakdown: {
          title: {
            score: scoreBreakdown.title,
            weight: 30,
            weightedScore: Number((scoreBreakdown.title * 0.30).toFixed(2)),
          },
          category: {
            score: scoreBreakdown.category,
            weight: 25,
            weightedScore: Number((scoreBreakdown.category * 0.25).toFixed(2)),
          },
          description: {
            score: scoreBreakdown.description,
            weight: 20,
            weightedScore: Number((scoreBreakdown.description * 0.20).toFixed(2)),
          },
          location: {
            score: scoreBreakdown.location,
            weight: 15,
            weightedScore: Number((scoreBreakdown.location * 0.15).toFixed(2)),
          },
          incidentDate: {
            score: scoreBreakdown.incidentDate,
            weight: 10,
            weightedScore: Number((scoreBreakdown.incidentDate * 0.10).toFixed(2)),
          },
        },
      })),
    });
  } catch (error) {
    return next(error);
  }
}

async function findOwnedItem(req, res) {
  const item = await Item.findById(req.params.id).select("+reportedBy");
  if (!item) {
    res.status(404).json({ success: false, message: "Item not found" });
    return null;
  }
  if (!item.reportedBy.equals(req.user._id)) {
    res.status(403).json({ success: false, message: "You do not own this item" });
    return null;
  }
  return item;
}

export async function updateItem(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid item id" });
  }
  const parsed = updateItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return invalidInput(res, parsed.error);
  }

  try {
    const updated = await runClaimTransaction(async (session) => {
      await lockItemForMutation({
        itemId: req.params.id,
        ownerId: req.user._id,
        session,
      });
      return Item.findOneAndUpdate(
        { _id: req.params.id, reportedBy: req.user._id },
        {
          $set: {
            ...parsed.data,
            ...(parsed.data.location
              ? { locationKey: normalizeLocation(parsed.data.location) }
              : {}),
          },
        },
        { returnDocument: "after", runValidators: true, session },
      );
    });
    if (!updated) {
      return res.status(404).json({ success: false, message: "Item not found" });
    }
    return res.json({ success: true, item: toPublicItem(updated) });
  } catch (error) {
    if (error instanceof ClaimServiceError || error?.code === 11000) {
      return res.status(error.status ?? 409).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
}

export async function deleteItem(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ success: false, message: "Invalid item id" });
  }

  try {
    const deleted = await runClaimTransaction(async (session) => {
      await lockItemForMutation({
        itemId: req.params.id,
        ownerId: req.user._id,
        session,
        includeHistory: true,
      });
      return Item.findOneAndDelete(
        { _id: req.params.id, reportedBy: req.user._id },
        { session },
      );
    });
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Item not found" });
    }
    return res.json({ success: true, message: "Item deleted" });
  } catch (error) {
    if (error instanceof ClaimServiceError || error?.code === 11000) {
      return res.status(error.status ?? 409).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
}
