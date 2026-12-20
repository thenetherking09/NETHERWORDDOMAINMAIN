import { updateMemberPreferencesAction } from "@/app/castle/preferences/actions";

export interface PreferencesPanelProps {
  navigationMode: "KEYBOARD" | "CLICK_TO_MOVE" | "TOUCH" | "ADAPTIVE";
  transitionMode: "CINEMATIC" | "INSTANT" | "BOTH";
  reducedMotion: boolean;
  ambientAudioEnabled: boolean;
  masterVolume: number;
  colorContrast: "STANDARD" | "HIGH";
  textScale: "NORMAL" | "LARGE" | "EXTRA_LARGE";
  message?: string;
  error?: string;
}

const messages: Record<string, string> = {
  saved: "Your chamber preferences have been inscribed.",
};

const errors: Record<string, string> = {
  "invalid-preferences": "One or more preference values were not recognized.",
  "save-failed": "Your preferences could not be saved. Confirm the database installation and try again.",
};

export function PreferencesPanel(props: PreferencesPanelProps) {
  const message = props.message ? messages[props.message] : undefined;
  const error = props.error ? errors[props.error] : undefined;

  return (
    <section className="preferences-panel" aria-labelledby="preferences-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">BASEMENT · PERSONAL SETTINGS</p>
          <h2 id="preferences-title">Chamber Preferences</h2>
        </div>
        <span className="directory-count">PRIVATE TO YOUR SIGNET</span>
      </div>

      {message ? <p className="auth-message" role="status">{message}</p> : null}
      {error ? <p className="auth-error" role="alert">{error}</p> : null}

      <form action={updateMemberPreferencesAction} className="preferences-form">
        <label className="preference-field">
          <span>Movement preference</span>
          <select name="navigationMode" defaultValue={props.navigationMode}>
            <option value="ADAPTIVE">Adaptive · keyboard and touch</option>
            <option value="KEYBOARD">Keyboard walking</option>
            <option value="CLICK_TO_MOVE">Click / tap to move</option>
            <option value="TOUCH">Touch-first controls</option>
          </select>
          <small>Adaptive is recommended for desktop and mobile use.</small>
        </label>

        <label className="preference-field">
          <span>Room transition preference</span>
          <select name="transitionMode" defaultValue={props.transitionMode}>
            <option value="BOTH">Both · cinematic doors and instant directory</option>
            <option value="CINEMATIC">Cinematic doorway transitions</option>
            <option value="INSTANT">Instant travel</option>
          </select>
        </label>

        <label className="preference-field">
          <span>Text size</span>
          <select name="textScale" defaultValue={props.textScale}>
            <option value="NORMAL">Normal</option>
            <option value="LARGE">Large</option>
            <option value="EXTRA_LARGE">Extra large</option>
          </select>
        </label>

        <label className="preference-field">
          <span>Contrast</span>
          <select name="colorContrast" defaultValue={props.colorContrast}>
            <option value="STANDARD">Standard</option>
            <option value="HIGH">High contrast</option>
          </select>
        </label>

        <label className="preference-check">
          <input
            type="checkbox"
            name="reducedMotion"
            defaultChecked={props.reducedMotion}
          />
          <span>
            <strong>Reduce motion</strong>
            <small>Reduce camera easing, particles and animated transitions.</small>
          </span>
        </label>

        <label className="preference-check">
          <input
            type="checkbox"
            name="ambientAudioEnabled"
            defaultChecked={props.ambientAudioEnabled}
          />
          <span>
            <strong>Allow ambient audio</strong>
            <small>Preference only. Audio remains off until you explicitly start a sound control.</small>
          </span>
        </label>

        <label className="preference-field preference-volume">
          <span>Master volume · {Math.round(props.masterVolume * 100)}%</span>
          <input
            type="range"
            name="masterVolume"
            min="0"
            max="1"
            step="0.05"
            defaultValue={props.masterVolume}
          />
        </label>

        <div className="preferences-submit">
          <button className="auth-button" type="submit">Inscrire Preferences</button>
          <p>These settings apply to your member session and do not change your rank, title or permissions.</p>
        </div>
      </form>
    </section>
  );
}
