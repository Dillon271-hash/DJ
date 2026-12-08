// Vercel cron (see vercel.json): once a day, make one tiny read from the
// Supabase database. Free Supabase projects pause themselves after about a
// week with no activity, which takes sign-up and log-in down with them;
// a daily request keeps the project counted as active.
export default async function handler(req, res) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(500).json({ ok: false, error: "Supabase env vars missing" });
  try {
    const r = await fetch(`${url}/rest/v1/profiles?select=id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    res.setHeader("Cache-Control", "no-store");
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status });
  } catch (e) {
    return res.status(502).json({ ok: false, error: String(e) });
  }
}
