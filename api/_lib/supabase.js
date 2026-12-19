import { randomUUID } from "node:crypto";
import {
    RANKS,
    VAULT_KEYS,
    computeNpcDisposition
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
        moderation_actions: 1,
        world_broadcast_events: 1,
        contact_submissions: 1,
        realm_messages: 1
    };

    const tables = {
        realm_config: [{
            id: 1,
            hall_of_fame: [],
            gallery_portal_clips: [],
            featured_collections: [],
            special_effects: { active: "none" },
            time_cycle_enabled: true,
            updated_at: now()
        }],
        vault_metrics: VAULT_KEYS.map(vault => ({
            vault, image_count: 0, clip_count: 0, views: 0, clicks: 0, updated_at: now()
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
        member_permissions: [],
        member_achievements: [],
        member_family_links: [],
        member_relationships: [],
        castle_member_encryption_keys: [],
        castle_private_messages: [],
        castle_chambers: [],
        castle_access_invitations: [],
        castle_authority_config: [{
            id: 1,
            canonical_signet: "NETHERWORLD DOMAIN EMPEROR",
            sovereign_member_id: null,
            rank_challenge_mode: "OFF",
            updated_at: now()
        }],
        castle_rank_capacity: [
            { rank_code:"Emperor", title_gender:"male", capacity:1, enabled:true },
            { rank_code:"Emperor", title_gender:"female", capacity:1, enabled:true },
            { rank_code:"Emperor", title_gender:"neutral", capacity:0, enabled:false },
            { rank_code:"King", title_gender:"male", capacity:100, enabled:true },
            { rank_code:"King", title_gender:"female", capacity:100, enabled:true },
            { rank_code:"Duke", title_gender:"male", capacity:250, enabled:true },
            { rank_code:"Duke", title_gender:"female", capacity:250, enabled:true },
            { rank_code:"Marquis", title_gender:"male", capacity:500, enabled:true },
            { rank_code:"Marquis", title_gender:"female", capacity:500, enabled:true },
            { rank_code:"Count", title_gender:"male", capacity:1000, enabled:true },
            { rank_code:"Count", title_gender:"female", capacity:1000, enabled:true },
            { rank_code:"Viscount", title_gender:"male", capacity:2500, enabled:true },
            { rank_code:"Viscount", title_gender:"female", capacity:2500, enabled:true },
            { rank_code:"Baron", title_gender:"male", capacity:5000, enabled:true },
            { rank_code:"Baron", title_gender:"female", capacity:5000, enabled:true },
            { rank_code:"Commoner", title_gender:"neutral", capacity:null, enabled:true }
        ],
        castle_titles: [
            ["emperor","Emperor","Emperor","male"],["empress","Emperor","Empress","female"],
            ["king","King","King","male"],["queen","King","Queen","female"],
            ["duke","Duke","Duke","male"],["duchess","Duke","Duchess","female"],
            ["marquis","Marquis","Marquis","male"],["marchioness","Marquis","Marchioness","female"],
            ["count","Count","Count","male"],["countess","Count","Countess","female"],
            ["viscount","Viscount","Viscount","male"],["viscountess","Viscount","Viscountess","female"],
            ["baron","Baron","Baron","male"],["baroness","Baron","Baroness","female"],
            ["commoner","Commoner","Commoner","neutral"]
        ].map(([title_code,rank_code,display_title,title_gender])=>({title_code,rank_code,display_title,title_gender,enabled:true})),
        castle_audit_log: [],
        rank_challenges: [],
        castle_oracle_settings: [{
            id:1, enabled:true, voice_enabled:true, max_history:12, memory_limit:12,
            maintenance_message:"", updated_at:now()
        }],
        world_npcs: [
            {
                id:"10000000-0000-4000-8000-000000000001",
                location:"castle_gate", name:"Captain Rowan",
                description:"The vigilant captain of the iron gate, sworn to protect the Castle's threshold.",
                faction:"Royal Household", personality:"Vigilant, formal, courteous and observant.",
                available_actions:["talk","help","navigate"], rank_requirement:null, required_permission:null, active:true,
                metadata:{role:"gate_guard",destination:"Grand Hall",directions:"Pass through the iron gate and follow the torchlit passage into the Grand Hall.",dialogue:{
                    talk:"Captain Rowan inclines his head. “Your Signet is acknowledged. The Grand Hall lies beyond these doors.”",
                    help:"“I can explain the Castle entrance, the Registry and the routes open to your rank.”",
                    navigate:"“Follow the torchlit passage beyond the gate. It leads into the Grand Hall.”"
                }}
            },
            {
                id:"10000000-0000-4000-8000-000000000002",
                location:"chamber_of_souls", name:"Elowen, Chamber Attendant",
                description:"A discreet attendant who tends the private chambers and assists residents with their personal surroundings.",
                faction:"Royal Household", personality:"Gentle, precise and quietly attentive.",
                available_actions:["talk","help","navigate"], rank_requirement:null, required_permission:null, active:true,
                metadata:{role:"chambermaid",destination:"Chamber of Souls",directions:"The private stair descends to the Chamber of Souls.",dialogue:{
                    talk:"Elowen offers a respectful curtsy. “Welcome to the quiet heart of your household.”",
                    help:"“Your Signet chamber holds your personal settings, saved collections, history and private correspondence.”",
                    navigate:"“The Chamber of Souls lies below the Grand Hall, down the private basement stair.”"
                }}
            },
            {
                id:"10000000-0000-4000-8000-000000000003",
                location:"gallery_wing", name:"Master Archivist Vale",
                description:"The keeper of the ten Gallery Wing corridors and their collections.",
                faction:"Royal Archives", personality:"Scholarly, patient and exacting.",
                available_actions:["talk","help","navigate"], rank_requirement:null, required_permission:null, active:true,
                metadata:{role:"gallery_attendant",destination:"Gallery Wing",directions:"The Gallery Wing opens from the Second Floor through the eastern arch.",dialogue:{
                    talk:"“Ten corridors preserve the Castle's collections. Each has its own character and archive.”",
                    help:"“The Gallery Wing contains OTM, OTN, CLEAVE, TAPE, STUFF, MIX, HANDGAG, BLINDFOLD, OTHER and the Hall of Fame.”",
                    navigate:"“Take the eastern staircase to the Second Floor, then pass through the Gallery Wing arch.”"
                }}
            },
            {
                id:"10000000-0000-4000-8000-000000000004",
                location:"oracle_walkway", name:"Sibyl Merrow",
                description:"An Oracle guide who explains the chambers of counsel and the limits of recorded knowledge.",
                faction:"Royal Household", personality:"Measured, thoughtful and enigmatic.",
                available_actions:["talk","help","navigate"], rank_requirement:null, required_permission:null, active:true,
                metadata:{role:"guide",destination:"Oracle Walkway",directions:"The Oracle Walkway branches from the First Floor Grand Hall.",dialogue:{
                    talk:"“The Oracle offers counsel, not commands. Its words do not grant rank or permission.”",
                    help:"“The Oracle can interpret visions, recall your own history and consult established Castle lore where your access permits.”",
                    navigate:"“Return to the Grand Hall and follow the western arch to the Oracle Walkway.”"
                }}
            },
            {
                id:"10000000-0000-4000-8000-000000000005",
                location:"envoy_walkway", name:"Envoy Steward",
                description:"The steward of the Castle's public correspondence and diplomatic hall.",
                faction:"Royal Household", personality:"Diplomatic, composed and welcoming.",
                available_actions:["talk","help","navigate"], rank_requirement:null, required_permission:null, active:true,
                metadata:{role:"attendant",destination:"Community Hall",directions:"The Envoy Walkway connects the Grand Hall to the Community Hall.",dialogue:{
                    talk:"“The Envoy Walkway carries public correspondence between the Castle's residents.”",
                    help:"“Public Community Hall posts are visible to members. Private messages remain separate and encrypted.”",
                    navigate:"“Follow the banners along the Envoy Walkway to the Community Hall.”"
                }}
            },
            {
                id:"10000000-0000-4000-8000-000000000006",
                location:"imperial_sanctum", name:"Imperial Attendant",
                description:"A sworn attendant of the Imperial Sanctum, serving only those admitted by the Royal Registry.",
                faction:"Imperial Household", personality:"Formal, discreet and unwavering.",
                available_actions:["talk","help","navigate"], rank_requirement:"Emperor", required_permission:"chamber.imperial", active:true,
                metadata:{role:"imperial_attendant",destination:"Imperial Sanctum",access_key:"imperial",directions:"The Imperial Sanctum lies beyond the guarded Third Floor doors.",dialogue:{
                    talk:"“The Sanctum acknowledges the Emperor and the appointed Empress.”",
                    help:"“The Imperial household is separate from administrative authority. Only permissions explicitly granted by the Emperor confer administrative powers.”",
                    navigate:"“The Third Floor is reached by the guarded upper staircase. Entry is checked by the Royal Registry.”"
                }}
            }
        ],
        world_broadcast_events: [],
        broadcasts: [],
        moderation_actions: [],
        oracle_memory: [],
        oracle_story_progress: [],
        contact_submissions: [],
        realm_messages: [],
        rate_limits: []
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
            if (!bucket || ts - bucket.start > windowMs) bucket = { start: ts, count: 0 };
            bucket.count += 1;
            rateBuckets.set(key, bucket);
            return bucket.count <= maxAttempts;
        }

        if (name === "register_member") {
            const signet = String(args.p_signet || "").trim().slice(0, 100);
            if (!signet) throw makeMockError("Missing Signet", 400);
            let member = tables.members.find(item => String(item.signet || "").toLowerCase() === signet.toLowerCase());
            if (!member) {
                member = {
                    id: randomUUID(), display_name: "Castle Member", signet, status: "active",
                    joined_at: now(), last_seen_at: now(), effects: {}, is_flagged: false,
                    is_banned: false, notes: null, recovery_key_hash: args.p_recovery_key_hash || null,
                    recovery_key_created_at: args.p_recovery_key_hash ? now() : null, updated_at: now()
                };
                tables.members.push(member);
            } else {
                member.last_seen_at = now();
                member.updated_at = now();
                if (!member.recovery_key_hash && args.p_recovery_key_hash) {
                    member.recovery_key_hash = args.p_recovery_key_hash;
                    member.recovery_key_created_at = now();
                }
            }
            let profile = tables.member_world_profiles.find(item => item.member_id === member.id);
            if (!profile) {
                profile = {
                    member_id: member.id, rank: "Commoner", chamber: "Commons",
                    title: "Commoner", title_code: "commoner", title_gender: "neutral",
                    floor_number: 1, created_at: now(), updated_at: now()
                };
                tables.member_world_profiles.push(profile);
            }
            if (!tables.castle_chambers.some(item => item.owner_id === member.id)) {
                tables.castle_chambers.push({
                    id: randomUUID(), owner_id: member.id, chamber_key: "member:" + member.id,
                    display_name: "Chamber of Souls", floor_number: 0, theme_tier: "commoner",
                    visibility_state: "DISCOVERABLE_LOCKED", access_policy: "OWNER_AND_INVITED",
                    invitation_policy: "OWNER", rank_requirement: null, status: "active",
                    access_list: [], customization: {}, created_at: now(), updated_at: now()
                });
            }
            return { ...member };
        }

        if (name === "record_realm_event") {
            const vault = args.p_vault || null;
            const eventType = args.p_event_type;
            const visitorKey = args.p_visitor_key ? String(args.p_visitor_key).trim().slice(0, 100) : null;
            tables.vault_events.push({
                id: seq.vault_events++, vault, event_type: eventType,
                image_number: args.p_image_number ?? null,
                clip_range: args.p_clip_range ? String(args.p_clip_range).slice(0, 80) : null,
                visitor_key: visitorKey, created_at: now()
            });
            if (visitorKey && visitorKey.length >= 8) {
                const existing = tables.visitor_metrics.find(item => item.visitor_key === visitorKey);
                if (existing) {
                    existing.last_seen = now();
                    existing.visit_count += 1;
                } else {
                    tables.visitor_metrics.push({
                        id: randomUUID(), visitor_key: visitorKey,
                        first_seen: now(), last_seen: now(), visit_count: 1
                    });
                }
            }
            if (vault && VAULT_KEYS.includes(vault)) {
                let metric = tables.vault_metrics.find(item => item.vault === vault);
                if (!metric) {
                    metric = { vault, image_count: 0, clip_count: 0, views: 0, clicks: 0, updated_at: now() };
                    tables.vault_metrics.push(metric);
                }
                if (["gallery_open","vault_view","image_view","clip_play"].includes(eventType)) metric.views += 1;
                if (["gallery_click","vault_click"].includes(eventType)) metric.clicks += 1;
                metric.updated_at = now();
            }
            return null;
        }

        if (name === "moderate_member") {
            const member = tables.members.find(item => item.id === args.p_member_id);
            if (!member) return [];
            const action = String(args.p_action || "").toLowerCase();
            if (member.id === tables.castle_authority_config[0]?.sovereign_member_id && ["ban","deactivate"].includes(action)) {
                throw makeMockError("The configured Emperor cannot be banned or deactivated.", 403);
            }
            if (action === "flag") member.is_flagged = true;
            else if (action === "unflag") member.is_flagged = false;
            else if (action === "ban") member.is_banned = true;
            else if (action === "unban") member.is_banned = false;
            else if (action === "activate") member.status = "active";
            else if (action === "deactivate") member.status = "inactive";
            else if (action === "effect" && args.p_effects) member.effects = args.p_effects;
            else if (action === "note") member.notes = args.p_reason || null;
            else throw makeMockError("Unknown moderation action", 400);
            member.updated_at = now();
            tables.moderation_actions.push({
                id: seq.moderation_actions++, member_id: member.id,
                action, reason: args.p_reason || null, created_at: now()
            });
            return [{ ...member }];
        }

        if (name === "castle_is_sovereign") {
            return tables.castle_authority_config[0]?.sovereign_member_id === args.p_member_id;
        }

        if (name === "castle_bootstrap_sovereign") {
            const canonical = "NETHERWORLD DOMAIN EMPEROR";
            const member = tables.members.find(item => item.id === args.p_member_id);
            if (!member || member.signet !== canonical || args.p_signet !== canonical) {
                throw makeMockError("The sole canonical Emperor Signet is required.", 403);
            }
            const config = tables.castle_authority_config[0];
            if (config.sovereign_member_id && config.sovereign_member_id !== member.id) {
                throw makeMockError("The sovereign identity is already bound.", 409);
            }
            const profile = tables.member_world_profiles.find(item => item.member_id === member.id);
            if (!profile) throw makeMockError("Member profile not found", 404);
            if (tables.member_world_profiles.some(item => item.member_id !== member.id && item.rank === "Emperor" && item.title_code === "emperor")) {
                throw makeMockError("A sovereign Emperor profile already exists.", 409);
            }
            profile.rank = "Emperor";
            profile.title = "Emperor";
            profile.title_code = "emperor";
            profile.title_gender = "male";
            profile.floor_number = 3;
            profile.chamber = "Imperial Sanctum";
            profile.updated_at = now();
            config.sovereign_member_id = member.id;
            config.canonical_signet = canonical;
            config.updated_at = now();
            const personalChamber = tables.castle_chambers.find(item => item.owner_id === member.id);
            if (personalChamber) personalChamber.theme_tier = "imperial";
            const permission = tables.member_permissions.find(item => item.member_id === member.id && item.permission === "chamber.imperial");
            if (permission) Object.assign(permission, { granted: true, revoked_at: null, updated_at: now() });
            else tables.member_permissions.push({
                member_id: member.id, permission: "chamber.imperial", granted: true,
                granted_by: "system", metadata: { reason: "Sovereign Imperial residence" }, updated_at: now()
            });
            return { success: true, memberId: member.id };
        }

        if (name === "castle_assign_rank") {
            const actorId = args.p_actor_id;
            const targetId = args.p_target_id;
            const config = tables.castle_authority_config[0];
            if (config.sovereign_member_id !== actorId) throw makeMockError("Only the Emperor may grant noble rank or title.", 403);
            const profile = tables.member_world_profiles.find(item => item.member_id === targetId);
            if (!profile) throw makeMockError("Member profile not found", 404);
            const rank = String(args.p_rank || "");
            const titleCode = String(args.p_title_code || "");
            if (!RANKS.includes(rank)) throw makeMockError("Unknown noble rank.", 400);
            if (rank === "Emperor" && !["emperor","empress"].includes(titleCode)) throw makeMockError("The Emperor tier requires an Emperor or Empress title.", 400);
            if (titleCode === "emperor" && targetId !== config.sovereign_member_id) throw makeMockError("Only the configured sovereign may hold the Emperor title.", 403);
            if (titleCode === "empress" && (rank !== "Emperor" || targetId === config.sovereign_member_id)) throw makeMockError("The Empress is appointed on the Emperor tier without sovereign authority.", 400);
            if (targetId === config.sovereign_member_id && (rank !== "Emperor" || titleCode !== "emperor")) throw makeMockError("The configured Emperor cannot be demoted or retitled.", 403);
            const title = tables.castle_titles.find(item => item.title_code === titleCode && item.rank_code === rank && item.enabled);
            if (!title) throw makeMockError("Title does not belong to the selected rank.", 400);
            const capacity = tables.castle_rank_capacity.find(item => item.rank_code === rank && item.title_gender === title.title_gender && item.enabled);
            if (capacity && capacity.capacity !== null) {
                const occupied = tables.member_world_profiles.filter(item =>
                    item.member_id !== targetId && item.rank === rank && item.title_gender === title.title_gender
                ).length;
                if (occupied >= capacity.capacity) throw makeMockError("The configured capacity for this title is full.", 409);
            }
            profile.rank = rank;
            profile.title = title.display_title;
            profile.title_code = titleCode;
            profile.title_gender = title.title_gender;
            profile.floor_number = rank === "Emperor" ? 3 : ["King","Duke","Marquis"].includes(rank) ? 2 : 1;
            profile.chamber = ({
                Emperor:"Imperial Sanctum", King:"Royal Chambers", Duke:"Ducal Chambers",
                Marquis:"Marquisate Chambers", Count:"Count's Chamber",
                Viscount:"Viscount's Chamber", Baron:"Baron's Chamber", Commoner:"Commons"
            })[rank];
            profile.updated_at = now();
            const personalChamber = tables.castle_chambers.find(item => item.owner_id === targetId);
            if (personalChamber) personalChamber.theme_tier = rank.toLowerCase();
            const chamberPermission = tables.member_permissions.find(item => item.member_id === targetId && item.permission === "chamber.imperial");
            if (titleCode === "empress") {
                if (chamberPermission) Object.assign(chamberPermission, { granted: true, revoked_at: null, updated_at: now() });
                else tables.member_permissions.push({
                    member_id: targetId, permission: "chamber.imperial", granted: true,
                    granted_by: "emperor", granted_by_member_id: actorId,
                    metadata: { reason: "Empress appointment; Third Floor residence only" }, updated_at: now()
                });
            } else if (targetId !== config.sovereign_member_id && chamberPermission) {
                chamberPermission.granted = false;
                chamberPermission.revoked_at = now();
                chamberPermission.updated_at = now();
            }
            return { ...profile };
        }

        if (name === "resolve_castle_staff_interaction") {
            const { p_member_id: memberId, p_location: location, p_npc_id: npcId, p_interaction: interaction } = args;
            const npc = tables.world_npcs.find(item => item.id === npcId && item.location === location && item.active);
            if (!npc) throw makeMockError("Castle staff member not found.", 404);
            if (!["talk","help","navigate"].includes(interaction) || !npc.available_actions.includes(interaction)) {
                throw makeMockError("That staff interaction is not available.", 400);
            }
            const profile = tables.member_world_profiles.find(item => item.member_id === memberId);
            const member = tables.members.find(item => item.id === memberId);
            if (!profile || !member) throw makeMockError("Member profile not found.", 404);
            const hasPermission = permission => tables.member_permissions.some(item =>
                item.member_id === memberId && item.permission === permission && item.granted && !item.revoked_at
            );
            if (npc.required_permission && !hasPermission(npc.required_permission) && profile.rank !== "Emperor") {
                throw makeMockError("Permission required for this chamber.", 403);
            }
            if (npc.metadata?.access_key === "imperial" && profile.rank !== "Emperor" && !hasPermission("chamber.imperial")) {
                throw makeMockError("The Imperial Sanctum remains sealed.", 403);
            }
            const disposition = computeNpcDisposition(npc, {
                ...profile, displayName: member.display_name || "Castle Member"
            });
            const dialogue = npc.metadata?.dialogue || {};
            const destination = npc.metadata?.destination || "";
            let message = dialogue[interaction] || disposition.greeting || npc.description;
            message = String(message)
                .replace(/\{rank\}/g, profile.rank)
                .replace(/\{name\}/g, member.display_name || "Castle Member");
            if (interaction === "help" && !dialogue.help) message = npc.description;
            if (interaction === "navigate" && !dialogue.navigate) {
                message = destination ? "Follow the Castle's signs and attendants toward " + destination + "." : "I can direct you through the accessible Castle corridors.";
            }
            return { message, destination: interaction === "navigate" ? destination : null, accessGranted: true, staffName: npc.name };
        }

        if (name === "castle_update_oracle_settings") {
            const actorId = args.p_actor_id;
            const actorPermissions = tables.member_permissions.filter(item => item.member_id === actorId && item.granted).map(item => item.permission);
            if (tables.castle_authority_config[0]?.sovereign_member_id !== actorId && !actorPermissions.includes("ADMIN_ORACLE")) {
                throw makeMockError("Oracle administration permission required.", 403);
            }
            const settings = tables.castle_oracle_settings[0];
            if (args.p_enabled !== undefined) settings.enabled = Boolean(args.p_enabled);
            if (args.p_voice_enabled !== undefined) settings.voice_enabled = Boolean(args.p_voice_enabled);
            if (args.p_max_history !== undefined) settings.max_history = Math.max(4, Math.min(30, Number(args.p_max_history) || 12));
            if (args.p_memory_limit !== undefined) settings.memory_limit = Math.max(4, Math.min(40, Number(args.p_memory_limit) || 12));
            if (args.p_maintenance_message !== undefined) settings.maintenance_message = String(args.p_maintenance_message || "").slice(0, 300);
            settings.updated_at = now();
            return { ...settings };
        }

        throw makeMockError("RPC function is not available in the Castle fallback.", 404);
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
                if (!record.id && ["members", "member_sessions", "member_saved_items", "member_collections", "member_collection_items", "member_activity", "castle_chambers", "castle_private_messages", "castle_member_encryption_keys", "castle_audit_log", "rank_challenges", "broadcasts", "visitor_metrics"].includes(cleanPath)) {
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
