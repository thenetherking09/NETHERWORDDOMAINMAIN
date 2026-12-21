import Link from "next/link";
import type { Metadata } from "next";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Landing | Netherworld Domain" };

export default async function WorkspacePage() {
  const { profile } = await requireActiveMember();
  const displayName = profile.display_name ?? profile.signet ?? "Member";

  return (
    <main className="workspace-page member-area-page">
      <WorkspaceNavigation displayName={displayName} active="landing" />
      <section className="workspace-intro">
        <p className="eyebrow">YOUR PRIVATE SPACE</p>
        <h1>Welcome<br /><em>{profile.display_name ?? "back"}.</em></h1>
        <p>Your home for contacts, curated gallery collections and private Oracle reflections.</p>
      </section>

      <section className="member-landing-grid" aria-label="Main pages">
        <Link className="workspace-feature-card" href="/contacts">
          <span className="eyebrow">PEOPLE</span>
          <h2>Contacts</h2>
          <p>Find members, manage requests and maintain your connections.</p>
          <span className="workspace-card-link">Open Contacts ↗</span>
        </Link>
        <Link className="workspace-feature-card" href="/gallery">
          <span className="eyebrow">COLLECTIONS</span>
          <h2>Gallery</h2>
          <p>Enter the ten collections and browse the media preserved in each.</p>
          <span className="workspace-card-link">Open Gallery ↗</span>
        </Link>
        <Link className="workspace-feature-card" href="/oracle">
          <span className="eyebrow">REFLECTIONS</span>
          <h2>Oracle</h2>
          <p>Write private reflections and revisit your preserved entries.</p>
          <span className="workspace-card-link">Open Oracle ↗</span>
        </Link>
      </section>
    </main>
  );
}
