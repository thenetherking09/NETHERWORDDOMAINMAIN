import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicConfig } from "@/lib/supabase/env";
import { GALLERY_CORRIDORS } from "@/lib/world/galleries";
import { signOutAction } from "@/app/realm/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Workspace | Netherworld Domain" };

export default async function WorkspacePage() {
  if (!hasSupabasePublicConfig()) redirect("/realm");

  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const memberId = claimsData?.claims?.sub;
  if (!memberId) redirect("/realm");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, signet, account_status")
    .eq("id", memberId)
    .maybeSingle();

  if (!profile || profile.account_status !== "ACTIVE") redirect("/realm?error=account-restricted");

  const { data: telegramLink } = await supabase
    .from("telegram_identities")
    .select("telegram_user_id")
    .eq("member_id", memberId)
    .maybeSingle();

  return (
    <main className="workspace-page">
      <header className="workspace-header">
        <Link className="workspace-brand" href="/">NETHERWORLD DOMAIN</Link>
        <div className="workspace-account">
          <span>{profile.display_name ?? profile.signet ?? "Member"}</span>
          <form action={signOutAction}>
            <button className="workspace-signout" type="submit">Sign out</button>
          </form>
        </div>
      </header>

      <section className="workspace-intro">
        <p className="eyebrow">YOUR PRIVATE WORKSPACE</p>
        <h1>Welcome<br /><em>{profile.display_name ?? "back"}.</em></h1>
        <p>Access your galleries, contacts, Oracle stories and connected Telegram services.</p>
      </section>

      <section className="workspace-section" aria-labelledby="gallery-heading">
        <div className="workspace-section-heading">
          <div><p className="eyebrow">MEDIA LIBRARY</p><h2 id="gallery-heading">Galleries</h2></div>
          <span>{GALLERY_CORRIDORS.length} collections</span>
        </div>
        <div className="workspace-gallery-grid">
          {GALLERY_CORRIDORS.map((gallery) => (
            <Link
              className="workspace-gallery-card"
              href={`/castle/locations/${encodeURIComponent(gallery.id)}`}
              key={gallery.id}
              style={{ "--gallery-accent": gallery.primaryAccent, "--gallery-highlight": gallery.secondaryAccent } as React.CSSProperties}
            >
              <span className="workspace-card-kicker">{gallery.prestige === "HIGHEST" ? "FEATURED COLLECTION" : "GALLERY"}</span>
              <strong>{gallery.name}</strong>
              <span className="workspace-card-link">Open collection ↗</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="workspace-feature-grid" aria-label="Workspace features">
        <Link className="workspace-feature-card" href="/castle/locations/BASEMENT_CONNECTION_CHAMBER">
          <span className="eyebrow">PEOPLE</span><h2>Contacts</h2>
          <p>Manage connections and continue conversations with people you know.</p>
          <span className="workspace-card-link">Open contacts ↗</span>
        </Link>
        <Link className="workspace-feature-card" href="/castle/locations/FIRST_ORACLE_CHAMBER">
          <span className="eyebrow">PRIVATE SPACE</span><h2>Oracle</h2>
          <p>Write reflections, explore guided stories and preserve meaningful entries.</p>
          <span className="workspace-card-link">Open Oracle ↗</span>
        </Link>
        <section className="workspace-feature-card workspace-telegram-card">
          <span className="eyebrow">CONNECTED SERVICES</span><h2>Telegram</h2>
          <p>{telegramLink ? "Your Telegram identity is linked." : "Connect Telegram to use supported NetherSpirit bot services."}</p>
          <Link className="workspace-card-link" href="/realm">Manage Telegram connection ↗</Link>
        </section>
      </section>
    </main>
  );
}
