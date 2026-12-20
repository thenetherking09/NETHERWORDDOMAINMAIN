import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getActivePermissionGrants } from "@/lib/world/server-access";

export async function ImperialChamberPanel({
  supabase,
  memberTitle,
  sovereign,
  locationId,
}: {
  supabase: SupabaseClient;
  memberTitle: string;
  sovereign: boolean;
  locationId: string;
}) {
  if (locationId === "THIRD_EMPRESS_CHAMBER") {
    return (
      <section className="imperial-room-panel">
        <p className="eyebrow">THIRD FLOOR · IMPERIAL HOUSEHOLD</p>
        <h2>Empress Chamber</h2>
        <p className="imperial-room-lead">
          The Empress is appointed by the Emperor. The title does not automatically inherit sovereign authority, administrative permissions or the Emperor&apos;s final title-granting power.
        </p>
        {memberTitle === "Empress" ? (
          <p className="imperial-room-status">Your current title is Empress. Your authority remains limited to permissions explicitly delegated to your member identity.</p>
        ) : (
          <p className="imperial-room-status">You enter under sovereign or configured imperial access. The Empress&apos;s personal chamber records remain private to its owner.</p>
        )}
      </section>
    );
  }

  if (locationId === "THIRD_IMPERIAL_SANCTUM") {
    return (
      <section className="imperial-room-panel">
        <p className="eyebrow">THIRD FLOOR · IMPERIAL SANCTUM</p>
        <h2>The Imperial Sanctum</h2>
        <p className="imperial-room-lead">The sovereign seat of the Netherworld Domain. The Emperor is the permanent founder authority and final title-granting authority. Delegated administrators act only within their assigned permissions.</p>
        <div className="imperial-room-links">
          <Link href="/castle/locations/THIRD_IMPERIAL_COUNCIL">Imperial Council</Link>
          <Link href="/castle/locations/THIRD_DECREES">Decree Chamber</Link>
          <Link href="/castle/locations/THIRD_NOBILITY_OFFICE">Nobility Office</Link>
          <Link href="/castle/locations/THIRD_REALM_CONTROL">Realm Control</Link>
        </div>
      </section>
    );
  }

  if (locationId === "THIRD_IMPERIAL_CHAMBER") {
    return (
      <section className="imperial-room-panel">
        <p className="eyebrow">THIRD FLOOR · SOVEREIGN RESIDENCE</p>
        <h2>Imperial Chamber</h2>
        <p className="imperial-room-lead">The Imperial Chamber is the private seat of the permanent Emperor and sole founder authority of the Netherworld Domain.</p>
        <div className="imperial-authority-seal">
          <span>VERIFIED AUTHORITY</span>
          <strong>{sovereign ? "SOVEREIGN" : "NOT SOVEREIGN"}</strong>
          <small>{sovereign ? "Final title-granting and realm authority" : "This chamber is not available to your current authority context."}</small>
        </div>
        {sovereign ? (
          <div className="imperial-room-links">
            <Link href="/castle/locations/THIRD_DECREES">Decree Chamber</Link>
            <Link href="/castle/locations/THIRD_NOBILITY_OFFICE">Nobility Office</Link>
            <Link href="/castle/locations/THIRD_REALM_CONTROL">Realm Control</Link>
          </div>
        ) : null}
      </section>
    );
  }

  const [{ data: grants }, { data: profiles }] = sovereign
    ? await Promise.all([
        supabase
          .from("member_permissions")
          .select("member_id, permission_code, reason, expires_at")
          .eq("granted", true)
          .is("revoked_at", null)
          .order("granted_at", { ascending: false }),
        supabase.from("profiles").select("id, display_name").eq("account_status", "ACTIVE"),
      ])
    : [{ data: [] }, { data: [] }];

  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));
  const activeGrants = getActivePermissionGrants<{ member_id: string; permission_code: string; reason: string | null; expires_at: string | null }>(grants);

  return (
    <section className="imperial-room-panel" aria-labelledby="imperial-council-title">
      <p className="eyebrow">THIRD FLOOR · SOVEREIGN COUNCIL</p>
      <h2 id="imperial-council-title">Imperial Council</h2>
      <p className="imperial-room-lead">Delegated administrative permissions are listed independently from rank, title, chamber access and sovereign authority.</p>
      {sovereign ? (
        <>
          <div className="imperial-room-links"><Link href="/castle/locations/THIRD_REALM_CONTROL">Manage Delegations</Link></div>
          <div className="imperial-delegation-list">
            {activeGrants.map((grant) => (
              <article key={grant.member_id + grant.permission_code}>
                <span>{grant.permission_code}</span>
                <h3>{names.get(grant.member_id) ?? "Active Member"}</h3>
                {grant.reason ? <p>{grant.reason}</p> : null}
                <small>{grant.expires_at ? "Expires " + new Date(grant.expires_at).toLocaleString() : "No expiry set"}</small>
              </article>
            ))}
            {!activeGrants.length ? <p>No administrative permissions have been delegated.</p> : null}
          </div>
        </>
      ) : (
        <p className="imperial-room-status">Council records are reserved to the verified Emperor.</p>
      )}
    </section>
  );
}
