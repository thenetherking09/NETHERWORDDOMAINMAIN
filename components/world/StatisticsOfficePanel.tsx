import type { SupabaseClient } from "@supabase/supabase-js";

export async function StatisticsOfficePanel({
  supabase,
}: {
  supabase: SupabaseClient;
}) {
  const [{ count, error: countError }, { data: events, error: eventsError }] = await Promise.all([
    supabase.from("activity_events").select("id", { count: "exact", head: true }),
    supabase.from("activity_events").select("id, actor_id, event_code, location_id, created_at").order("created_at", { ascending: false }).limit(100),
  ]);

  const byEvent = new Map<string, number>();
  const byLocation = new Map<string, number>();
  for (const event of events ?? []) {
    byEvent.set(event.event_code, (byEvent.get(event.event_code) ?? 0) + 1);
    const location = event.location_id ?? "UNASSIGNED";
    byLocation.set(location, (byLocation.get(location) ?? 0) + 1);
  }

  return (
    <section className="administration-panel" aria-labelledby="statistics-office-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">THIRD FLOOR · ADMIN_STATISTICS</p><h2 id="statistics-office-title">Statistics Office</h2></div>
        <span className="directory-count">AUTHORIZED REPORTING</span>
      </div>
      <p className="administration-introduction">Activity records are aggregated for operational insight. This view does not expose private profile content or personal Oracle reflections.</p>
      {countError || eventsError ? <p className="auth-error" role="alert">Statistics could not be loaded.</p> : null}
      <div className="statistics-summary">
        <div><span>RECORDED EVENTS</span><strong>{(count ?? 0).toLocaleString()}</strong></div>
        <div><span>RECENT EVENTS</span><strong>{events?.length ?? 0}</strong></div>
        <div><span>LOCATIONS ACTIVE IN SAMPLE</span><strong>{byLocation.size}</strong></div>
      </div>
      <div className="statistics-columns">
        <div><h3>Event Types · Recent Sample</h3>{[...byEvent.entries()].sort((a,b)=>b[1]-a[1]).map(([name,value])=><div className="statistics-row" key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
        <div><h3>Castle Locations · Recent Sample</h3>{[...byLocation.entries()].sort((a,b)=>b[1]-a[1]).map(([name,value])=><div className="statistics-row" key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
      </div>
    </section>
  );
}
