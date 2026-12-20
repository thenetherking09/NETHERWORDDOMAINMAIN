import type { SupabaseClient } from "@supabase/supabase-js";
import { publishAnnouncementAction } from "@/app/castle/administration/actions";

export async function BroadcastOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const [{ data: announcements }, { data: settings }] = await Promise.all([
    supabase
      .from("announcements")
      .select("id, title, body, audience, status, published_at, created_at")
      .order("created_at", { ascending: false })
      .limit(30),
    supabase.from("realm_settings").select("setting_key, setting_value"),
  ]);

  return (
    <section className="administration-panel" aria-labelledby="broadcast-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">THIRD FLOOR · ADMIN_BROADCAST</p>
          <h2 id="broadcast-title">Broadcast Office</h2>
        </div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">Issue readable announcements to the public or authenticated residents. Publication is checked by the database permission policy.</p>

      {message === "announcement-published" ? <p className="auth-message" role="status">The announcement has been published.</p> : null}
      {error === "invalid-announcement" ? <p className="auth-error" role="alert">Check the title, body and audience values.</p> : null}
      {error === "announcement-publish-failed" ? <p className="auth-error" role="alert">Publication was denied or the announcement could not be saved. Confirm ADMIN_BROADCAST or sovereign authority.</p> : null}

      <form action={publishAnnouncementAction} className="administration-form">
        <label><span>Announcement title</span><input name="title" maxLength={180} required /></label>
        <label><span>Audience</span><select name="audience" defaultValue="AUTHENTICATED"><option value="PUBLIC">Public visitors</option><option value="AUTHENTICATED">Authenticated residents</option></select></label>
        <label className="administration-form-wide"><span>Announcement text</span><textarea name="body" rows={5} maxLength={12000} required /></label>
        <button className="auth-button" type="submit">Publish Announcement</button>
      </form>

      <div className="administration-records">
        <h3>Recent Broadcasts</h3>
        {announcements?.length ? announcements.map((item) => (
          <article key={item.id}>
            <span>{item.audience} · {item.status}</span>
            <h4>{item.title}</h4>
            <p>{item.body}</p>
          </article>
        )) : <p>No broadcasts have been issued.</p>}
      </div>
      <p className="administration-footnote">{settings?.length ?? 0} realm configuration records are available to this office's session.</p>
    </section>
  );
}
