// Prints the regex used by disko_flagged() in supabase/schema.sql, built
// from the same TERMS/PHRASES as src/lib/moderation.ts so the app and the
// database always agree. Run (Node 22.18+): node scripts/moderation-sql.mjs
const mod = await import(new URL("../src/lib/moderation.ts", import.meta.url));
// Line 1: disko_flagged() pattern. Line 2: disko_flagged_name() pattern.
console.log(`(^| )(${mod.TERMS_PATTERN}|${mod.PHRASES_PATTERN})( |$)`);
console.log(mod.NAME_PATTERN);
