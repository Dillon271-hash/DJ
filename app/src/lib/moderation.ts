// Keeps Disko friendly: blocks slurs, hate speech, sexual content and
// self-harm taunts in anything people write that others can see —
// review notes, comments, usernames, crew names, "who were you with".
//
// Everyday swearing ("that drop was f***ing insane") is allowed on
// purpose; this is a nightlife app. Add a word to TERMS to block it too.
//
// The same list is enforced in the database (supabase/schema.sql,
// disko_flagged()), so a modified app can't get around it. If you change
// TERMS or PHRASES, regenerate the SQL with `node scripts/moderation-sql.mjs`.

/** Single words. Each letter may be repeated ("niiice" style evasion),
 *  and common endings (s, es, ed, ing) are matched too. */
export const TERMS = [
  // racial / ethnic / religious slurs
  "nigger", "nigga", "niggah", "kike", "chink", "gook", "wetback", "beaner",
  "raghead", "towelhead", "sandnigger", "paki", "coon", "jigaboo", "porchmonkey", "zipperhead",
  // anti-LGBTQ+ / ableist slurs
  "faggot", "fag", "fagot", "dyke", "tranny", "shemale", "retard", "retarded",
  // sexual / explicit
  "cunt", "pussy", "cock", "cocksucker", "blowjob", "handjob", "rimjob", "cum", "cumshot",
  "jizz", "porn", "porno", "dildo", "whore", "slut", "slutty", "nudes", "titties", "pussies", "rape", "rapist",
  "molest", "molester", "pedo", "pedophile", "paedophile",
  "penis", "vagina", "boob", "boobs", "tits", "anal", "anus", "genitals", "orgasm", "horny", "boner", "erection",
  "masturbate", "masturbating", "masturbation", "ejaculate", "semen", "testicle", "testicles", "scrotum", "clit",
  // hate
  "nazi", "heil", "kkk",
] as const;

/** Phrases, as small regexes over normalized text (lowercase a–z and single spaces). */
export const PHRASES = [
  "kill (your ?self|urself|yo self)",
  "kys",
  "go die",
  "hope (you|u) die",
  "white power",
  "sieg heil",
  "gas the",
] as const;

/** The worst terms, matched anywhere inside one-word names (usernames,
 *  crew names), where people glue words together to dodge the filter.
 *  Kept to words that don't hide inside ordinary words. */
export const NAME_TERMS = [
  "nigger", "nigga", "faggot", "cunt", "retard", "tranny", "whore", "kike", "chink", "wetback", "cocksucker", "jizz",
] as const;

// Kept short on purpose: "-er", "-in" and "-y" made ordinary words match
// (cocker spaniel, cumin, spicy).
const SUFFIX = "(s|es|z|ed|ing)?";

/** "nigger" -> "n+i+g+g+e+r+" — every letter may repeat, the count is a minimum. */
const stretch = (term: string) =>
  term
    .split("")
    .map((c) => `${c}+`)
    .join("");

/** The shared pattern body, used both here and (via the generator) in SQL. */
export const TERMS_PATTERN = `(${TERMS.map(stretch).join("|")})${SUFFIX}`;
export const PHRASES_PATTERN = `(${PHRASES.join("|")})`;
export const NAME_PATTERN = `(${NAME_TERMS.map(stretch).join("|")})`;
const nameRe = new RegExp(NAME_PATTERN);

const termRe = new RegExp(`^${TERMS_PATTERN}$`);
const phraseRe = new RegExp(`(^| )${PHRASES_PATTERN}( |$)`);

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", $: "s" };

/** Lowercase, strip accents, undo leetspeak, everything else becomes a space. */
export function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[0134578@$]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]+/g, " ")
    .trim();
}

/** True if the text contains something Disko doesn't allow. */
export function isFlagged(text: string | null | undefined): boolean {
  if (!text) return false;
  const n = normalize(text);
  if (!n) return false;
  if (phraseRe.test(n)) return true;
  return n.split(" ").some((w) => termRe.test(w));
}

/** Stricter check for usernames and crew names: also catches the worst
 *  terms glued into another word ("xxxmaster"). */
export function isFlaggedName(name: string | null | undefined): boolean {
  if (!name) return false;
  return isFlagged(name.replace(/[_.]/g, " ")) || nameRe.test(normalize(name).replace(/ /g, ""));
}

/** The message shown when something is blocked. */
export const FLAGGED_MESSAGE =
  "Disko keeps it friendly. Take out the slur or explicit language and try again.";
