import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ContactConversation } from "@/components/contacts/ContactConversation";
import { WorkspaceNavigation } from "@/components/workspace/WorkspaceNavigation";
import { requireActiveMember } from "@/lib/workspace/member";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Private conversation | Netherworld Domain" };

type PageProps = { params: Promise<{ memberId: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function ContactConversationPage({ params }: PageProps) {
  const [{ supabase, memberId, profile }, { memberId: contactId }] = await Promise.all([
    requireActiveMember(),
    params,
  ]);

  if (!UUID.test(contactId) || contactId === memberId) redirect("/contacts");

  const { data: connection } = await supabase
    .from("family_connections")
    .select("id")
    .eq("status", "ACCEPTED")
    .or(`and(requester_id.eq.${memberId},target_member_id.eq.${contactId}),and(requester_id.eq.${contactId},target_member_id.eq.${memberId})`)
    .limit(1)
    .maybeSingle();

  if (!connection) redirect("/contacts?error=connection-required");

  const { data: contact } = await supabase
    .from("profiles")
    .select("id,display_name,signet")
    .eq("id", contactId)
    .maybeSingle();

  if (!contact) redirect("/contacts");

  return (
    <main className="workspace-page member-area-page">
      <WorkspaceNavigation displayName={profile.display_name ?? profile.signet ?? "Member"} active="contacts" />
      <section className="member-page-intro">
        <p className="eyebrow">YOUR NETWORK · PRIVATE MESSAGES</p>
        <h1>Conversation.</h1>
        <p>A private conversation between connected members.</p>
      </section>
      <div className="member-page-content">
        <ContactConversation
          memberId={memberId}
          contactId={contactId}
          contactName={contact.display_name ?? contact.signet ?? "Member"}
        />
      </div>
    </main>
  );
}
