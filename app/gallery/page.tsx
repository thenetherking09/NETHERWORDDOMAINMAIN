import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { GALLERY_CORRIDORS } from "@/lib/world/galleries";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Gallery | Netherworld Domain" };

function slugify(value: string) {
  return value.toLowerCase().replace(/\s+/g, "-");
}

export default async function GalleryPage() {
  const { profile } = await requireActiveMember();

  return (
    <main className="workspace-page member-area-page member-gallery-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="gallery" />
      <section className="member-page-intro">
        <p className="eyebrow">THE COLLECTIONS</p>
        <h1>Gallery.</h1>
        <p>Explore the ten permanent collections. Choose a collection to enter its exhibition.</p>
      </section>
      <section className="member-gallery-grid" aria-label="Gallery collections">
        {GALLERY_CORRIDORS.map((gallery) => (
          <Link
            className="workspace-gallery-card"
            href={`/gallery/${slugify(gallery.name)}`}
            key={gallery.id}
            style={{ "--gallery-accent": gallery.primaryAccent, "--gallery-highlight": gallery.secondaryAccent } as CSSProperties}
          >
            <span className="workspace-card-kicker">{gallery.prestige === "HIGHEST" ? "PRESTIGE COLLECTION" : "COLLECTION"}</span>
            <strong>{gallery.name}</strong>
            <span className="workspace-card-link">Enter collection ↗</span>
          </Link>
        ))}
      </section>
    </main>
  );
}
