import Item from "../models/Item.js";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "at",
  "for",
  "from",
  "in",
  "of",
  "on",
  "the",
  "to",
  "with",
]);

export function normalizeUniqueTokens(value) {
  const normalized = String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return [];
  }

  return [...new Set(normalized.split(" ").filter((token) => token && !STOP_WORDS.has(token)))];
}

export function uniqueTokenDiceSimilarity(left, right) {
  const leftTokens = normalizeUniqueTokens(left);
  const rightTokens = normalizeUniqueTokens(right);

  if (leftTokens.length === 0 && rightTokens.length === 0) {
    return 100;
  }
  if (leftTokens.length === 0 || rightTokens.length === 0) {
    return 0;
  }

  const leftSet = new Set(leftTokens);
  const rightSet = new Set(rightTokens);
  let intersection = 0;
  for (const token of leftSet) {
    if (rightSet.has(token)) {
      intersection += 1;
    }
  }

  return (2 * intersection * 100) / (leftSet.size + rightSet.size);
}

export function locationSimilarity(left, right) {
  const leftLocation = String(left ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const rightLocation = String(right ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  return leftLocation && leftLocation === rightLocation ? 100 : 0;
}

export function incidentDateProximity(sourceDate, candidateDate) {
  const source = new Date(sourceDate);
  const candidate = new Date(candidateDate);
  const sourceTime = Date.UTC(source.getUTCFullYear(), source.getUTCMonth(), source.getUTCDate());
  const candidateTime = Date.UTC(candidate.getUTCFullYear(), candidate.getUTCMonth(), candidate.getUTCDate());
  const differenceDays = Math.abs(candidateTime - sourceTime) / (24 * 60 * 60 * 1000);
  if (differenceDays >= 30) {
    return 0;
  }
  return 100 - (differenceDays / 30) * 100;
}

export function isDateCompatible(source, candidate) {
  if (source.type === "lost") {
    return candidate.type === "found" && candidate.incidentDate >= source.incidentDate;
  }
  return candidate.type === "lost" && candidate.incidentDate <= source.incidentDate;
}

export function scoreItemMatch(source, candidate) {
  const titleScore = uniqueTokenDiceSimilarity(source.title, candidate.title);
  const categoryScore = source.category === candidate.category ? 100 : 0;
  const descriptionScore = uniqueTokenDiceSimilarity(source.description, candidate.description);
  const locationScore = locationSimilarity(source.location, candidate.location);
  const dateScore = incidentDateProximity(source.incidentDate, candidate.incidentDate);

  const weighted =
    titleScore * 0.30 +
    categoryScore * 0.25 +
    descriptionScore * 0.20 +
    locationScore * 0.15 +
    dateScore * 0.10;
  const finalScore = Math.max(0, Math.min(100, Math.round(weighted)));

  return {
    score: finalScore,
    matchLevel: finalScore >= 80 ? "strong" : finalScore >= 60 ? "possible" : null,
    breakdown: {
      title: Math.round(titleScore),
      category: Math.round(categoryScore),
      description: Math.round(descriptionScore),
      location: Math.round(locationScore),
      incidentDate: Math.round(dateScore),
    },
  };
}

export async function findItemMatches(source) {
  if (source.status !== "open") {
    return [];
  }

  const oppositeType = source.type === "lost" ? "found" : "lost";
  const dateFilter =
    source.type === "lost"
      ? { incidentDate: { $gte: source.incidentDate } }
      : { incidentDate: { $lte: source.incidentDate } };

  const candidates = await Item.find({
    _id: { $ne: source._id },
    status: "open",
    type: oppositeType,
    category: source.category,
    reportedBy: { $ne: source.reportedBy },
    ...dateFilter,
  })
    .select("title description type category location locationKey incidentDate status reportedBy")
    .sort(
      source.type === "lost"
        ? { incidentDate: 1, _id: 1 }
        : { incidentDate: -1, _id: -1 },
    )
    .limit(500)
    .lean();

  const eligible = candidates
    .filter((candidate) => isDateCompatible(source, candidate))
    .map((candidate) => {
      const match = scoreItemMatch(source, candidate);
      const dayDifference = Math.abs(
        (new Date(candidate.incidentDate).setUTCHours(0, 0, 0, 0) -
          new Date(source.incidentDate).setUTCHours(0, 0, 0, 0)) /
          (24 * 60 * 60 * 1000),
      );
      return { candidate, match, dayDifference };
    })
    .filter(({ match }) => match.score >= 60)
    .sort((left, right) => {
      if (right.match.score !== left.match.score) {
        return right.match.score - left.match.score;
      }
      if (left.dayDifference !== right.dayDifference) {
        return left.dayDifference - right.dayDifference;
      }
      return left.candidate._id.toString().localeCompare(right.candidate._id.toString());
    })
    .slice(0, 10);

  return eligible.map(({ candidate, match }) => ({
    item: candidate,
    score: match.score,
    matchLevel: match.matchLevel,
    scoreBreakdown: match.breakdown,
  }));
}
