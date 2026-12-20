import type { SupabaseClient } from "@supabase/supabase-js";
import { publishImperialDecreeAction } from "@/app/castle/administration/actions";

export async function DecreeChamberPanel({
  supabase,
  sovereign,
  message,
  error,
}: {
  supabase: SupabaseClient;
  sovereign: boolean;
  message?: string;
  error?: string;
}) {
  const { data: decrees } = await supabase
    .from("imperial_decrees")
    .select("id, decree_number, title, body, status, published_at, created_at")
    .order("decree_number", { ascending: false })
    .limit(50);

  return (
    <section className="administration-panel decree-office" aria-labelledby="decree-title">
      <div className="castle-section-heading">
        <div>
          <p className="eyebrow">THIRD FLOOR · SOVEREIGN CHAMBER</p>
          <h2 id="decree-title">The Decree Chamber</h2>
        </div>
        <span className="directory-count">FINAL IMPERIAL AUTHORITY</span>
      </div>
      <p className="administration-introduction">Imperial decrees are official records of sovereign decisions. Only the Emperor&apos;s verified sovereign authority may publish them.</p>

      {message === "decree-published" ? <p className="auth-message" role="status">The decree has been entered into the imperial record.</p> : null}
      {error === "invalid-decree" ? <p className="auth-error" role="alert">Check the decree title and text lengths.</p> : null}
      {error === "decree-publish-failed" ? <p className="auth-error" role="alert">The database rejected this decree. Only the verified Emperor may publish an imperial decree.</p> : null}

      {sovereign ? (
        <form action={publishImperialDecreeAction} className="administration-form">
          <label><span>Decree title</span><input name="title" maxLength={180} required /></label>
          <label className="administration-form-wide"><span>Decree text</span><textarea name="body" rows={6} maxLength={20000} required /></label>
          <button className="auth-button" type="submit">Seal and Publish Decree</button>
        </form>
      ) : (
        <p className="administration-restricted-note">This record is visible to your authorized office access. Publishing remains reserved to the Emperor.</p>
      )}

      <div className="administration-records">
        <h3>Imperial Record</h3>
        {decrees?.length ? decrees.map((item) => (
          <article key={item.id}>
            <span>DECREE {item.decree_number} · {item.status}</span>
            <h4>{item.title}</h4>
            <p>{item.body}</p>
          </article>
        )) : <p>No imperial decrees have been published.</p>}
      </div>
    </section>
  );
}
