import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { GalleryPortalCard } from "@/components/workspace/GalleryPortalCard";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Landing | Netherworld Domain" };

export default async function WorkspacePage() {
  const { supabase, profile } = await requireActiveMember();
  const displayName = profile.display_name ?? profile.signet ?? "Member";

  const { data: featuredVideos } = await supabase
    .from("media_assets")
    .select("storage_bucket, storage_path")
    .eq("media_type", "VIDEO")
    .eq("visibility_state", "PUBLIC")
    .eq("processing_state", "READY")
    .order("created_at", { ascending: false })
    .limit(1);

  let galleryPreviewUrl: string | null = null;
  const featuredVideo = featuredVideos?.[0];
  if (featuredVideo) {
    const { data: signedVideo } = await supabase.storage
      .from(featuredVideo.storage_bucket)
      .createSignedUrl(featuredVideo.storage_path, 3600);
    galleryPreviewUrl = signedVideo?.signedUrl ?? null;
  }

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
        <GalleryPortalCard previewSrc={galleryPreviewUrl} />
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
