import { expect, test } from "bun:test";
import { selectDefaults } from "../src/select.ts";

const pick = (items: Parameters<typeof selectDefaults>[0], count?: number) =>
  Object.fromEntries([...selectDefaults(items, count)].map(([slug, s]) => [slug, s.default]));

test("up to the count: featured, then the best of each group, then the variants; no score floor", () => {
  const items = [
    { slug: "hinge-a", group: "hinge", score: 82 },
    { slug: "hinge-b", group: "hinge", score: 67 },
    { slug: "gear", group: "gear", score: 12 },
    { slug: "lone", score: 50 },
    { slug: "unjudged" },
    { slug: "fav", score: 5, featured: true },
  ];
  expect(pick(items)).toEqual({ "hinge-a": true, "hinge-b": true, gear: true, lone: true, unjudged: true, fav: true });
  // With room for 4: fav (featured), then the group bests by score: hinge-a, lone, gear
  expect(pick(items, 4)).toEqual({
    fav: true,
    "hinge-a": true,
    lone: true,
    gear: true,
    unjudged: false,
    "hinge-b": false,
  });
});

test("a variant only comes after every group's best", () => {
  expect(
    pick(
      [
        { slug: "a", group: "g", score: 90 },
        { slug: "b", group: "g", score: 80 },
        { slug: "c", score: 10 },
      ],
      2,
    ),
  ).toEqual({ a: true, c: true, b: false });
});

test("featured entries come first, whatever their score", () => {
  expect(
    pick(
      [
        { slug: "a", group: "g", score: 90 },
        { slug: "b", group: "g", score: 20, featured: true },
        { slug: "c", score: 95 },
      ],
      1,
    ),
  ).toEqual({ a: false, b: true, c: false });
});

test("the reason labels the card", () => {
  const s = selectDefaults(
    [
      { slug: "a", group: "g", score: 90 },
      { slug: "b", group: "g", score: 70 },
      { slug: "c", score: 30 },
    ],
    2,
  );
  expect(s.get("a")).toEqual({ default: true, reason: "best of its group" });
  expect(s.get("c")).toEqual({ default: true, reason: "only one of its kind" });
  expect(s.get("b")).toEqual({ default: false, reason: "variant of a; beyond the first 2" });
});
