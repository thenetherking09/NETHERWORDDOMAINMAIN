import Link from "next/link";
import { signOutAction } from "@/app/realm/actions";

const LINKS = [
  { href: "/workspace", label: "Grand Hall", key: "landing" },
  { href: "/castle", label: "Castle Map", key: "castle" },
  { href: "/castle/locations/BASEMENT_CHAMBER_OF_SOULS", label: "Chamber", key: "chamber" },
  { href: "/castle/locations/BASEMENT_PREFERENCE_ROOM", label: "Preferences", key: "preferences" },
  { href: "/community", label: "Community Hall", key: "community" },
  { href: "/contacts", label: "Envoy Walkway", key: "contacts" },
  { href: "/gallery", label: "Gallery Wing", key: "gallery" },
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
      <Link className="workspace-brand" href="/workspace">NETHERWORLD CASTLE</Link>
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
