export const ITEM_CATEGORIES = [
  "Electronics",
  "Documents",
  "Wallets",
  "Keys",
  "Bags",
  "Clothing",
  "Accessories",
  "Other",
];

export function formatDate(value) {
  if (!value) {
    return "Date unavailable";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function toDateInput(value) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export function isFutureDate(value) {
  return Boolean(value && value > new Date().toISOString().slice(0, 10));
}

export function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}
