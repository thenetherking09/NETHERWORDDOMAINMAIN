import type { SupabaseClient } from "@supabase/supabase-js";

const FLOOR_LABELS: Record<string, string> = {
  FIRST: "First Floor",
  SECOND: "Second Floor",
  THIRD: "Third Floor",
};

export async function RoyalRegistryPanel({
  supabase,
}: {
  supabase: SupabaseClient;
}) {
  const [
    { data: ranks, error: ranksError },
    { data: capacities },
    { data: profiles, error: profilesError },
    { data: titles },
  ] = await Promise.all([
    supabase
      .from("nobility_ranks")
      .select("rank_code, hierarchy_order, masculine_title, feminine_title, floor_code")
      .order("hierarchy_order", { ascending: true }),
    supabase
      .from("rank_capacities")
      .select("rank_code, title_gender, capacity_mode, capacity")
      .eq("enabled", true),
    supabase
      .from("profiles")
      .select("id, display_name, signet, bio")
      .eq("visibility_state", "PUBLIC")
      .eq("account_status", "ACTIVE")
      .order("display_name", { ascending: true })
      .limit(100),
    supabase
      .from("member_titles")
      .select("member_id, rank_code, title_code, title_gender, granted_at")
      .eq("is_current", true),
  ]);

  const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const titleByMember = new Map((titles ?? []).map((title) => [title.member_id, title]));
  const capacityByRank = new Map<string, typeof capacities>();
  for (const capacity of capacities ?? []) {
    const existing = capacityByRank.get(capacity.rank_code) ?? [];
    capacityByRank.set(capacity.rank_code, [...existing, capacity]);
  }

  const visibleMembers = (titles ?? [])
    .map((title) => {
      const profile = profilesById.get(title.member_id);
      return profile ? { profile, title } : null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <section className="registry-panel" aria-labelledby="registry-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">FIRST FLOOR · PUBLIC RECORD</p>
          <h2 id="registry-title">Royal Registry</h2>
        </div>
        <span className="directory-count">RECOGNIZED TITLES</span>
      </div>

      <p className="registry-introduction">
        The Registry records the castle's nobility order and members who have chosen to make their profiles public.
        Administrative permission and sovereign authority are not inferred from a public title.
      </p>

      {ranksError ? <p className="auth-error" role="alert">The nobility register could not be loaded.</p> : null}

      <div className="registry-hierarchy">
        {(ranks ?? []).map((rank) => {
          const entries = capacityByRank.get(rank.rank_code) ?? [];
          const male = entries.find((item) => item.title_gender === "male");
          const female = entries.find((item) => item.title_gender === "female");
          const formatCapacity = (item?: { capacity_mode: string; capacity: number | null }) => {
            if (!item || item.capacity_mode === "UNCONFIGURED") return "Unconfigured";
            if (item.capacity_mode === "UNLIMITED") return "Unlimited";
            return (item.capacity ?? 0).toLocaleString();
          };
          return (
            <article className="registry-rank" key={rank.rank_code}>
              <span className="registry-rank-order">RANK {String(rank.hierarchy_order).padStart(2, "0")}</span>
              <h3>{rank.masculine_title} / {rank.feminine_title}</h3>
              <span className="registry-rank-floor">{FLOOR_LABELS[rank.floor_code] ?? rank.floor_code}</span>
              <div className="registry-capacities">
                <span>Masculine: {formatCapacity(male)}</span>
                <span>Feminine: {formatCapacity(female)}</span>
              </div>
            </article>
          );
        })}
      </div>

      <div className="registry-members-heading">
        <h3>Public Members</h3>
        <span>{visibleMembers.length} VISIBLE RECORDS</span>
      </div>

      {profilesError ? (
        <p className="auth-error" role="alert">Public member profiles could not be loaded.</p>
      ) : visibleMembers.length ? (
        <div className="registry-member-grid">
          {visibleMembers.map(({ profile, title }) => {
            const rank = ranks?.find((item) => item.rank_code === title.rank_code);
            const displayTitle = title.title_gender === "female"
              ? rank?.feminine_title
              : rank?.masculine_title;
            return (
              <article className="registry-member" key={profile.id}>
                <span className="registry-member-signet" aria-hidden="true">{profile.display_name.slice(0, 1)}</span>
                <div>
                  <span className="registry-member-title">{displayTitle ?? "Recognized Member"}</span>
                  <h4>{profile.display_name}</h4>
                  {profile.signet ? <span className="registry-member-mark">{profile.signet}</span> : null}
                  {profile.bio ? <p>{profile.bio}</p> : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="registry-empty">No members have chosen to display a public profile yet.</p>
      )}
    </section>
  );
}
