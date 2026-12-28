import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import Item, { normalizeLocation } from "../models/Item.js";

export async function backfillItemLocations(itemModel = Item) {
  const cursor = itemModel.collection.find({}, { projection: { location: 1 } });
  let operations = [];
  let updated = 0;

  for await (const item of cursor) {
    operations.push({
      updateOne: {
        filter: { _id: item._id },
        update: { $set: { locationKey: normalizeLocation(item.location) } },
      },
    });
    if (operations.length === 500) {
      const result = await itemModel.bulkWrite(operations, { ordered: false });
      updated += result.modifiedCount;
      operations = [];
    }
  }

  if (operations.length > 0) {
    const result = await itemModel.bulkWrite(operations, { ordered: false });
    updated += result.modifiedCount;
  }

  const indexes = await itemModel.collection.indexes();
  const obsoleteLocationIndex = indexes.find(
    (index) =>
      JSON.stringify(index.key) ===
      JSON.stringify({ location: 1, createdAt: -1, _id: -1 }),
  );
  if (obsoleteLocationIndex) {
    await itemModel.collection.dropIndex(obsoleteLocationIndex.name);
  }
  await itemModel.collection.createIndex({ createdAt: -1, _id: -1 });
  await itemModel.collection.createIndex({ locationKey: 1, createdAt: -1, _id: -1 });

  return updated;
}

async function runBackfill() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("Set MONGODB_URI to a local MongoDB instance before running the backfill");
  }

  const host = new URL(uri).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Item location backfill is restricted to local MongoDB instances");
  }

  await mongoose.connect(uri);
  try {
    const updated = await backfillItemLocations();
    console.log(`Normalized locations for ${updated} item(s)`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runBackfill();
}
