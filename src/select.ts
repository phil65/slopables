/**
 * Which entries the gallery shows by default (and `index.json` marks `default: true`): per group
 * (an entry without a group is its own group) the featured entries, else the one with the highest
 * judge score if that score is at least DEFAULT_MIN_SCORE. Everything else is there under "show all".
 */

export const DEFAULT_MIN_SCORE = 50;

export interface Selectable {
  slug: string;
  group?: string;
  featured?: boolean;
  /** The judge score, 0-100. */
  score?: number;
}

export interface Selection {
  default: boolean;
  /** Why, for the label of a card: "featured", "best of its group", "score below 50", ... */
  reason: string;
}

const byQuality = (a: Selectable, b: Selectable) =>
  Number(b.featured ?? false) - Number(a.featured ?? false) || (b.score ?? -1) - (a.score ?? -1) || a.slug.localeCompare(b.slug);

export function selectDefaults(items: Selectable[]): Map<string, Selection> {
  const groups = new Map<string, Selectable[]>();
  for (const item of items) {
    const key = item.group ? `g:${item.group}` : `s:${item.slug}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const result = new Map<string, Selection>();
  for (const members of groups.values()) {
    members.sort(byQuality);
    const best = members[0]!;
    const hasFeatured = !!best.featured;
    for (const item of members) {
      if (item.featured) result.set(item.slug, { default: true, reason: "featured" });
      else if (hasFeatured || item !== best) {
        result.set(item.slug, { default: false, reason: `weaker variant of ${best.slug}` });
      } else if (item.score === undefined) result.set(item.slug, { default: false, reason: "no judge score" });
      else if (item.score < DEFAULT_MIN_SCORE) result.set(item.slug, { default: false, reason: `score below ${DEFAULT_MIN_SCORE}` });
      else result.set(item.slug, { default: true, reason: members.length > 1 ? "best of its group" : `score ${DEFAULT_MIN_SCORE} or more` });
    }
  }
  return result;
}
