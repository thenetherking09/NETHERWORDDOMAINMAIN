import type { Metadata } from "next";
import { ContactsDirectoryPanel } from "@/components/contacts/ContactsDirectoryPanel";
import { MemberAtmosphereDock } from "@/components/world/MemberAtmosphereDock";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Envoy Walkway | Netherworld Castle" };

type PageProps = { searchParams: Promise<{ message?: string; error?: string }> };

export default async function ContactsPage({ searchParams }: PageProps) {
  const [{ supabase, memberId, profile }, query] = await Promise.all([
    requireActiveMember(),
    searchParams,
  ]);

  return (
    <main className="workspace-page member-area-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="contacts" />
      <section className="member-page-intro">
        <p className="eyebrow">FIRST FLOOR · ENVOY WALKWAY</p>
        <h1>Envoy Walkway.</h1>
        <p>Find people, manage connection requests and maintain your private correspondence.</p>
      </section>
      <div className="member-page-content">
        <ContactsDirectoryPanel supabase={supabase} memberId={memberId} message={query.message} error={query.error} />
      </div>
      <MemberAtmosphereDock supabase={supabase} memberId={memberId} />
    </main>
  );
}
