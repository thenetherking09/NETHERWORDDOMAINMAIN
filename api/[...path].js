import { json } from "./_lib/supabase.js";
import adminAuth from "./_handlers/admin/auth.js";
import adminBroadcast from "./_handlers/admin/broadcast.js";
import adminCommunity from "./_handlers/admin/community.js";
import adminConfig from "./_handlers/admin/config.js";
import adminMetrics from "./_handlers/admin/metrics.js";
import adminModeration from "./_handlers/admin/moderation.js";
import adminRegistry from "./_handlers/admin/registry.js";
import adminRewards from "./_handlers/admin/rewards.js";
import publicConfig from "./_handlers/config.js";
import events from "./_handlers/events.js";
import contact from "./_handlers/contact.js";
import oracle from "./_handlers/oracle.js";
import grimoire from "./_handlers/grimoire.js";
import memberLibrary from "./_handlers/member-library.js";
import members from "./_handlers/members.js";
import identity from "./_handlers/identity.js";
import world from "./_handlers/world.js";
import worldQuests from "./_handlers/world-quests.js";
import worldBroadcasts from "./_handlers/world-broadcasts.js";
import galleryCardDownload from "./_handlers/gallery-card-download.js";
import galleryCards from "./_handlers/gallery-cards.js";
import realmMessages from "./_handlers/realm-messages.js";
import realmState from "./_handlers/realm-state.js";
import stats from "./_handlers/stats.js";
import leaderboard from "./_handlers/leaderboard.js";
import telegram from "./_handlers/telegram.js";
import castleAuthority from "./_handlers/castle-authority.js";
import castleStaff from "./_handlers/castle-staff.js";
import castleChambers from "./_handlers/castle-chambers.js";
import castleFamily from "./_handlers/castle-family.js";
import castleNotifications from "./_handlers/castle-notifications.js";

// One Vercel catch-all function preserves the existing public API URLs while
// keeping implementation modules private under api/_handlers.
export const config = {
    api: {
        bodyParser: {
            sizeLimit: "4mb"
        }
    }
};

const routes = new Map([
    ["/api/admin/auth", adminAuth],
    ["/api/admin/broadcast", adminBroadcast],
    ["/api/admin/config", adminConfig],
    ["/api/admin/community", adminCommunity],
    ["/api/admin/metrics", adminMetrics],
    ["/api/admin/moderation", adminModeration],
    ["/api/admin/registry", adminRegistry],
    ["/api/admin/rewards", adminRewards],
    ["/api/config", publicConfig],
    ["/api/events", events],
    ["/api/contact", contact],
    ["/api/oracle", oracle],
    ["/api/grimoire", grimoire],
    ["/api/member-library", memberLibrary],
    ["/api/members", members],
    ["/api/identity", identity],
    ["/api/world", world],
    ["/api/world/quests", worldQuests],
    ["/api/world/broadcasts", worldBroadcasts],
    ["/api/gallery-card/download", galleryCardDownload],
    ["/api/gallery-cards", galleryCards],
    ["/api/realm-messages", realmMessages],
    ["/api/realm-state", realmState],
    ["/api/stats", stats],
    ["/api/leaderboard", leaderboard],
    ["/api/telegram", telegram],
    ["/api/castle-authority", castleAuthority],
    ["/api/castle-staff", castleStaff],
    ["/api/castle-chambers", castleChambers],
    ["/api/castle-family", castleFamily],
    ["/api/castle-notifications", castleNotifications]
]);

export default async function handler(req, res) {
    const rawPath = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`).pathname;
    const pathname = rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
    const route = routes.get(pathname);
    if (!route) return json(res, 404, { success: false, error: "API route not found." });
    return route(req, res);
}
