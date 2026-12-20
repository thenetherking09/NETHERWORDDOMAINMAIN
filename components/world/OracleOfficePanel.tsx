import type { SupabaseClient } from "@supabase/supabase-js";
import { updateOracleConfigurationAction } from "@/app/castle/administration/community-oracle-actions";

export async function OracleOfficePanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const { data: config, error: queryError } = await supabase
    .from("oracle_configuration")
    .select("enabled, configuration, updated_at")
    .eq("singleton", true)
    .maybeSingle();

  return (
    <section className="administration-panel" aria-labelledby="oracle-office-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">THIRD FLOOR · ADMIN_ORACLE</p>
          <h2 id="oracle-office-title">Oracle Office</h2>
        </div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">Control whether the reflective Oracle is available. The Oracle remains a private reflection service and never enables missions, tribute, expeditions or RPG reward loops.</p>
      {message === "oracle-config-saved" ? <p className="auth-message" role="status">Oracle configuration updated.</p> : null}
      {error === "oracle-config-denied" ? <p className="auth-error" role="alert">The Oracle configuration could not be updated. Confirm ADMIN_ORACLE.</p> : null}
      {queryError || !config ? <p className="auth-error" role="alert">Oracle configuration is unavailable.</p> : (
        <form action={updateOracleConfigurationAction} className="oracle-admin-card">
          <div>
            <span>ORACLE AVAILABILITY</span>
            <h3>{config.enabled ? "Open to Residents" : "Temporarily Closed"}</h3>
            <p>Last updated {new Date(config.updated_at).toLocaleString()}</p>
          </div>
          <label>
            <span>Chamber status</span>
            <select name="enabled" defaultValue={String(config.enabled)}>
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </select>
          </label>
          <button type="submit" className="auth-button">Save Oracle Status</button>
        </form>
      )}
    </section>
  );
}
