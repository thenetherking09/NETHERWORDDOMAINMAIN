import type { SupabaseClient } from "@supabase/supabase-js";

export async function AnnouncementHallPanel({
  supabase,
}: {
  supabase: SupabaseClient;
}) {
  const [{ data: announcements, error }, { data: decrees }] = await Promise.all([
    supabase
      .from("announcements")
      .select("id, title, body, audience, published_at, created_at")
      .eq("status", "PUBLISHED")
      .order("published_at", { ascending: false })
      .limit(30),
    supabase
      .from("imperial_decrees")
      .select("id, decree_number, title, body, published_at, created_at")
      .eq("status", "PUBLISHED")
      .order("decree_number", { ascending: false })
      .limit(20),
  ]);

  return (
    <section className="announcement-panel" aria-labelledby="announcement-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">FIRST FLOOR · OFFICIAL NOTICES</p>
          <h2 id="announcement-title">Announcements and Decrees</h2>
        </div>
        <span className="directory-count">OFFICIAL RECORD</span>
      </div>

      {error ? <p className="auth-error" role="alert">Announcements could not be loaded.</p> : null}

      <div className="announcement-columns">
        <div>
          <h3>Castle Announcements</h3>
          {announcements?.length ? announcements.map((item) => (
            <article className="announcement-entry" key={item.id}>
              <span>{item.audience} · {new Date(item.published_at ?? item.created_at).toLocaleDateString()}</span>
              <h4>{item.title}</h4>
              <p>{item.body}</p>
            </article>
          )) : <p className="announcement-empty">No announcements have been issued.</p>}
        </div>
        <div>
          <h3>Imperial Decrees</h3>
          {decrees?.length ? decrees.map((item) => (
            <article className="announcement-entry announcement-decree" key={item.id}>
              <span>DECREE {item.decree_number} · {new Date(item.published_at ?? item.created_at).toLocaleDateString()}</span>
              <h4>{item.title}</h4>
              <p>{item.body}</p>
            </article>
          )) : <p className="announcement-empty">No decrees have been published.</p>}
        </div>
      </div>
      <p className="announcement-accessibility-note">
        Important notices are presented as readable text and do not rely on announcement audio.
      </p>
    </section>
  );
}
