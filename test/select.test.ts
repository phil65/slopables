import { expect, test } from "bun:test";
import { selectDefaults } from "../src/select.ts";

const pick = (items: Parameters<typeof selectDefaults>[0]) =>
  Object.fromEntries([...selectDefaults(items)].map(([slug, s]) => [slug, s.default]));

test("the best of each group with a score of 50 or more", () => {
  expect(
    pick([
      { slug: "hinge-a", group: "hinge", score: 82 },
      { slug: "hinge-b", group: "hinge", score: 67 },
      { slug: "gear", group: "gear", score: 49 },
      { slug: "lone", score: 50 },
      { slug: "unjudged" },
    ]),
  ).toEqual({ "hinge-a": true, "hinge-b": false, gear: false, lone: true, unjudged: false });
});

test("featured wins its group, whatever the score", () => {
  expect(
    pick([
      { slug: "a", group: "g", score: 90 },
      { slug: "b", group: "g", score: 20, featured: true },
      { slug: "c", featured: true },
    ]),
  ).toEqual({ a: false, b: true, c: true });
});

test("the reason says why an entry is not shown by default", () => {
  const s = selectDefaults([
    { slug: "a", group: "g", score: 90 },
    { slug: "b", group: "g", score: 70 },
    { slug: "c", score: 30 },
  ]);
  expect(s.get("a")).toEqual({ default: true, reason: "best of its group" });
  expect(s.get("b")).toEqual({ default: false, reason: "weaker variant of a" });
  expect(s.get("c")).toEqual({ default: false, reason: "score below 50" });
});
