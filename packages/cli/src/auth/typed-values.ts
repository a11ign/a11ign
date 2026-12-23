/**
 * What must not reach the sign-in trail because the run typed it (`auth-trail.ts` records what a screen showed, and a screen can
 * show a value back). PURE: values in, a yes or no out.
 */

/** Compared without case, spaces, hyphens or base32 padding: a page lowercases an address and groups a seed or a code. */
const squashed = (text: string): string => text.replace(/[\s=-]+/g, "").toLowerCase();

/** A run of this many digits may be a one-time code. */
const CODE_LIKE = /\d{6}/;
/** Digits and nothing else: a code shown one box or one group at a time. */
const DIGITS_ONLY = /^\d+$/;
/** A shorter piece of a value is too common a word fragment to say it came from the value. */
const MIN_PIECE = 4;

/** The values the environment holds under these names. An `otpauth:` URI's seed is listed apart: a page shows the seed alone. */
export function typedValues(names: readonly (string | undefined)[], env: Readonly<Record<string, string | undefined>>): string[] {
  const values = names.map((name) => (name === undefined ? "" : env[name] ?? ""));
  const seeds = values.map((value) => (URL.canParse(value) ? new URL(value).searchParams.get("secret") ?? "" : ""));
  return [...values, ...seeds].filter((value) => squashed(value) !== "");
}

/** The whole of one of the values is in the text. */
export function holdsTypedValue(text: string, values: readonly string[]): boolean {
  const seen = squashed(text);
  return values.some((value) => seen.includes(squashed(value)));
}

/**
 * May a run of page text be recorded? Stricter than `holdsTypedValue`, because new text is what a page says ABOUT what was typed:
 * a value split across elements arrives in pieces, and a code is made by the run rather than listed among its values.
 */
export function mayRecordText(text: string, values: readonly string[]): boolean {
  const seen = squashed(text);
  if (seen === "" || DIGITS_ONLY.test(seen) || CODE_LIKE.test(seen)) return false;
  if (holdsTypedValue(text, values)) return false;
  return seen.length < MIN_PIECE || !values.some((value) => squashed(value).includes(seen));
}
