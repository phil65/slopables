/**
 * Which entries the gallery shows by default (and `index.json` marks `default: true`): up to
 * DEFAULT_COUNT entries, in this order: the featured ones, then the best of each group (an entry
 * without a group is its own group), then the other variants; within each, by judge score. No score
 * floor: scores are relative to the runs judged together. Everything else is there under "show all".
 */

export const DEFAULT_COUNT = 20;

export interface Selectable {
  slug: string;
  group?: string;
  featured?: boolean;
  /** The judge score, 0-100. */
  score?: number;
}

export interface Selection {
  default: boolean;
  /** Why, for the label of a card: "featured", "best of its group", "variant of x", ... */
  reason: string;
}

const byQuality = (a: Selectable, b: Selectable) =>
  Number(b.featured ?? false) - Number(a.featured ?? false) ||
  (b.score ?? -1) - (a.score ?? -1) ||
  a.slug.localeCompare(b.slug);

export function selectDefaults(items: Selectable[], count = DEFAULT_COUNT): Map<string, Selection> {
  const groups = new Map<string, Selectable[]>();
  for (const item of items) {
    const key = item.group ? `g:${item.group}` : `s:${item.slug}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const featured: Selectable[] = [];
  const bests: Selectable[] = [];
  const variants: { item: Selectable; of: Selectable }[] = [];
  for (const members of groups.values()) {
    members.sort(byQuality);
    const best = members[0]!;
    for (const item of members) {
      if (item.featured) featured.push(item);
      else if (item === best) bests.push(item);
      else variants.push({ item, of: best });
    }
  }
  const reasons = new Map<Selectable, string>([
    ...featured.map((i) => [i, "featured"] as const),
    ...bests.map(
      (i) =>
        [
          i,
          (groups.get(i.group ? `g:${i.group}` : `s:${i.slug}`)?.length ?? 1) > 1
            ? "best of its group"
            : "only one of its kind",
        ] as const,
    ),
    ...variants.map(({ item, of }) => [item, `variant of ${of.slug}`] as const),
  ]);
  const order = [...featured.sort(byQuality), ...bests.sort(byQuality), ...variants.map((v) => v.item).sort(byQuality)];
  const result = new Map<string, Selection>();
  for (const [i, item] of order.entries()) {
    const reason = reasons.get(item)!;
    result.set(
      item.slug,
      i < count ? { default: true, reason } : { default: false, reason: `${reason}; beyond the first ${count}` },
    );
  }
  return result;
}
