import type { SupabaseClient } from "@supabase/supabase-js";
import { updateAtmosphereSettingsAction } from "@/app/castle/administration/realm-actions";

export async function SystemAtelierPanel({
  supabase,
  message,
  error,
}: {
  supabase: SupabaseClient;
  message?: string;
  error?: string;
}) {
  const { data: settings, error: queryError } = await supabase
    .from("atmosphere_settings")
    .select("lighting_profile, weather_profile, time_of_day, fog_density, global_audio_enabled, updated_at")
    .eq("singleton", true)
    .maybeSingle();

  return (
    <section className="administration-panel" aria-labelledby="system-atelier-title">
      <div className="castle-section-heading">
        <div><p className="eyebrow">THIRD FLOOR · ADMIN_SYSTEM</p><h2 id="system-atelier-title">System Atelier</h2></div>
        <span className="directory-count">AUTHORIZED OFFICE</span>
      </div>
      <p className="administration-introduction">Configure the castle&apos;s shared visual atmosphere. Member audio preferences remain independent; a global audio setting never overrides a member&apos;s explicit opt-in.</p>
      {message === "atmosphere-saved" ? <p className="auth-message" role="status">The castle atmosphere has been updated.</p> : null}
      {error === "invalid-atmosphere" ? <p className="auth-error" role="alert">One or more atmosphere values are invalid.</p> : null}
      {error === "atmosphere-save-denied" ? <p className="auth-error" role="alert">The atmosphere could not be updated. Confirm ADMIN_SYSTEM.</p> : null}
      {queryError || !settings ? <p className="auth-error" role="alert">Atmosphere settings are unavailable.</p> : (
        <form action={updateAtmosphereSettingsAction} className="administration-form atmosphere-admin-form">
          <label><span>Lighting profile</span><select name="lightingProfile" defaultValue={settings.lighting_profile}><option value="MOONLIT">Moonlit</option><option value="TORCHLIT">Torchlit</option><option value="CANDLELIT">Candlelit</option><option value="IMPERIAL">Imperial</option><option value="CUSTOM">Custom</option></select></label>
          <label><span>Weather profile</span><select name="weatherProfile" defaultValue={settings.weather_profile}><option value="CLEAR">Clear</option><option value="MIST">Mist</option><option value="FOG">Fog</option><option value="RAIN">Rain</option></select></label>
          <label><span>Time of day</span><select name="timeOfDay" defaultValue={settings.time_of_day}><option value="DAWN">Dawn</option><option value="DAY">Day</option><option value="DUSK">Dusk</option><option value="NIGHT">Night</option></select></label>
          <label><span>Fog density · 0 to 1</span><input type="number" name="fogDensity" min="0" max="1" step="0.025" defaultValue={settings.fog_density} /></label>
          <label className="atmosphere-audio-check"><input type="checkbox" name="globalAudioEnabled" defaultChecked={settings.global_audio_enabled} /><span>Allow shared ambient audio to be available</span></label>
          <div className="administration-footnote">Last updated {new Date(settings.updated_at).toLocaleString()}.</div>
          <button type="submit" className="auth-button">Apply Castle Atmosphere</button>
        </form>
      )}
    </section>
  );
}
