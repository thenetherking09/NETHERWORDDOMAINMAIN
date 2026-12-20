import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function PersonalArchivePanel({
  supabase,
  memberId,
}: {
  supabase: SupabaseClient;
  memberId: string;
}) {
  const [
    { data: collections },
    { data: oracleEntries },
    { data: chronicles },
  ] = await Promise.all([
    supabase.from("saved_collections").select("id, name, visibility_state, created_at").eq("owner_id", memberId).order("created_at", { ascending: false }).limit(12),
    supabase.from("oracle_entries").select("id, title, created_at").eq("owner_id", memberId).order("created_at", { ascending: false }).limit(12),
    supabase.from("member_chronicles").select("id, title, occurred_at").eq("owner_id", memberId).order("occurred_at", { ascending: false }).limit(12),
  ]);

  return (
    <section className="personal-archive-panel" aria-labelledby="personal-archive-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">BASEMENT · PRIVATE RECORDS</p><h2 id="personal-archive-title">Personal Archive</h2></div>
        <span className="directory-count">OWNER ONLY</span>
      </div>
      <p className="archive-introduction">A quiet index of the records you have chosen to preserve. Each archive remains private to your signet unless you explicitly change a collection&apos;s visibility.</p>

      <div className="archive-destinations">
        <Link href="/castle/locations/BASEMENT_COLLECTION_CHAMBER"><span>COLLECTIONS</span><strong>{collections?.length ?? 0}</strong><small>Saved collections and media shelves</small></Link>
        <Link href="/castle/locations/FIRST_ORACLE_ARCHIVE"><span>ORACLE</span><strong>{oracleEntries?.length ?? 0}</strong><small>Private reflections and questions</small></Link>
        <Link href="/castle/locations/BASEMENT_CHRONICLE_ROOM"><span>CHRONICLE</span><strong>{chronicles?.length ?? 0}</strong><small>Personal history and preserved notes</small></Link>
      </div>

      <div className="archive-latest-grid">
        <div>
          <h3>Recent Collections</h3>
          {collections?.length ? collections.map((item) => <article key={item.id}><span>{item.visibility_state}</span><strong>{item.name}</strong></article>) : <p>No collections have been created.</p>}
        </div>
        <div>
          <h3>Recent Oracle Entries</h3>
          {oracleEntries?.length ? oracleEntries.map((item) => <article key={item.id}><span>{new Date(item.created_at).toLocaleDateString()}</span><strong>{item.title}</strong></article>) : <p>No reflections have been preserved.</p>}
        </div>
        <div>
          <h3>Recent Chronicle Entries</h3>
          {chronicles?.length ? chronicles.map((item) => <article key={item.id}><span>{new Date(item.occurred_at).toLocaleDateString()}</span><strong>{item.title}</strong></article>) : <p>No chronicle entries have been preserved.</p>}
        </div>
      </div>
    </section>
  );
}
