import type { SupabaseClient } from "@supabase/supabase-js";
import {
  requestConnectionAction,
  respondToConnectionAction,
} from "@/app/contacts/actions";

const messages: Record<string, string> = {
  "connection-requested": "Your connection request has been sent.",
  "connection-updated": "The connection response has been recorded.",
};

const errors: Record<string, string> = {
  "invalid-connection": "Choose a valid public member and relationship type.",
  "connection-request-failed": "The request could not be sent. A request may already exist.",
  "invalid-response": "The response could not be identified.",
  "response-failed": "The request could not be updated. It may no longer be pending.",
};

export async function ContactsDirectoryPanel({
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
  const [{ data: profiles }, { data: outgoing }, { data: incoming }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, signet")
      .eq("visibility_state", "PUBLIC")
      .eq("account_status", "ACTIVE")
      .neq("id", memberId)
      .order("display_name", { ascending: true })
      .limit(100),
    supabase
      .from("family_connections")
      .select("id, requester_id, target_member_id, relationship_type, status, created_at")
      .eq("requester_id", memberId)
      .order("created_at", { ascending: false }),
    supabase
      .from("family_connections")
      .select("id, requester_id, target_member_id, relationship_type, status, created_at")
      .eq("target_member_id", memberId)
      .order("created_at", { ascending: false }),
  ]);

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const allConnections = [...(outgoing ?? []), ...(incoming ?? [])];
  const connectionByTarget = new Map(
    allConnections.map((connection) => [
      connection.requester_id === memberId ? connection.target_member_id : connection.requester_id,
      connection,
    ]),
  );

  return (
    <section className="connections-panel" aria-labelledby="connections-title">
      <div className="contacts-section-heading">
        <div>
          <p className="eyebrow">YOUR CONTACTS · CONNECTIONS</p>
          <h2 id="connections-title">Contacts and Connections</h2>
        </div>
        <span className="directory-count">{allConnections.length} RECORDS</span>
      </div>

      <p className="connections-note">
        Connections are personal relationships between members. They do not change account access.
      </p>

      {message && messages[message] ? <p className="auth-message" role="status">{messages[message]}</p> : null}
      {error && errors[error] ? <p className="auth-error" role="alert">{errors[error]}</p> : null}

      <div className="connection-request-list">
        {(incoming ?? []).filter((item) => item.status === "PENDING").map((item) => {
          const profile = profileById.get(item.requester_id);
          return (
            <article className="connection-request" key={item.id}>
              <div>
                <span>INCOMING · {item.relationship_type}</span>
                <h3>{profile?.display_name ?? "Member"}</h3>
                <p>Requests a personal connection.</p>
              </div>
              <div className="connection-response-actions">
                <form action={respondToConnectionAction}>
                  <input type="hidden" name="connectionId" value={item.id} />
                  <input type="hidden" name="decision" value="ACCEPTED" />
                  <button type="submit">Accept</button>
                </form>
                <form action={respondToConnectionAction}>
                  <input type="hidden" name="connectionId" value={item.id} />
                  <input type="hidden" name="decision" value="DECLINED" />
                  <button type="submit">Decline</button>
                </form>
              </div>
            </article>
          );
        })}
      </div>

      <div className="connection-member-grid">
        {(profiles ?? []).map((profile) => {
          const existing = connectionByTarget.get(profile.id);
          return (
            <article className="connection-member-card" key={profile.id}>
              <span className="connection-member-signet" aria-hidden="true">{profile.display_name.slice(0, 1)}</span>
              <div>
                <h3>{profile.display_name}</h3>
                {profile.signet ? <p>{profile.signet}</p> : null}
                {existing ? (
                  <span className="connection-status">{existing.relationship_type} · {existing.status}</span>
                ) : (
                  <form action={requestConnectionAction} className="connection-request-form">
                    <input type="hidden" name="targetMemberId" value={profile.id} />
                    <select name="relationshipType" defaultValue="FAMILY" aria-label={"Relationship with " + profile.display_name}>
                      <option value="FAMILY">Family</option>
                      <option value="PARTNER">Partner</option>
                      <option value="HOUSEHOLD">Household</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <button type="submit">Request Connection</button>
                  </form>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <div className="connections-records">
        <h3>Connection History</h3>
        {allConnections.length ? allConnections.map((item) => {
          const otherId = item.requester_id === memberId ? item.target_member_id : item.requester_id;
          const other = profileById.get(otherId);
          return (
            <div className="connection-history-row" key={item.id}>
              <span>{other?.display_name ?? "Member"}</span>
              <span>{item.relationship_type}</span>
              <strong>{item.status}</strong>
              {item.status === "ACCEPTED" ? (
                <a className="connection-open-chat" href={`/contacts/${otherId}`}>Open conversation</a>
              ) : null}
            </div>
          );
        }) : <p>No connection requests have been made or received.</p>}
      </div>
    </section>
  );
}
