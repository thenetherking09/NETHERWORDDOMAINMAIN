import { loginAdmin, logoutAdmin, requireAdmin, clearCookie, isPreviewAdminMode } from "../../_lib/admin-auth.js";
import { json, methodNotAllowed, cleanString } from "../../_lib/supabase.js";

export default async function handler(req, res) {
    try {
        if (req.method === "POST") {
            const previewEnter = Boolean(req.body?.previewEnter);
            const code = cleanString(req.body?.code, 200);
            if (!code && !(previewEnter && isPreviewAdminMode())) {
                return json(res, 400, { success: false, error: "Missing admin code." });
            }

            const session = await loginAdmin(code, req, { previewEnter });
            if (!session) return json(res, 401, { success: false, error: "The Emperor rejects this incantation." });

            return json(res, 200, { success: true, previewMode: isPreviewAdminMode() }, { "Set-Cookie": session.cookie });
        }

        if (req.method === "GET") {
            const session = await requireAdmin(req, res, { silent: true });
            if (!session) {
                return json(res, 200, {
                    authenticated: false,
                    previewMode: isPreviewAdminMode()
                });
            }
            return json(res, 200, { authenticated: true, expiresAt: session.expires_at, previewMode: isPreviewAdminMode() });
        }

        if (req.method === "DELETE") {
            await logoutAdmin(req);
            return json(res, 200, { success: true }, { "Set-Cookie": clearCookie(req) });
        }

        return methodNotAllowed(res, ["GET", "POST", "DELETE"]);
    } catch (error) {
        console.error("Admin auth error:", error);
        const status = Number(error.status) === 429 ? 429 : (Number(error.status) === 503 ? 503 : 500);
        return json(res, status, {
            success: false,
            error: (status === 429 || status === 503) ? error.message : "Authentication service unavailable."
        }, status === 429 ? { "Retry-After": "600" } : {});
    }
}
