import type { SupabaseClient } from "@supabase/supabase-js";
import { createModerationRecordAction } from "@/app/castle/administration/realm-actions";

export async function SecurityOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const [{ data: records, error: recordsError }, { data: profiles }] = await Promise.all([
    supabase.from("moderation_records").select("id, target_member_id, moderator_id, action_code, reason, status, created_at, expires_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("profiles").select("id, display_name").eq("account_status", "ACTIVE").order("display_name").limit(300),
  ]);
  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));

  return (
    <section className="administration-panel" aria-labelledby="security-office-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">THIRD FLOOR · ADMIN_MODERATION</p><h2 id="security-office-title">Security and Moderation Office</h2></div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">Record moderation decisions with a reason and optional expiry. This office records moderation actions; account status and permissions remain separate controls.</p>
      {message === "moderation-recorded" ? <p className="auth-message" role="status">The moderation record has been entered.</p> : null}
      {error === "invalid-moderation" ? <p className="auth-error" role="alert">Check the target, action, reason and expiry.</p> : null}
      {error === "moderation-save-denied" ? <p className="auth-error" role="alert">The moderation record could not be saved. Confirm ADMIN_MODERATION.</p> : null}

      <form action={createModerationRecordAction} className="administration-form">
        <label><span>Target member</span><select name="targetMemberId" required defaultValue=""><option value="" disabled>Select an active member</option>{(profiles ?? []).map((profile) => <option value={profile.id} key={profile.id}>{profile.display_name}</option>)}</select></label>
        <label><span>Action</span><select name="actionCode" defaultValue="WARNING"><option value="WARNING">Warning</option><option value="MUTE">Mute record</option><option value="SUSPEND">Suspension record</option><option value="BAN">Ban record</option><option value="UNBAN">Unban record</option><option value="CONTENT_REVIEW">Content review</option><option value="CONTENT_REMOVAL">Content removal</option></select></label>
        <label className="administration-form-wide"><span>Reason</span><textarea name="reason" rows={4} maxLength={2000} required /></label>
        <label><span>Expiry · optional</span><input type="datetime-local" name="expiresAt" /></label>
        <button className="auth-button" type="submit">Record Moderation Action</button>
      </form>

      <div className="administration-records">
        <h3>Moderation Record</h3>
        {recordsError ? <p className="auth-error" role="alert">Moderation records could not be loaded.</p> : null}
        {(records ?? []).map((record) => (
          <article key={record.id}>
            <span>{record.action_code} · {record.status} · {new Date(record.created_at).toLocaleString()}</span>
            <h4>{names.get(record.target_member_id) ?? "Member record"}</h4>
            <p>{record.reason}</p>
            {record.expires_at ? <p>Expires {new Date(record.expires_at).toLocaleString()}</p> : null}
          </article>
        ))}
      </div>
    </section>
  );
}
