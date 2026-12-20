import type { SupabaseClient } from "@supabase/supabase-js";
import {
  configureRankCapacityAction,
  grantMemberTitleAction,
} from "@/app/castle/administration/nobility-actions";

const messages: Record<string, string> = {
  "title-appointed": "The new title has been inscribed in the Royal Registry.",
  "capacity-updated": "The title capacity has been updated.",
};

const errors: Record<string, string> = {
  "invalid-appointment": "Choose a member and a valid title.",
  "appointment-denied": "The appointment was denied. Check sovereign authority, title capacity and title configuration.",
  "invalid-capacity": "Check the rank, title variant and capacity value.",
  "capacity-update-denied": "The capacity change was denied. The Emperor's authority is required, and the Emperor's own capacity cannot be changed.",
};

export async function NobilityOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const [
    { data: profiles },
    { data: currentTitles },
    { data: ranks },
    { data: titles },
    { data: capacities },
  ] = await Promise.all([
    supabase.from("profiles").select("id, display_name, signet").eq("account_status", "ACTIVE").order("display_name").limit(500),
    supabase.from("member_titles").select("member_id, rank_code, title_code, title_gender, granted_at").eq("is_current", true),
    supabase.from("nobility_ranks").select("rank_code, hierarchy_order, masculine_title, feminine_title, floor_code").order("hierarchy_order"),
    supabase.from("nobility_titles").select("title_code, rank_code, title_gender, display_title, enabled").eq("enabled", true).order("display_title"),
    supabase.from("rank_capacities").select("rank_code, title_gender, capacity_mode, capacity, enabled").order("rank_code"),
  ]);

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const countByCapacity = new Map<string, number>();
  for (const title of currentTitles ?? []) {
    const key = title.rank_code + "|" + title.title_gender;
    countByCapacity.set(key, (countByCapacity.get(key) ?? 0) + 1);
  }

  const capacityLabel = (mode: string, capacity: number | null, enabled: boolean) => {
    if (!enabled) return "Disabled";
    if (mode === "UNCONFIGURED") return "Not configured";
    if (mode === "UNLIMITED") return "Unlimited";
    return (capacity ?? 0).toLocaleString();
  };

  return (
    <section className="administration-panel nobility-office" aria-labelledby="nobility-office-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">THIRD FLOOR · SOVEREIGN OFFICE</p>
          <h2 id="nobility-office-title">Nobility Office</h2>
        </div>
        <span className="directory-count">EMPEROR ONLY</span>
      </div>
      <p className="administration-introduction">
        The Emperor alone appoints and changes titles and configures their capacity. Titles determine rank display and floor eligibility; they do not automatically grant administrative permissions or sovereign authority.
      </p>

      {message && messages[message] ? <p className="auth-message" role="status">{messages[message]}</p> : null}
      {error && errors[error] ? <p className="auth-error" role="alert">{errors[error]}</p> : null}

      <div className="nobility-appointment-card">
        <h3>Appoint a Title</h3>
        <form action={grantMemberTitleAction} className="administration-form">
          <label>
            <span>Active member</span>
            <select name="memberId" required defaultValue="">
              <option value="" disabled>Select a member</option>
              {(profiles ?? []).map((profile) => (
                <option value={profile.id} key={profile.id}>{profile.display_name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Title and rank</span>
            <select name="titleOption" required defaultValue="">
              <option value="" disabled>Select a configured title</option>
              {(titles ?? []).map((title) => (
                <option value={title.rank_code + "|" + title.title_code + "|" + title.title_gender} key={title.title_code}>
                  {title.display_title} · {title.rank_code.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="administration-form-wide">
            <span>Reason for appointment</span>
            <input name="reason" maxLength={500} placeholder="Optional reason preserved in the title record" />
          </label>
          <button type="submit" className="auth-button">Grant Title</button>
        </form>
      </div>

      <div className="nobility-capacity-section">
        <h3>Title Capacity</h3>
        <p>Female-title capacities are independent from masculine-title capacities. Unconfigured variants cannot receive appointments.</p>
        <div className="nobility-capacity-list">
          {(capacities ?? []).map((item) => {
            const rank = ranks?.find((entry) => entry.rank_code === item.rank_code);
            return (
              <article className="nobility-capacity-row" key={item.rank_code + item.title_gender}>
                <div>
                  <span>{item.title_gender.toUpperCase()} · {rank?.floor_code ?? ""}</span>
                  <h4>{rank ? (item.title_gender === "female" ? rank.feminine_title : rank.masculine_title) : item.rank_code}</h4>
                  <p>{countByCapacity.get(item.rank_code + "|" + item.title_gender) ?? 0} current appointments · {capacityLabel(item.capacity_mode, item.capacity, item.enabled)} capacity</p>
                </div>
                <form action={configureRankCapacityAction} className="capacity-edit-form">
                  <input type="hidden" name="rankCode" value={item.rank_code} />
                  <input type="hidden" name="titleGender" value={item.title_gender} />
                  <select name="capacityMode" defaultValue={item.capacity_mode} aria-label="Capacity mode">
                    <option value="LIMITED">Limited</option>
                    <option value="UNLIMITED">Unlimited</option>
                    <option value="UNCONFIGURED">Unconfigured</option>
                  </select>
                  <input
                    name="capacity"
                    type="number"
                    min="0"
                    step="1"
                    defaultValue={item.capacity ?? ""}
                    placeholder="Limit"
                    aria-label="Capacity limit"
                  />
                  <label><input type="checkbox" name="enabled" defaultChecked={item.enabled} /> Enabled</label>
                  <button type="submit">Save</button>
                </form>
              </article>
            );
          })}
        </div>
      </div>

      <div className="administration-records">
        <h3>Current Nobility</h3>
        {(currentTitles ?? []).map((title) => {
          const profile = profileById.get(title.member_id);
          const rank = ranks?.find((item) => item.rank_code === title.rank_code);
          const titleName = titles?.find((item) => item.title_code === title.title_code)?.display_title ?? title.title_code;
          return (
            <article key={title.member_id}>
              <span>{rank?.floor_code ?? ""} · {title.rank_code.toUpperCase()}</span>
              <h4>{profile?.display_name ?? "Private Member"} — {titleName}</h4>
              {profile?.signet ? <p>{profile.signet}</p> : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
