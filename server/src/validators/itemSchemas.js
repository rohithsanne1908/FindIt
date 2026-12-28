import { z } from "zod";
import { itemCategories } from "../models/Item.js";

const titleSchema = z.string().trim().min(1).max(120);
const descriptionSchema = z.string().trim().min(1).max(2000);
const typeSchema = z.enum(["lost", "found"]);
const categorySchema = z.enum(itemCategories);
const locationSchema = z.string().trim().min(1).max(200);
const statusSchema = z.enum(["open", "resolved"]);
const incidentDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid YYYY-MM-DD date")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Use a valid calendar date")
  .refine((value) => value <= new Date().toISOString().slice(0, 10), "Incident date cannot be in the future")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

export const createItemSchema = z
  .object({
    title: titleSchema,
    description: descriptionSchema,
    type: typeSchema,
    category: categorySchema,
    location: locationSchema,
    incidentDate: incidentDateSchema,
  })
  .strict();

export const updateItemSchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    type: typeSchema.optional(),
    category: categorySchema.optional(),
    location: locationSchema.optional(),
    incidentDate: incidentDateSchema.optional(),
    status: statusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "At least one field is required");

const positiveInteger = (maximum) =>
  z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().max(maximum));

export const itemQuerySchema = z
  .object({
    page: positiveInteger(100).default(1),
    limit: positiveInteger(50).default(10),
    type: typeSchema.optional(),
    category: categorySchema.optional(),
    status: statusSchema.optional(),
    location: z.string().trim().min(1).max(200).optional(),
  })
  .strict();
