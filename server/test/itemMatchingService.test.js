import assert from "node:assert/strict";
import { test } from "node:test";
import {
  incidentDateProximity,
  isDateCompatible,
  normalizeUniqueTokens,
  scoreItemMatch,
  uniqueTokenDiceSimilarity,
} from "../src/services/itemMatchingService.js";

test("normalization uses NFKC, lowercase, punctuation removal, whitespace and stop words", () => {
  assert.deepEqual(
    normalizeUniqueTokens("  ＨＥＬＰ!!  the blue  backpack... from  "),
    ["help", "blue", "backpack"],
  );
});

test("unique-token Dice similarity is normalized and duplicate-insensitive", () => {
  assert.equal(uniqueTokenDiceSimilarity("Blue blue backpack", "blue backpack"), 100);
  assert.equal(uniqueTokenDiceSimilarity("", ""), 100);
  assert.equal(uniqueTokenDiceSimilarity("phone", "backpack"), 0);
});

test("date proximity decreases linearly to zero at thirty or more days", () => {
  assert.equal(incidentDateProximity("2026-06-01", "2026-06-01"), 100);
  assert.equal(incidentDateProximity("2026-06-01", "2026-06-16"), 50);
  assert.equal(incidentDateProximity("2026-06-01", "2026-07-01"), 0);
});

test("date compatibility supports both directions and rejects found items predating lost items", () => {
  assert.equal(
    isDateCompatible(
      { type: "lost", incidentDate: new Date("2026-06-01") },
      { type: "found", incidentDate: new Date("2026-06-02") },
    ),
    true,
  );
  assert.equal(
    isDateCompatible(
      { type: "lost", incidentDate: new Date("2026-06-02") },
      { type: "found", incidentDate: new Date("2026-06-01") },
    ),
    false,
  );
  assert.equal(
    isDateCompatible(
      { type: "found", incidentDate: new Date("2026-06-02") },
      { type: "lost", incidentDate: new Date("2026-06-01") },
    ),
    true,
  );
});

test("weighted scoring clamps and rounds, and applies strong and possible thresholds", () => {
  const source = {
    title: "Blue backpack",
    category: "Bags",
    description: "Blue backpack notebook",
    location: "Central Library",
    incidentDate: new Date("2026-06-01"),
  };
  const strong = scoreItemMatch(source, {
    ...source,
  });
  assert.equal(strong.score, 100);
  assert.equal(strong.matchLevel, "strong");

  const excluded = scoreItemMatch(source, {
    title: "Unrelated",
    category: "Keys",
    description: "No shared text",
    location: "Station",
    incidentDate: new Date("2026-07-01"),
  });
  assert.equal(excluded.score, 0);
  assert.equal(excluded.matchLevel, null);

  const possibleCandidate = scoreItemMatch(source, {
    title: "Blue bag",
    category: "Bags",
    description: "Notebook",
    location: "Central Library",
    incidentDate: new Date("2026-06-01"),
  });
  assert.equal(possibleCandidate.matchLevel, possibleCandidate.score >= 80 ? "strong" : "possible");
});

test("production classification uses exact 59, 60, 79 and 80 boundaries", () => {
  const source = {
    title: ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"].join(" "),
    description: ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10"].join(" "),
    category: "Bags",
    location: "Central Library",
    incidentDate: new Date("2026-06-01"),
  };
  const candidateWithSharedCounts = (titleCount, descriptionCount) => {
    const titleShared = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"].slice(0, titleCount);
    const titleUnique = ["tx1", "tx2", "tx3", "tx4", "tx5", "tx6", "tx7", "tx8", "tx9", "tx10"].slice(titleCount);
    const descriptionShared = ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10"].slice(0, descriptionCount);
    const descriptionUnique = ["dx1", "dx2", "dx3", "dx4", "dx5", "dx6", "dx7", "dx8", "dx9", "dx10"].slice(descriptionCount);
    return {
      title: [...titleShared, ...titleUnique].join(" "),
      description: [...descriptionShared, ...descriptionUnique].join(" "),
      category: "Bags",
      location: "Central Library",
      incidentDate: new Date("2026-06-01"),
    };
  };

  const score59 = scoreItemMatch(source, candidateWithSharedCounts(1, 3));
  const score60 = scoreItemMatch(source, candidateWithSharedCounts(2, 2));
  const score79 = scoreItemMatch(source, candidateWithSharedCounts(3, 10));
  const score80 = scoreItemMatch(source, candidateWithSharedCounts(10, 0));

  assert.equal(score59.score, 59);
  assert.equal(score59.matchLevel, null);
  assert.equal(score60.score, 60);
  assert.equal(score60.matchLevel, "possible");
  assert.equal(score79.score, 79);
  assert.equal(score79.matchLevel, "possible");
  assert.equal(score80.score, 80);
  assert.equal(score80.matchLevel, "strong");
});
