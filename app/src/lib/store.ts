import { create } from "zustand";
import type { SupabaseClient, Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { deleteSetMedia } from "./media";
import type { Bucket, DraftLog, SetLog } from "./types";
import { isFlagged, isFlaggedName } from "./moderation";

// Every store action below only runs once App.tsx has confirmed
// isSupabaseConfigured and mounted the rest of the app, so `supabase` is
// never actually null here — this just gives a clear error instead of a
// bare "Cannot read properties of null" if that invariant is ever broken.
function client(): SupabaseClient {
  if (!supabase) throw new Error("Supabase isn't configured — see .env.example.");
  return supabase;
}

// Row shape as stored in Postgres (snake_case) — see supabase/schema.sql.
export interface LogRow {
  id: string;
  user_id?: string;
  artist: string;
  event: string;
  date: string;
  labels: string[] | null;
  with_who: string | null;
  with_user_ids?: string[] | null;
  note: string | null;
  bucket: Bucket;
  score: number;
  venue_bucket: Bucket | null;
  venue_score: number | null;
  media_paths: string[] | null;
  created_at: string;
}

export function rowToLog(row: LogRow): SetLog {
  return {
    id: row.id,
    userId: row.user_id,
    artist: row.artist,
    event: row.event,
    date: row.date,
    labels: row.labels ?? undefined,
    // Anything written before the filter existed that breaks the rules is
    // hidden rather than shown (see lib/moderation.ts).
    withWho: isFlagged(row.with_who) ? undefined : (row.with_who ?? undefined),
    withUserIds: row.with_user_ids ?? undefined,
    note: isFlagged(row.note) ? undefined : (row.note ?? undefined),
    bucket: row.bucket,
    score: row.score,
    venueBucket: row.venue_bucket ?? undefined,
    venueScore: row.venue_score ?? undefined,
    mediaPaths: row.media_paths ?? undefined,
    createdAt: new Date(row.created_at).getTime(),
  };
}

/** "offline": the check couldn't reach the server at all (no connection,
 *  or the Supabase project is paused). */
export type UsernameCheck = "available" | "taken" | "invalid" | "unknown" | "offline" | "blocked";

export const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;
export const cleanUsername = (s: string) => s.trim().replace(/^@/, "").toLowerCase();

export interface ProfileMatch {
  id: string;
  name: string;
}

export interface FestivalSession {
  event: string;
  date: string;
  venueBucket: Bucket;
  venueScore: number;
}

interface EncoreStore {
  session: Session | null;
  authReady: boolean;
  logs: SetLog[];
  logsLoading: boolean;
  init: () => void;
  signUp: (
    email: string,
    password: string,
    username: string,
  ) => Promise<{ error: string | null; existingAccount: boolean }>;
  /** undefined while loading; null = this account hasn't picked one yet. */
  username: string | null | undefined;
  checkUsername: (candidate: string) => Promise<UsernameCheck>;
  setUsername: (candidate: string) => Promise<string | null>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  /** Permanently deletes the account and everything in it. */
  deleteAccount: () => Promise<string | null>;
  // True while the user has arrived via a password-reset email link and
  // hasn't chosen a new password yet — App shows the reset screen instead
  // of the app, even though the link has already signed them in.
  passwordRecovery: boolean;
  // Message from an expired/already-used email link, shown on the sign-in
  // screen so the user knows why the link didn't work.
  authLinkError: string | null;
  clearAuthLinkError: () => void;
  requestPasswordReset: (email: string) => Promise<string | null>;
  resendConfirmation: (email: string) => Promise<string | null>;
  updatePassword: (password: string) => Promise<string | null>;
  addLog: (
    draft: DraftLog,
    bucket: Bucket,
    score: number,
    venueBucket?: Bucket,
    venueScore?: number,
    mediaPaths?: string[],
  ) => Promise<SetLog | null>;
  removeLog: (id: string) => Promise<void>;
  searchProfiles: (query: string) => Promise<ProfileMatch[]>;
  // Not persisted anywhere (not localStorage, not Supabase) — purely
  // in-memory so logging several DJs from the same festival visit in a
  // row doesn't re-ask for the venue/date or re-run the venue rating
  // comparison every single time. Clears itself on page reload.
  festivalSession: FestivalSession | null;
  setFestivalSession: (session: FestivalSession) => void;
  clearFestivalSession: () => void;
}

let authListenerStarted = false;

// Supabase email links (sign-up confirmation, password reset) land back
// here with their result in the URL fragment, e.g.
// "#access_token=…&type=recovery" or "#error_description=…". That's the
// same fragment HashRouter uses for pages, so read it once at startup:
// supabase-js clears a successful one itself once it has the session, but
// an error one would otherwise linger and be treated as a page path.
const linkParams = new URLSearchParams(
  typeof window === "undefined" ? "" : window.location.hash.replace(/^#/, ""),
);
const arrivedViaResetLink = linkParams.get("type") === "recovery";
const initialLinkError = linkParams.get("error_description");
if (initialLinkError) {
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/`);
}

export const useEncoreStore = create<EncoreStore>()((set, get) => ({
  session: null,
  authReady: false,
  logs: [],
  logsLoading: true,
  username: undefined,

  checkUsername: async (candidate) => {
    const u = cleanUsername(candidate);
    if (!USERNAME_RE.test(u)) return "invalid";
    if (isFlaggedName(u)) return "blocked";
    // Never leave the field stuck on "Checking…": give up after 8s.
    const timeout = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 8000));
    const result = await Promise.race([
      Promise.resolve(client().rpc("username_available", { candidate: u })).catch((e: unknown) => ({ data: null, error: e as Error })),
      timeout,
    ]);
    if (result === "timeout") return "offline";
    const { data, error } = result;
    if (error) {
      const msg = String((error as { message?: string }).message ?? "").toLowerCase();
      if (msg.includes("fetch") || msg.includes("load failed") || msg.includes("network")) return "offline";
      // Function missing (schema.sql not re-run yet) — let them try; the
      // database still refuses a duplicate.
      return "unknown";
    }
    return data ? "available" : "taken";
  },

  setUsername: async (candidate) => {
    const u = cleanUsername(candidate);
    if (!USERNAME_RE.test(u)) return "Use 3–20 letters, numbers, _ or .";
    const me = get().session?.user.id;
    if (!me) return "You're signed out.";
    const { error } = await client().from("profiles").update({ username: u, display_name: u }).eq("id", me);
    if (error) return error.code === "23505" ? "That username's taken." : error.message;
    set({ username: u });
    return null;
  },
  passwordRecovery: arrivedViaResetLink,
  authLinkError: initialLinkError,

  init: () => {
    if (authListenerStarted) return;
    authListenerStarted = true;
    client().auth.onAuthStateChange((event, session) => {
      set({ session, authReady: true });
      if (event === "PASSWORD_RECOVERY") set({ passwordRecovery: true });
      if (session) {
        fetchLogs(session.user.id);
        if (get().username === undefined) fetchUsername(session.user.id);
      } else {
        set({ logs: [], username: undefined });
      }
    });
  },

  signUp: async (email, password, username) => {
    const { data, error } = await client().auth.signUp({
      email,
      password,
      options: { data: { username, name: username }, emailRedirectTo: `${window.location.origin}/` },
    });
    // Supabase signals "this email already has an account" one of two
    // ways depending on project settings: a user_already_exists error, or
    // (when email *and* phone confirmation are both on) a fake success
    // whose user has no identities and for which no email is sent.
    const existingAccount = error?.code === "user_already_exists" || data.user?.identities?.length === 0;
    if (existingAccount) return { error: null, existingAccount: true };
    return { error: error?.message ?? null, existingAccount: false };
  },

  signIn: async (email, password) => {
    const { error } = await client().auth.signInWithPassword({ email, password });
    return error?.message ?? null;
  },

  signOut: async () => {
    await client().auth.signOut();
  },

  deleteAccount: async () => {
    const me = get().session?.user.id;
    if (!me) return "You're signed out.";
    // Storage files first — they aren't removed by the database cascade.
    for (const bucket of ["set-media", "avatars"]) {
      for (;;) {
        const { data, error } = await client().storage.from(bucket).list(me, { limit: 100 });
        if (error || !data || data.length === 0) break;
        const { error: rmError } = await client().storage.from(bucket).remove(data.map((f) => `${me}/${f.name}`));
        if (rmError) break;
      }
    }
    const { error } = await client().rpc("delete_my_account");
    if (error) {
      console.error("[account] delete failed:", error);
      return error.code === "PGRST202"
        ? "Account deletion isn't switched on yet — re-run schema.sql in Supabase."
        : "Couldn't delete your account — check your connection and try again.";
    }
    // The user no longer exists, so only clear this device's session.
    await client().auth.signOut({ scope: "local" });
    return null;
  },

  clearAuthLinkError: () => set({ authLinkError: null }),

  requestPasswordReset: async (email) => {
    // The link brings them back to whichever copy of the app they asked
    // from (the Vercel site, or localhost while developing) — each needs
    // to be listed under Supabase → Authentication → URL Configuration →
    // Redirect URLs, or Supabase falls back to the Site URL.
    const { error } = await client().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/`,
    });
    return error?.message ?? null;
  },

  resendConfirmation: async (email) => {
    const { error } = await client().auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    return error?.message ?? null;
  },

  updatePassword: async (password) => {
    const { error } = await client().auth.updateUser({ password });
    if (error) return error.message;
    set({ passwordRecovery: false });
    return null;
  },

  addLog: async (draft, bucket, score, venueBucket, venueScore, mediaPaths) => {
    const base = {
      artist: draft.artist,
      event: draft.event,
      date: draft.date,
      with_who: draft.withWho ?? null,
      note: draft.note ?? null,
      bucket,
      score,
      venue_bucket: venueBucket ?? null,
      venue_score: venueScore ?? null,
    };
    // Newer columns are only sent when they have something in them, so a
    // project that hasn't re-run schema.sql yet can still save plain sets.
    const full = {
      ...base,
      ...(draft.withUserIds?.length ? { with_user_ids: draft.withUserIds } : {}),
      ...(mediaPaths?.length ? { media_paths: mediaPaths } : {}),
    };
    const insert = (row: typeof full) => client().from("logs").insert(row).select().single();
    let { data, error } = await insert(full);
    // PGRST204 = "column not found" — schema.sql hasn't been re-run since
    // tagging/media were added. Save the set without those extras rather
    // than losing it entirely (names still live on in with_who).
    if (error?.code === "PGRST204") {
      console.warn("[logs] missing column, saving without tags/media — re-run supabase/schema.sql:", error.message);
      ({ data, error } = await insert(base));
    }
    if (error || !data) {
      console.error("[logs] insert failed:", error);
      return null;
    }
    const entry = rowToLog(data as LogRow);
    set({ logs: [...get().logs, entry] });
    return entry;
  },

  removeLog: async (id) => {
    const existing = get().logs.find((l) => l.id === id);
    // Best-effort — a failed storage cleanup shouldn't block deleting the
    // log itself, it just leaves orphaned files behind.
    if (existing?.mediaPaths?.length) await deleteSetMedia(existing.mediaPaths);

    const { error } = await client().from("logs").delete().eq("id", id);
    if (error) {
      console.error("[logs] delete failed:", error);
      return;
    }
    set({ logs: get().logs.filter((l) => l.id !== id) });
  },

  searchProfiles: async (query) => {
    // Escape LIKE wildcards so typing "%" or "_" searches for them literally.
    const term = query.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
    if (!term) return [];
    let request = client().from("profiles").select("id, display_name").ilike("display_name", `%${term}%`).limit(6);
    const me = get().session?.user.id;
    if (me) request = request.neq("id", me);
    const { data, error } = await request;
    // Most likely the profiles table doesn't exist yet (schema.sql not
    // re-run) — tagging just falls back to typed-in names until it does.
    if (error || !data) return [];
    return (data as { id: string; display_name: string }[]).map((p) => ({ id: p.id, name: p.display_name }));
  },

  festivalSession: null,
  setFestivalSession: (session) => set({ festivalSession: session }),
  clearFestivalSession: () => set({ festivalSession: null }),
}));

async function fetchUsername(userId: string) {
  const { data, error } = await client().from("profiles").select("username").eq("id", userId).maybeSingle();
  // No username column yet (schema.sql not re-run): don't ask for one.
  if (error) {
    useEncoreStore.setState({ username: "" });
    return;
  }
  useEncoreStore.setState({ username: (data as { username: string | null } | null)?.username ?? null });
}

async function fetchLogs(userId: string) {
  useEncoreStore.setState({ logsLoading: true });
  // Signed-in users can read everyone's logs (for People / profiles), so
  // "my rankings" has to ask for just mine explicitly.
  const { data, error } = await client()
    .from("logs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[logs] fetch failed:", error);
    useEncoreStore.setState({ logs: [], logsLoading: false });
    return;
  }
  useEncoreStore.setState({ logs: (data as LogRow[]).map(rowToLog), logsLoading: false });
}
