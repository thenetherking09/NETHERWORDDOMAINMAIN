import Link from "next/link";
import { signOutAction } from "@/app/realm/actions";

const LINKS = [
  { href: "/workspace", label: "Landing", key: "landing" },
  { href: "/contacts", label: "Contacts", key: "contacts" },
  { href: "/gallery", label: "Gallery", key: "gallery" },
  { href: "/oracle", label: "Oracle", key: "oracle" },
] as const;

export function WorkspaceNavigation({
  displayName,
  active,
}: {
  displayName: string;
  active: (typeof LINKS)[number]["key"];
}) {
  return (
    <header className="workspace-header member-area-header">
      <Link className="workspace-brand" href="/workspace">NETHERWORLD DOMAIN</Link>
      <nav className="member-main-nav" aria-label="Main navigation">
        {LINKS.map((link) => (
          <Link
            key={link.key}
            href={link.href}
            aria-current={active === link.key ? "page" : undefined}
            className={active === link.key ? "is-active" : ""}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="workspace-account">
        <span>{displayName}</span>
        <form action={signOutAction}>
          <button className="workspace-signout" type="submit">Sign out</button>
        </form>
      </div>
    </header>
  );
}
