import type { SupabaseClient } from "@supabase/supabase-js";
import { saveOracleReflectionAction } from "@/app/castle/oracle/actions";

const PROMPTS = [
  ["CONSIDER_A_CHOICE", "A question of patience", "What decision deserves patience rather than urgency?"],
  ["REMEMBER_AIM", "The longer view", "What matters most in the long view?"],
  ["RELEASE_NOISE", "What may be set aside", "What can be set aside without losing what is important?"],
  ["DEFINE_BOUNDARY", "A clearer boundary", "Which boundary would make your next step clearer?"],
  ["PRESERVE_LESSON", "A lesson to preserve", "What lesson from recent events should be preserved?"],
] as const;

export async function OracleChamberPanel({
  supabase,
  memberId,
  locationId,
  message,
  error,
}: {
  supabase: SupabaseClient;
  memberId: string;
  locationId: string;
  message?: string;
  error?: string;
}) {
  const [{ data: configuration }, { data: entries, error: entriesError }] = await Promise.all([
    supabase.from("oracle_configuration").select("enabled, configuration").eq("singleton", true).maybeSingle(),
    supabase
      .from("oracle_entries")
      .select("id, entry_type, title, content, created_at")
      .eq("owner_id", memberId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (!configuration?.enabled) {
    return (
      <section className="oracle-panel">
        <p className="eyebrow">FIRST FLOOR · ORACLE WALKWAY</p>
        <h2>The Oracle is resting.</h2>
        <p>The Oracle chamber is currently closed by its configuration.</p>
      </section>
    );
  }

  const isArchive = locationId === "FIRST_ORACLE_ARCHIVE";

  return (
    <section className="oracle-panel" aria-labelledby="oracle-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">FIRST FLOOR · REFLECTION AND RECORD</p>
          <h2 id="oracle-title">{isArchive ? "Oracle Archive" : "The Oracle Chamber"}</h2>
        </div>
        <span className="directory-count">PRIVATE REFLECTIONS</span>
      </div>

      <p className="oracle-introduction">
        The Oracle is a quiet place for reflection, perspective and preserving personal thoughts.
        It offers no quests, tribute, expeditions, combat or reward loops.
      </p>

      {message === "reflection-saved" ? <p className="auth-message" role="status">Your reflection has been preserved in your private archive.</p> : null}
      {error === "invalid-reflection" ? <p className="auth-error" role="alert">Choose a prompt and write a reflection of no more than 8,000 characters.</p> : null}
      {error === "oracle-save-failed" ? <p className="auth-error" role="alert">The reflection could not be preserved. Confirm the database installation.</p> : null}

      {!isArchive ? (
        <div className="oracle-writing-desk">
          <p className="eyebrow">A QUESTION FOR CONSIDERATION</p>
          <form action={saveOracleReflectionAction}>
            <label className="oracle-prompt-field">
              <span>Select a reflection prompt</span>
              <select name="promptCode" defaultValue="CONSIDER_A_CHOICE">
                {PROMPTS.map(([code, label]) => <option value={code} key={code}>{label}</option>)}
              </select>
            </label>
            <label className="oracle-reflection-field">
              <span>Your reflection</span>
              <textarea name="reflection" rows={5} maxLength={8000} required placeholder="Write privately. This entry belongs to your signet alone." />
            </label>
            <button className="auth-button" type="submit">Preserve Reflection</button>
          </form>
        </div>
      ) : null}

      <div className="oracle-archive-list">
        <div className="oracle-archive-heading">
          <h3>{isArchive ? "Preserved Entries" : "Your Recent Reflections"}</h3>
          <span>{entries?.length ?? 0} RECORDS</span>
        </div>
        {entriesError ? (
          <p className="auth-error" role="alert">Your Oracle archive could not be loaded.</p>
        ) : entries && entries.length ? entries.map((entry) => {
          const content = entry.content && typeof entry.content === "object" && !Array.isArray(entry.content)
            ? entry.content as Record<string, unknown>
            : {};
          const reflection = typeof content.reflection === "string" ? content.reflection : "";
          return (
            <article className="oracle-entry" key={entry.id}>
              <div>
                <span className="oracle-entry-type">{entry.entry_type} · {new Date(entry.created_at).toLocaleDateString()}</span>
                <h4>{entry.title ?? "Preserved Reflection"}</h4>
              </div>
              {reflection ? <p>{reflection}</p> : <p className="oracle-entry-empty">This entry has no reflection text.</p>}
            </article>
          );
        }) : (
          <div className="oracle-empty-state">
            <span aria-hidden="true">✧</span>
            <p>No reflections have yet been preserved here.</p>
          </div>
        )}
      </div>
    </section>
  );
}
