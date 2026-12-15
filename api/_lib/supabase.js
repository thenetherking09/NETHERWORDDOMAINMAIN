import { randomUUID } from "node:crypto";
import {
    RANKS,
    VAULT_KEYS,
    validateRegistryDecree,
    computeNpcDisposition,
    selectShrineReward
} from "../../lib/realm-rules.mjs";

let warnedMock = false;

function hasSupabaseConfig() {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
    return Boolean(url && key);
}

function getSupabaseConfig() {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
    if (!url || !key) {
        const error = new Error("Supabase server configuration is missing. Set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).");
        error.status = 503;
        throw error;
    }
    return { url: url.replace(/\/+$/, ""), key };
}

// ============================================================================
// In-memory Supabase / PostgREST fallback store for preview & local execution
// ============================================================================

function createMockStore() {
    const now = () => new Date().toISOString();
    const seq = {
        vault_events: 1,
        member_activity: 1,
        broadcasts: 1,
        moderation_actions: 1,
        world_broadcast_events: 1,
        world_interactions: 1,
        contact_submissions: 1,
        realm_messages: 1,
        royal_registry_history: 1
    };

    const tables = {
        realm_config: [
            {
                id: 1,
                hall_of_fame: [],
                gallery_portal_clips: [],
                featured_collections: [],
                special_effects: { active: "none" },
                time_cycle_enabled: true,
                updated_at: now()
            }
        ],
        vault_metrics: VAULT_KEYS.map(vault => ({
            vault,
            image_count: 0,
            clip_count: 0,
            views: 0,
            clicks: 0,
            updated_at: now()
        })),
        visitor_metrics: [],
        vault_events: [],
        members: [],
        member_sessions: [],
        member_saved_items: [],
        member_collections: [],
        member_collection_items: [],
        member_activity: [],
        member_world_profiles: [],
        member_reputations: [],
        member_permissions: [],
        member_achievements: [],
        world_inventory: [],
        member_npc_state: [],
        world_interactions: [],
        world_broadcast_events: [],
        broadcasts: [],
        admin_sessions: [],
        moderation_actions: [],
        royal_registry_history: [],
        oracle_memory: [],
        contact_submissions: [],
        realm_messages: [],
        gallery_reward_pool: [
            {
                id: "30000000-0000-4000-8000-000000000001",
                title: "Otm Seal: Midnight Relic I",
                rarity: "rare",
                media_bucket: "local",
                media_path: "Otm/Clips/349-352 Kkusum - Episode 776-777.mp4",
                duration_seconds: 18,
                tribute_cost: 10,
                weight: 10,
                active: true,
                created_at: now()
            },
            {
                id: "30000000-0000-4000-8000-000000000002",
                title: "Sovereign Vault Vision",
                rarity: "epic",
                media_bucket: "local",
                media_path: "Otm/Clips/349-352 Kkusum - Episode 776-777.mp4",
                duration_seconds: 24,
                tribute_cost: 25,
                weight: 4,
                active: true,
                created_at: now()
            }
        ],
        member_gallery_cards: [],
        member_world_quests: [],
        rate_limits: [],
        world_npcs: [
            {
                id: "10000000-0000-4000-8000-000000000001",
                location: "village",
                name: "Mara the Bone-Merchant",
                description: "A trader beneath a crooked awning. She remembers fair bargains and broken promises.",
                faction: "Village Traders",
                personality: "Cautious, shrewd and observant.",
                available_actions: ["talk", "trade", "quest", "help"],
                rank_requirement: null,
                required_permission: null,
                active: true,
                metadata: { role: "merchant" }
            },
            {
                id: "10000000-0000-4000-8000-000000000002",
                location: "village",
                name: "The Ashen Beggar",
                description: "A silent wanderer who knows which abandoned houses still hold offerings.",
                faction: "The Forsaken",
                personality: "Cryptic and easily offended.",
                available_actions: ["talk", "help", "investigate", "loot"],
                rank_requirement: null,
                required_permission: null,
                active: true,
                metadata: { role: "wanderer" }
            },
            {
                id: "10000000-0000-4000-8000-000000000003",
                location: "forest",
                name: "The Wailing Huntsman",
                description: "A masked figure following tracks that vanish before dawn.",
                faction: "Wailing Souls",
                personality: "Suspicious of strangers; respects courage.",
                available_actions: ["talk", "quest", "investigate", "loot", "attack"],
                rank_requirement: null,
                required_permission: null,
                active: true,
                metadata: { role: "hunter" }
            },
            {
                id: "10000000-0000-4000-8000-000000000004",
                location: "forest",
                name: "The Hollow Stag-Keeper",
                description: "A keeper of paths hidden behind the blackthorn veil.",
                faction: "Old Forest",
                personality: "Speaks in riddles; guards forgotten trails.",
                available_actions: ["talk", "help", "quest", "investigate"],
                rank_requirement: null,
                required_permission: "forest.hidden_paths",
                active: true,
                metadata: { role: "keeper", permission: "forest.hidden_paths" }
            },
            {
                id: "10000000-0000-4000-8000-000000000005",
                location: "shrine",
                name: "The Veiled Acolyte",
                description: "An attendant who receives offerings on behalf of the Nether Emperor.",
                faction: "Shrine",
                personality: "Formal, solemn and unwavering.",
                available_actions: ["talk", "quest", "help"],
                rank_requirement: null,
                required_permission: null,
                active: true,
                metadata: { role: "acolyte" }
            },
            {
                id: "10000000-0000-4000-8000-000000000006",
                location: "shrine",
                name: "The Keeper of Ashes",
                description: "An ancient custodian who records the worth of every sacrifice.",
                faction: "Shrine",
                personality: "Patient and severe.",
                available_actions: ["talk", "investigate", "quest"],
                rank_requirement: null,
                required_permission: null,
                active: true,
                metadata: { role: "keeper" }
            }
        ],
        world_trade_catalog: [
            { item_key: "village_trade_goods", title: "Village Trade Goods", buy_price: 4, sell_price: 2, stock: null, rank_requirement: null, required_permission: null, active: true },
            { item_key: "found_relic", title: "Found Relic", buy_price: 12, sell_price: 6, stock: null, rank_requirement: null, required_permission: null, active: true },
            { item_key: "hunted_trophy", title: "Hunted Trophy", buy_price: 18, sell_price: 9, stock: null, rank_requirement: null, required_permission: null, active: true },
            { item_key: "blackthorn_herb", title: "Blackthorn Herb", buy_price: 6, sell_price: 3, stock: null, rank_requirement: null, required_permission: null, active: true },
            { item_key: "ashen_token", title: "Ashen Token", buy_price: 10, sell_price: 5, stock: null, rank_requirement: null, required_permission: null, active: true },
            { item_key: "royal_ink", title: "Royal Ink", buy_price: 35, sell_price: 18, stock: null, rank_requirement: null, required_permission: "village.noble_market", active: true },
            { item_key: "merchant_seal", title: "Merchant Seal", buy_price: 60, sell_price: 30, stock: null, rank_requirement: null, required_permission: "village.trade_license", active: true }
        ],
        world_quests: [
            {
                id: "20000000-0000-4000-8000-000000000001",
                quest_key: "village_whispers",
                title: "Whispers Beneath the Eaves",
                description: "Speak with the village inhabitants and learn what the living dare not say aloud.",
                location: "village",
                objective_type: "interaction_count",
                objective_location: "village",
                objective_interaction: "talk",
                objective_target: 3,
                reward_tribute: 18,
                rank_requirement: null,
                required_permission: null,
                active: true,
                sort_order: 10,
                metadata: { chapter: "village" }
            },
            {
                id: "20000000-0000-4000-8000-000000000002",
                quest_key: "blackthorn_traces",
                title: "Traces in Blackthorn",
                description: "Investigate the forest until three signs reveal who has been moving through the thorn veil.",
                location: "forest",
                objective_type: "interaction_count",
                objective_location: "forest",
                objective_interaction: "investigate",
                objective_target: 3,
                reward_tribute: 28,
                rank_requirement: null,
                required_permission: null,
                active: true,
                sort_order: 20,
                metadata: { chapter: "forest" }
            },
            {
                id: "20000000-0000-4000-8000-000000000003",
                quest_key: "shrine_offerings",
                title: "The Shrine Remembers",
                description: "Make an offering at the Shrine and let the ledger remember your devotion.",
                location: "shrine",
                objective_type: "sacrifice_count",
                objective_location: "shrine",
                objective_interaction: "sacrifice",
                objective_target: 1,
                reward_tribute: 35,
                rank_requirement: null,
                required_permission: null,
                active: true,
                sort_order: 30,
                metadata: { chapter: "shrine" }
            }
        ]
    };

    const rateBuckets = new Map();

    function getTable(name) {
        if (!tables[name]) tables[name] = [];
        return tables[name];
    }

    function parseScalar(raw) {
        if (raw === "true") return true;
        if (raw === "false") return false;
        if (raw === "null") return null;
        if (/^-?\d+$/.test(raw)) return Number(raw);
        return raw;
    }

    function matchesFilter(row, key, expr) {
        const dotIdx = expr.indexOf(".");
        if (dotIdx === -1) return true;
        const op = expr.slice(0, dotIdx);
        const valRaw = expr.slice(dotIdx + 1);
        const rowVal = row[key];

        if (op === "eq") return String(rowVal) === String(parseScalar(valRaw));
        if (op === "neq") return String(rowVal) !== String(parseScalar(valRaw));
        if (op === "is") {
            if (valRaw === "null") return rowVal === null || rowVal === undefined;
            if (valRaw === "true") return rowVal === true;
            if (valRaw === "false") return rowVal === false;
        }
        if (op === "gt") {
            if (typeof rowVal === "number" && !Number.isNaN(Number(valRaw))) return rowVal > Number(valRaw);
            return String(rowVal || "") > String(valRaw);
        }
        if (op === "gte") {
            if (typeof rowVal === "number" && !Number.isNaN(Number(valRaw))) return rowVal >= Number(valRaw);
            return String(rowVal || "") >= String(valRaw);
        }
        if (op === "lt") {
            if (typeof rowVal === "number" && !Number.isNaN(Number(valRaw))) return rowVal < Number(valRaw);
            return String(rowVal || "") < String(valRaw);
        }
        return true;
    }

    function applyQuery(rows, params) {
        let filtered = rows.filter(row => {
            for (const [key, val] of params.entries()) {
                if (["select", "order", "limit", "offset", "on_conflict"].includes(key)) continue;
                if (!matchesFilter(row, key, val)) return false;
            }
            return true;
        });

        const orderParam = params.get("order");
        if (orderParam) {
            const specs = orderParam.split(",").map(part => {
                const bits = part.split(".");
                return {
                    col: bits[0],
                    desc: bits.includes("desc"),
                    nullsLast: bits.includes("nullslast")
                };
            });
            filtered = [...filtered].sort((a, b) => {
                for (const spec of specs) {
                    const av = a[spec.col];
                    const bv = b[spec.col];
                    const aNull = av === null || av === undefined;
                    const bNull = bv === null || bv === undefined;
                    if (aNull && bNull) continue;
                    if (aNull) return spec.nullsLast ? 1 : -1;
                    if (bNull) return spec.nullsLast ? -1 : 1;
                    if (av < bv) return spec.desc ? 1 : -1;
                    if (av > bv) return spec.desc ? -1 : 1;
                }
                return 0;
            });
        }

        const total = filtered.length;
        const limitParam = params.get("limit");
        if (limitParam !== null) {
            const lim = Math.max(0, Number.parseInt(limitParam, 10) || 0);
            filtered = filtered.slice(0, lim);
        }

        return { rows: filtered, total };
    }

    function pickColumns(row, selectParam) {
        if (!selectParam || selectParam === "*") return { ...row };
        const cols = selectParam.split(",").map(s => s.trim()).filter(Boolean);
        const out = {};
        for (const col of cols) {
            if (col in row) out[col] = row[col];
        }
        return out;
    }

    function makeMockError(message, status = 400) {
        const err = new Error(message);
        err.status = status;
        return err;
    }

    function handleRpc(name, args = {}) {
        if (name === "consume_rate_limit") {
            const key = String(args.p_key || "");
            const windowMs = Math.max(1, Number(args.p_window_seconds || 60)) * 1000;
            const maxAttempts = Math.max(1, Number(args.p_max_attempts || 10));
            const ts = Date.now();
            let bucket = rateBuckets.get(key);
            if (!bucket || ts - bucket.start > windowMs) {
                bucket = { start: ts, count: 0 };
            }
            bucket.count += 1;
            rateBuckets.set(key, bucket);
            return bucket.count <= maxAttempts;
        }

        if (name === "purge_expired_admin_sessions") {
            const cutoff = now();
            tables.admin_sessions = tables.admin_sessions.filter(s => s.expires_at > cutoff);
            return null;
        }

        if (name === "register_member") {
            const normalized = String(args.p_signet || "").trim().slice(0, 100);
            if (!normalized) throw makeMockError("Missing signet", 400);
            let member = tables.members.find(m => m.signet === normalized);
            if (!member) {
                member = {
                    id: randomUUID(),
                    display_name: normalized,
                    signet: normalized,
                    status: "active",
                    joined_at: now(),
                    last_seen_at: now(),
                    effects: {},
                    is_flagged: false,
                    is_banned: false,
                    notes: null,
                    recovery_key_hash: null,
                    recovery_key_created_at: null,
                    updated_at: now()
                };
                tables.members.push(member);
                const sovereignSignet = String(process.env.NETHER_EMPEROR_SIGNET || "").trim().toLowerCase();
                const isEmperor = Boolean(sovereignSignet && normalized.toLowerCase() === sovereignSignet);
                tables.member_world_profiles.push({
                    member_id: member.id,
                    rank: isEmperor ? "Emperor" : "Commoner",
                    chamber: isEmperor ? "Emperor's Sanctum" : "Unchosen Chamber",
                    title: isEmperor ? "Nether Emperor" : "",
                    soul_tribute: 0,
                    oracle_trust: 0,
                    created_at: now(),
                    updated_at: now()
                });
            } else {
                member.display_name = normalized;
                member.last_seen_at = now();
                member.updated_at = now();
            }
            return { ...member };
        }

        if (name === "record_realm_event") {
            const vault = args.p_vault || null;
            const eventType = args.p_event_type;
            const visitorKey = args.p_visitor_key ? String(args.p_visitor_key).trim().slice(0, 100) : null;
            tables.vault_events.push({
                id: seq.vault_events++,
                vault,
                event_type: eventType,
                image_number: args.p_image_number ?? null,
                clip_range: args.p_clip_range ? String(args.p_clip_range).slice(0, 80) : null,
                visitor_key: visitorKey,
                created_at: now()
            });
            if (visitorKey && visitorKey.length >= 8) {
                const existing = tables.visitor_metrics.find(v => v.visitor_key === visitorKey);
                if (existing) {
                    existing.last_seen = now();
                    existing.visit_count += 1;
                } else {
                    tables.visitor_metrics.push({
                        id: randomUUID(),
                        visitor_key: visitorKey,
                        first_seen: now(),
                        last_seen: now(),
                        visit_count: 1
                    });
                }
            }
            if (vault && VAULT_KEYS.includes(vault)) {
                let metric = tables.vault_metrics.find(v => v.vault === vault);
                if (!metric) {
                    metric = { vault, image_count: 0, clip_count: 0, views: 0, clicks: 0, updated_at: now() };
                    tables.vault_metrics.push(metric);
                }
                if (["gallery_open", "vault_view", "image_view", "clip_play"].includes(eventType)) metric.views += 1;
                if (["gallery_click", "vault_click"].includes(eventType)) metric.clicks += 1;
                metric.updated_at = now();
            }
            return null;
        }

        if (name === "moderate_member") {
            const member = tables.members.find(m => m.id === args.p_member_id);
            if (!member) return [];
            const action = String(args.p_action || "").toLowerCase();
            if (action === "flag") member.is_flagged = true;
            else if (action === "unflag") member.is_flagged = false;
            else if (action === "ban") member.is_banned = true;
            else if (action === "unban") member.is_banned = false;
            else if (action === "activate") member.status = "active";
            else if (action === "deactivate") member.status = "inactive";
            else if (action === "effect" && args.p_effects) member.effects = args.p_effects;
            else if (action === "note") member.notes = args.p_reason || null;
            member.updated_at = now();
            tables.moderation_actions.push({
                id: seq.moderation_actions++,
                member_id: member.id,
                action,
                reason: args.p_reason || null,
                created_at: now()
            });
            return [{ ...member }];
        }

        if (name === "royal_registry_update_member") {
            const memberId = args.p_member_id;
            const member = tables.members.find(m => m.id === memberId);
            if (!member) throw makeMockError("Member not found", 404);
            const validation = validateRegistryDecree({
                rank: args.p_rank,
                chamber: args.p_chamber,
                permissions: args.p_permissions || [],
                targetSignet: member.signet,
                emperorSignet: args.p_emperor_signet || ""
            });
            if (!validation.valid) throw makeMockError(validation.error, validation.status);

            let profile = tables.member_world_profiles.find(p => p.member_id === memberId);
            if (!profile) {
                profile = { member_id: memberId, rank: "Commoner", chamber: "Unchosen Chamber", title: "", soul_tribute: 0, oracle_trust: 0, created_at: now(), updated_at: now() };
                tables.member_world_profiles.push(profile);
            }
            const previousRank = profile.rank;
            const previousChamber = profile.chamber;
            profile.rank = validation.rank;
            profile.chamber = validation.chamber;
            profile.title = args.p_title || "";
            profile.updated_at = now();

            tables.member_permissions = tables.member_permissions.filter(p => p.member_id !== memberId);
            for (const perm of Array.isArray(args.p_permissions) ? args.p_permissions : []) {
                tables.member_permissions.push({ member_id: memberId, permission: perm, granted: true, granted_by: "emperor", metadata: {} });
            }
            tables.royal_registry_history.push({
                id: seq.royal_registry_history++,
                member_id: memberId,
                rank: profile.rank,
                chamber: profile.chamber,
                title: profile.title,
                permissions: args.p_permissions || [],
                reason: args.p_reason || null,
                created_at: now()
            });
            let announced = false;
            if (args.p_announce !== false) {
                const nameLabel = member.display_name || member.signet;
                const titlePhrase = profile.title ? `, styled "${profile.title}"` : "";
                const msg = `Royal Decree: ${nameLabel} stands as ${profile.rank} within ${profile.chamber}${titlePhrase}.`;
                const voiceLine = `Hear the Nether Emperor's decree. ${nameLabel} has been recorded in the Royal Registry as ${profile.rank} of ${profile.chamber}${titlePhrase}.`;
                tables.world_broadcast_events.push({
                    id: seq.world_broadcast_events++,
                    event_key: "royal_decree",
                    location: "castle",
                    message: msg,
                    voice_line: voiceLine,
                    audience: "all",
                    payload: { memberId, previousRank, rank: profile.rank, previousChamber, chamber: profile.chamber },
                    broadcast_id: null,
                    created_at: now()
                });
                tables.realm_messages.push({
                    id: seq.realm_messages++,
                    visitor_key: "royal-herald",
                    display_name: "ROYAL HERALD",
                    rank: "Emperor",
                    chamber: "Emperor's Sanctum",
                    title: "Voice of the Castle",
                    channel: "decrees",
                    message: msg,
                    status: "published",
                    created_at: now()
                });
                announced = true;
            }
            return { memberId, rank: profile.rank, chamber: profile.chamber, title: profile.title, announced };
        }

        if (name === "resolve_world_interaction") {
            const { p_member_id: memberId, p_location: location, p_npc_id: npcId, p_interaction: interaction, p_payload: payload = {} } = args;
            const npc = tables.world_npcs.find(n => n.id === npcId && n.location === location && n.active);
            if (!npc) throw makeMockError("NPC not found", 400);
            const profile = tables.member_world_profiles.find(p => p.member_id === memberId);
            if (!profile) throw makeMockError("Member profile not found", 400);

            const rankLevel = RANKS.indexOf(profile.rank);
            if (npc.rank_requirement && rankLevel < RANKS.indexOf(npc.rank_requirement)) {
                throw makeMockError("Rank requirement not met", 403);
            }
            const hasPerm = perm => tables.member_permissions.some(p => p.member_id === memberId && p.permission === perm && p.granted);
            if (npc.required_permission && !hasPerm(npc.required_permission)) {
                throw makeMockError("Permission required", 403);
            }
            if (!npc.available_actions.includes(interaction)) {
                throw makeMockError("Action unavailable", 400);
            }

            let reward = 0;
            let repReward = 0;
            let message = "";
            let itemKey = null;
            let npcHp = null;
            let defeated = false;

            const member = tables.members.find(m => m.id === memberId);
            let rep = tables.member_reputations.find(r => r.member_id === memberId && r.location === location);
            if (!rep) { rep = { member_id: memberId, location, reputation: 0, updated_at: now() }; tables.member_reputations.push(rep); }
            const disp = computeNpcDisposition(npc, { ...profile, displayName: member?.display_name || member?.signet }, rep.reputation);

            if (interaction === "talk") {
                reward = 1 + disp.tributeBonus; repReward = 2;
                message = disp.greeting;
            } else if (interaction === "help") {
                reward = 4 + disp.tributeBonus; repReward = 5;
                message = `Your assistance earns ${disp.attitude.toLowerCase()} respect from ${npc.name}.`;
            } else if (interaction === "investigate") {
                reward = 3 + disp.tributeBonus; repReward = 3;
                message = `You uncover a hidden trace in ${location} under the rank of ${profile.rank}.`;
            } else if (interaction === "quest") {
                reward = 12 + disp.tributeBonus * 2; repReward = 10;
                message = `The task is sealed. ${npc.name} honors your ${profile.rank} standing.`;
            } else if (interaction === "trade") {
                const vKey = String(payload?.itemKey || "").slice(0, 60);
                const dir = String(payload?.direction || "sell").toLowerCase();
                const qty = Math.max(1, Math.min(10, Number(payload?.quantity || 1)));
                const item = tables.world_trade_catalog.find(t => t.item_key === vKey && t.active);
                if (!item || !["buy", "sell"].includes(dir)) throw makeMockError("Choose a valid trade item and direction", 400);
                if (item.required_permission && !hasPerm(item.required_permission)) throw makeMockError("Trade permission required", 403);
                if (dir === "buy") {
                    const unitCost = Math.max(1, Math.round(item.buy_price * (1 - disp.priceDiscount)));
                    const cost = unitCost * qty;
                    if (profile.soul_tribute < cost) throw makeMockError("Insufficient Soul Tribute for this purchase", 409);
                    reward = -cost;
                    repReward = 1;
                    let inv = tables.world_inventory.find(i => i.member_id === memberId && i.item_key === vKey);
                    if (!inv) { inv = { member_id: memberId, item_key: vKey, quantity: 0, metadata: {}, updated_at: now() }; tables.world_inventory.push(inv); }
                    inv.quantity += qty;
                    inv.updated_at = now();
                    message = `You purchase ${qty} ${item.title} (${unitCost} tribute each under ${disp.attitude} terms).`;
                } else {
                    const inv = tables.world_inventory.find(i => i.member_id === memberId && i.item_key === vKey);
                    if (!inv || inv.quantity < qty) throw makeMockError("Insufficient inventory to sell", 409);
                    inv.quantity -= qty;
                    inv.updated_at = now();
                    reward = item.sell_price * qty + disp.tributeBonus;
                    repReward = 2;
                    message = `You sell ${qty} ${item.title} and earn ${reward} Soul Tribute.`;
                }
                itemKey = item.item_key;
            } else if (interaction === "loot") {
                reward = 8 + disp.tributeBonus; repReward = -2; itemKey = "found_relic";
                let inv = tables.world_inventory.find(i => i.member_id === memberId && i.item_key === itemKey);
                if (!inv) { inv = { member_id: memberId, item_key: itemKey, quantity: 0, metadata: {}, updated_at: now() }; tables.world_inventory.push(inv); }
                inv.quantity += 1;
                inv.updated_at = now();
                message = "You claim an abandoned relic. The realm remembers how it was obtained.";
            } else if (interaction === "attack") {
                let state = tables.member_npc_state.find(s => s.member_id === memberId && s.npc_id === npcId);
                if (!state) { state = { member_id: memberId, npc_id: npcId, hp_remaining: 10, defeated_at: null, updated_at: now() }; tables.member_npc_state.push(state); }
                if (state.hp_remaining <= 0) throw makeMockError("This encounter has already been defeated", 400);
                state.hp_remaining = Math.max(0, state.hp_remaining - 5);
                defeated = state.hp_remaining === 0;
                if (defeated) state.defeated_at = now();
                state.updated_at = now();
                npcHp = state.hp_remaining;
                reward = defeated ? 20 : 2;
                repReward = defeated ? -12 : -5;
                if (defeated) {
                    itemKey = "hunted_trophy";
                    let inv = tables.world_inventory.find(i => i.member_id === memberId && i.item_key === itemKey);
                    if (!inv) { inv = { member_id: memberId, item_key: itemKey, quantity: 0, metadata: {}, updated_at: now() }; tables.world_inventory.push(inv); }
                    inv.quantity += 1;
                    message = "The encounter is defeated. A trophy is claimed, but the realm will remember the violence.";
                } else {
                    message = "The encounter is wounded but not defeated. The realm records your aggression.";
                }
            }

            profile.soul_tribute = Math.max(0, profile.soul_tribute + reward);
            profile.updated_at = now();

            rep.reputation = Math.max(-1000, Math.min(1000, rep.reputation + repReward));
            rep.updated_at = now();

            tables.world_interactions.push({
                id: seq.world_interactions++,
                member_id: memberId,
                npc_id: npcId,
                location,
                interaction,
                outcome: { message, tributeChange: reward, reputationChange: repReward, defeated, hpRemaining: npcHp },
                created_at: now()
            });

            return {
                message,
                tributeChange: reward,
                soulTribute: profile.soul_tribute,
                reputationChange: repReward,
                reputation: rep.reputation,
                attitude: disp.attitude,
                inventoryItem: itemKey,
                defeated,
                hpRemaining: npcHp
            };
        }

        if (name === "sacrifice_soul_tribute") {
            const { p_member_id: memberId, p_amount: amount } = args;
            const profile = tables.member_world_profiles.find(p => p.member_id === memberId);
            if (!profile) throw makeMockError("Member profile not found", 400);
            if (profile.soul_tribute < amount) throw makeMockError("Insufficient Soul Tribute", 409);
            const reward = selectShrineReward(tables.gallery_reward_pool, amount, profile);
            if (!reward) throw makeMockError("No Gallery Card rewards are currently available for this offering", 400);
            profile.soul_tribute -= amount;
            profile.updated_at = now();
            const card = {
                id: randomUUID(),
                member_id: memberId,
                reward_id: reward.id,
                title: reward.title,
                rarity: reward.rarity,
                media_bucket: reward.media_bucket,
                media_path: reward.media_path,
                duration_seconds: reward.duration_seconds,
                tribute_paid: amount,
                active: true,
                created_at: now()
            };
            tables.member_gallery_cards.push(card);
            tables.world_interactions.push({
                id: seq.world_interactions++,
                member_id: memberId,
                npc_id: null,
                location: "shrine",
                interaction: "sacrifice",
                outcome: { message: `Sacrificed ${amount} tribute for ${reward.title}`, tributeChange: -amount },
                created_at: now()
            });
            return { message: `The Shrine accepts your tribute and seals ${reward.title} into your Grimoire.`, soulTribute: profile.soul_tribute, card };
        }

        if (name === "sync_world_quest_progress") {
            const memberId = args.p_member_id;
            let synced = 0;
            for (const quest of tables.world_quests.filter(q => q.active)) {
                const row = tables.member_world_quests.find(mwq => mwq.member_id === memberId && mwq.quest_id === quest.id);
                if (!row || !["active", "completed"].includes(row.status)) continue;
                const count = tables.world_interactions.filter(wi => {
                    if (wi.member_id !== memberId) return false;
                    if (quest.objective_type === "sacrifice_count") return wi.interaction === "sacrifice" && (!quest.objective_location || wi.location === quest.objective_location);
                    return (!quest.objective_location || wi.location === quest.objective_location) && (!quest.objective_interaction || wi.interaction === quest.objective_interaction);
                }).length;
                row.progress = Math.min(quest.objective_target, count);
                if (row.progress >= quest.objective_target) {
                    row.status = "completed";
                    if (!row.completed_at) row.completed_at = now();
                } else {
                    row.status = "active";
                }
                row.updated_at = now();
                synced += 1;
            }
            return { memberId, synced };
        }

        if (name === "resolve_world_quest") {
            const { p_member_id: memberId, p_quest_key: questKey, p_action: action } = args;
            const quest = tables.world_quests.find(q => q.quest_key === questKey && q.active);
            if (!quest) throw makeMockError("Unknown quest", 404);
            const profile = tables.member_world_profiles.find(p => p.member_id === memberId);
            if (!profile) throw makeMockError("Member profile not found", 400);

            let row = tables.member_world_quests.find(mwq => mwq.member_id === memberId && mwq.quest_id === quest.id);
            if (action === "accept") {
                if (!row) {
                    row = {
                        member_id: memberId,
                        quest_id: quest.id,
                        quest_key: quest.quest_key,
                        status: "active",
                        progress: 0,
                        accepted_at: now(),
                        completed_at: null,
                        claimed_at: null,
                        updated_at: now()
                    };
                    tables.member_world_quests.push(row);
                } else if (row.status === "abandoned") {
                    row.status = "active";
                    row.progress = 0;
                    row.accepted_at = now();
                    row.completed_at = null;
                    row.claimed_at = null;
                    row.updated_at = now();
                }
                return { questKey: quest.quest_key, status: row.status, progress: row.progress };
            }

            if (!row) throw makeMockError("Quest not accepted", 409);
            if (action === "abandon") {
                if (!["active", "completed"].includes(row.status)) throw makeMockError("Quest not active", 409);
                row.status = "abandoned";
                row.updated_at = now();
                return { questKey: quest.quest_key, status: row.status, progress: row.progress };
            }
            if (action === "claim") {
                if (row.status === "active") handleRpc("sync_world_quest_progress", { p_member_id: memberId });
                if (row.status !== "completed") throw makeMockError("Objective not complete", 409);
                profile.soul_tribute += quest.reward_tribute;
                profile.updated_at = now();
                row.status = "claimed";
                row.claimed_at = now();
                row.updated_at = now();
                if (!tables.member_achievements.some(a => a.member_id === memberId && a.achievement_key === "quest:" + quest.quest_key)) {
                    tables.member_achievements.push({
                        member_id: memberId,
                        achievement_key: "quest:" + quest.quest_key,
                        title: quest.title,
                        description: "Completed the Netherworld quest: " + quest.title,
                        earned_at: now()
                    });
                }
                return { questKey: quest.quest_key, status: row.status, progress: row.progress, rewardTribute: quest.reward_tribute, soulTribute: profile.soul_tribute };
            }
            throw makeMockError("Invalid quest action", 400);
        }

        return null;
    }

    async function request(reqPath, options = {}) {
        const method = String(options.method || "GET").toUpperCase();
        const parsed = new URL("http://localhost/" + String(reqPath || "").replace(/^\/+/, ""));
        const cleanPath = parsed.pathname.replace(/^\/+/, "");
        const params = parsed.searchParams;
        const headers = new Headers(options.headers || {});
        const prefer = String(headers.get("Prefer") || "");
        const parsedBody = typeof options.body === "string" ? JSON.parse(options.body || "{}") : options.body;

        if (cleanPath.startsWith("rpc/")) {
            const rpcName = cleanPath.slice(4);
            const data = handleRpc(rpcName, parsedBody);
            return { data, response: new Response(JSON.stringify(data), { status: 200 }) };
        }

        const table = getTable(cleanPath);

        if (method === "GET") {
            const { rows, total } = applyQuery(table, params);
            const selectParam = params.get("select");
            const out = rows.map(r => pickColumns(r, selectParam));
            const resHeaders = new Headers({ "Content-Type": "application/json" });
            if (prefer.includes("count=exact")) {
                resHeaders.set("content-range", out.length ? `0-${out.length - 1}/${total}` : `*/${total}`);
            }
            return { data: out, response: new Response(JSON.stringify(out), { status: 200, headers: resHeaders }) };
        }

        if (method === "POST") {
            const items = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
            const conflictCols = (params.get("on_conflict") || "").split(",").map(s => s.trim()).filter(Boolean);
            const mergeDup = prefer.includes("resolution=merge-duplicates");
            const ignoreDup = prefer.includes("resolution=ignore-duplicates");
            const inserted = [];

            for (const item of items) {
                const record = { ...item };
                if (conflictCols.length) {
                    const existing = table.find(row => conflictCols.every(c => String(row[c]) === String(record[c])));
                    if (existing) {
                        if (mergeDup) {
                            Object.assign(existing, record, { updated_at: now() });
                            inserted.push({ ...existing });
                        } else if (!ignoreDup) {
                            throw makeMockError("Duplicate record conflict", 409);
                        }
                        continue;
                    }
                }
                if (!record.id && ["members", "member_sessions", "member_saved_items", "member_collections", "member_collection_items", "admin_sessions", "gallery_reward_pool", "member_gallery_cards", "visitor_metrics"].includes(cleanPath)) {
                    record.id = randomUUID();
                } else if (!record.id && seq[cleanPath]) {
                    record.id = seq[cleanPath]++;
                }
                if (!record.created_at) record.created_at = now();
                if (!record.updated_at && "updated_at" in (table[0] || {})) record.updated_at = now();
                table.push(record);
                inserted.push({ ...record });
            }

            const out = prefer.includes("return=representation") ? inserted : null;
            return { data: out, response: new Response(JSON.stringify(out), { status: 201 }) };
        }

        if (method === "PATCH") {
            const { rows } = applyQuery(table, params);
            for (const row of rows) {
                Object.assign(row, parsedBody);
            }
            const out = prefer.includes("return=representation") ? rows.map(r => ({ ...r })) : null;
            return { data: out, response: new Response(JSON.stringify(out), { status: 200 }) };
        }

        if (method === "DELETE") {
            const { rows } = applyQuery(table, params);
            const toDelete = new Set(rows);
            tables[cleanPath] = table.filter(r => !toDelete.has(r));
            return { data: null, response: new Response(null, { status: 204 }) };
        }

        return { data: null, response: new Response(null, { status: 200 }) };
    }

    return { request };
}

const mockStore = createMockStore();

export async function supabaseRequest(path, options = {}) {
    if (!hasSupabaseConfig()) {
        if (!warnedMock) {
            warnedMock = true;
            console.warn("[AI Studio] SUPABASE_URL / SUPABASE_SECRET_KEY not configured — using in-memory realm store");
        }
        return mockStore.request(path, options);
    }

    const { url, key } = getSupabaseConfig();
    const headers = new Headers(options.headers || {});
    headers.set("apikey", key);
    headers.set("Authorization", `Bearer ${key}`);

    if (options.body !== undefined && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${url}/rest/v1/${path}`, {
        ...options,
        headers
    });

    const text = await response.text();
    let data = null;

    if (text) {
        try { data = JSON.parse(text); } catch { data = text; }
    }

    if (!response.ok) {
        const message = data?.message || data?.hint || data?.error || `Supabase request failed (${response.status}).`;
        const error = new Error(message);
        error.status = response.status;
        error.details = data;
        throw error;
    }

    return { data, response };
}

export async function consumeRateLimit(key, windowSeconds, maxAttempts) {
    const { data } = await supabaseRequest("rpc/consume_rate_limit", {
        method: "POST",
        body: JSON.stringify({
            p_key: key,
            p_window_seconds: windowSeconds,
            p_max_attempts: maxAttempts
        })
    });
    return data === true;
}

export function getClientIp(req) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim()) {
        return forwarded.split(",")[0].trim().slice(0, 100);
    }
    return String(req.socket?.remoteAddress || "unknown").slice(0, 100);
}

export function json(res, status, body, extraHeaders = {}) {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    Object.entries(extraHeaders).forEach(([key, value]) => res.setHeader(key, value));
    res.end(JSON.stringify(body));
}

export function methodNotAllowed(res, methods) {
    res.setHeader("Allow", methods.join(", "));
    return json(res, 405, { success: false, error: "Method not allowed." });
}

export function cleanString(value, maxLength = 200) {
    if (typeof value !== "string") return "";
    return value.trim().slice(0, maxLength);
}

export async function createSignedStorageUrl(bucket, objectPath, expiresIn = 90) {
    const { url, key } = getSupabaseConfig();
    const safeBucket = String(bucket || "");
    const safePath = String(objectPath || "").split("/").map(encodeURIComponent).join("/");
    if (!/^[a-z0-9][a-z0-9_-]{1,62}$/i.test(safeBucket) || !safePath || safePath.includes("..")) {
        throw new Error("Invalid media object reference.");
    }
    const response = await fetch(`${url}/storage/v1/object/sign/${encodeURIComponent(safeBucket)}/${safePath}`, {
        method: "POST",
        headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ expiresIn: Math.max(30, Math.min(300, Number(expiresIn) || 90)) })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.signedURL) {
        const error = new Error("Secure media link could not be created.");
        error.status = response.status;
        throw error;
    }
    const signedURL = String(data.signedURL);
    return signedURL.startsWith("http") ? signedURL : `${url}/storage/v1${signedURL.startsWith("/") ? "" : "/"}${signedURL}`;
}
