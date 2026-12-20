import type { SupabaseClient } from "@supabase/supabase-js";
import { saveChronicleEntryAction } from "@/app/castle/archive/actions";

export async function PersonalChroniclePanel({
  supabase,
  memberId,
  message,
  error,
}: {
  supabase: SupabaseClient;
  memberId: string;
  message?: string;
  error?: string;
}) {
  const { data: entries, error: queryError } = await supabase
    .from("member_chronicles")
    .select("id, event_code, title, details, occurred_at")
    .eq("owner_id", memberId)
    .order("occurred_at", { ascending: false })
    .limit(100);

  return (
    <section className="chronicle-panel" aria-labelledby="chronicle-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">BASEMENT · PRIVATE HISTORY</p>
          <h2 id="chronicle-title">Personal Chronicle</h2>
        </div>
        <span className="directory-count">YOUR RECORD ONLY</span>
      </div>

      {message === "chronicle-saved" ? <p className="auth-message" role="status">Your chronicle entry has been preserved.</p> : null}
      {error === "invalid-chronicle" ? <p className="auth-error" role="alert">A title is required. Entry details may contain up to 5,000 characters.</p> : null}
      {error === "chronicle-save-failed" ? <p className="auth-error" role="alert">The chronicle entry could not be saved.</p> : null}
      {queryError ? <p className="auth-error" role="alert">Your chronicle could not be loaded.</p> : null}

      <form action={saveChronicleEntryAction} className="chronicle-compose">
        <label>
          <span>Entry title</span>
          <input name="title" maxLength={180} required placeholder="Give this record a title" />
        </label>
        <label>
          <span>Details</span>
          <textarea name="details" rows={4} maxLength={5000} placeholder="Preserve a personal note or significant memory…" />
        </label>
        <button className="auth-button" type="submit">Preserve in Chronicle</button>
      </form>

      <div className="chronicle-entry-list">
        {entries?.length ? entries.map((entry) => {
          const details = entry.details && typeof entry.details === "object" && !Array.isArray(entry.details)
            ? entry.details as Record<string, unknown>
            : {};
          const text = typeof details.text === "string" ? details.text : "";
          return (
            <article className="chronicle-entry" key={entry.id}>
              <span>{entry.event_code} · {new Date(entry.occurred_at).toLocaleString()}</span>
              <h3>{entry.title}</h3>
              {text ? <p>{text}</p> : null}
            </article>
          );
        }) : (
          <p className="chronicle-empty">No entries have been preserved in your chronicle.</p>
        )}
      </div>
    </section>
  );
}
