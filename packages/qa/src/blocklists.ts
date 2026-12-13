import lists from "../../../skills/livearte-website-builds/blocklists.json";

/** The versioned blocklists live with the skill so the build agent and the checker share one copy. */
export const BLOCKLISTS = lists;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-word (or whole-phrase), case-insensitive matcher for a list of terms. */
export function termRegex(terms: string[]): RegExp {
  const body = terms
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((t) => {
      const e = escape(t);
      const start = /^\w/.test(t) ? "\\b" : "";
      const end = /\w$/.test(t) ? "\\b" : "";
      return `${start}${e}${end}`;
    })
    .join("|");
  return new RegExp(body, "gi");
}

export function matchesOf(re: RegExp, text: string): string[] {
  return [...text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))].map((m) => m[0]);
}

/** Straighten curly quotes so "don’t" matches "don't". */
export const straighten = (s: string) => s.replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"');
