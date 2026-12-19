import { getAssignableTitles } from "/lib/realm-rules.mjs";
document.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("imperial-authority-panel");
  if (!root) return;
  const status = root.querySelector("[data-authority-status]");
  const body = root.querySelector("[data-authority-body]");
  const setStatus = (message, error = false) => {
    status.textContent = message;
    status.dataset.state = error ? "error" : "ok";
  };
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  async function request(method = "GET", payload) {
    const response = await fetch("/api/castle-authority", {
      method, credentials: "same-origin", cache: "no-store",
      headers: payload ? { "Content-Type": "application/json" } : {},
      body: payload ? JSON.stringify(payload) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) throw new Error(data.error || "Authority registry unavailable.");
    return data;
  }
  function field(labelText, control) {
    const label = el("label", labelText, "imperial-field");
    label.append(control);
    return label;
  }
  function select(items, valueKey, labelKey) {
    const node = document.createElement("select");
    items.forEach(item => {
      const option = document.createElement("option");
      option.value = typeof item === "string" ? item : item[valueKey];
      option.textContent = typeof item === "string" ? item : item[labelKey];
      node.append(option);
    });
    return node;
  }
  function actionButton(label, handler) {
    const button = el("button", label, "interactive");
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }
  async function load() {
    setStatus("CONSULTING THE SOVEREIGN REGISTRY…");
    try {
      const data = await request();
      body.replaceChildren();
      const authority = data.authority || {};
      const permissions = new Set(authority.permissions || []);
      const isSovereign = Boolean(authority.isSovereign);
      const canUsers = isSovereign || permissions.has("ADMIN_USERS");
      const canChambers = isSovereign || permissions.has("ADMIN_CHAMBERS");
      const canSystem = isSovereign || permissions.has("ADMIN_SYSTEM");
      const heading = el("p", isSovereign
        ? "SOVEREIGN SIGNET VERIFIED · NETHERWORLD DOMAIN EMPEROR"
        : "DELEGATED CASTLE AUTHORITY · PERMISSION-BOUND");
      body.append(heading);
      const signetLine = el("p", "AUTHENTICATED SIGNET · " + (authority.signet || "UNAVAILABLE"));
      signetLine.className = "imperial-signet-identity";
      body.append(signetLine);
      const memberOptions = (data.members || []).map(member => ({
        id: member.id,
        signet: member.display_name,
        rank: member.profile?.rank || "Commoner",
        titleCode: member.profile?.title_code || "",
        label: (member.display_name || member.display_name || member.id) + " · " + (member.profile?.title || member.profile?.rank || "Commoner")
      }));
      if (canUsers && memberOptions.length) {
        const memberSelect = select(memberOptions, "id", "label");
        const rankSelect = select(data.ranks || [], "", "");
        const titleSelect = select([], "title_code", "display_title");
        const refreshTitles = () => {
          const matching = getAssignableTitles(data.titles || [], rankSelect.value);
          titleSelect.replaceChildren();
          matching.forEach(item => {
            const option = document.createElement("option");
            option.value = item.title_code;
            option.textContent = item.display_title + " · " + item.title_gender;
            titleSelect.append(option);
          });
          titleSelect.disabled = matching.length === 0;
        };
        rankSelect.addEventListener("change", refreshTitles);
        const syncRankTitle = () => {
          const member = memberOptions.find(item => item.id === memberSelect.value);
          if (member) {
            rankSelect.value = member.rank;
            refreshTitles();
            if (member.titleCode) titleSelect.value = member.titleCode;
          }
        };
        memberSelect.addEventListener("change", syncRankTitle);
        syncRankTitle();
        memberSelect.addEventListener("change", () => {
          const member = selectedMember();
          rankBox.querySelector("[data-current-member]")?.remove();
          if (member) rankBox.append(el("p", "Selected Signet: " + (member.display_name || member.id), "imperial-current-member"));
        });
        const reason = document.createElement("textarea");
        reason.placeholder = "Reason recorded in the Imperial decree ledger";
        reason.maxLength = 1000;
        const rankBox = el("div", undefined, "imperial-authority-card");
        rankBox.append(el("h3", "Royal Registry · Rank and title"));
        rankBox.append(field("Member", memberSelect), field("Rank", rankSelect), field("Matching title", titleSelect), field("Decree reason", reason));
        if (isSovereign) rankBox.append(actionButton("SEAL RANK DECREE", async () => {
          try {
            await request("POST", { action:"assign_rank", memberId:memberSelect.value, rank:rankSelect.value, titleCode:titleSelect.value, reason:reason.value });
            setStatus("RANK DECREE SEALED."); await load();
          } catch(error) { setStatus(error.message, true); }
        }));
        else rankBox.append(el("p", "Only the Emperor may grant or change noble rank and title."));
        body.append(rankBox);
      }
      if (canUsers && memberOptions.length) {
        const renameCard = el("section", undefined, "imperial-authority-card");
        const renameMember = select(memberOptions, "id", "label");
        const displayName = document.createElement("input");
        displayName.maxLength = 60;
        displayName.placeholder = "New public display name";
        const reason = document.createElement("textarea");
        reason.maxLength = 1000;
        reason.placeholder = "Reason for registry correction";
        renameCard.append(el("h3", "Royal Registry · Public display identity"), field("Member Signet", renameMember), field("Display name", displayName), field("Audit reason", reason));
        renameCard.append(actionButton("UPDATE DISPLAY NAME", async () => {
          try {
            if (!displayName.value.trim()) throw new Error("Enter a display name.");
            await request("POST", {action:"update_member_name",memberId:renameMember.value,displayName:displayName.value.trim(),reason:reason.value});
            setStatus("DISPLAY IDENTITY UPDATED.");
            await load();
          } catch(error) { setStatus(error.message, true); }
        }));
        body.append(renameCard);
      }
      if (isSovereign && memberOptions.length) {
        const memberSelect = select(memberOptions, "id", "label");
        const permissionChecks = el("div", undefined, "imperial-permission-grid");
        const selectedMember = () => memberOptions.find(member => member.id === memberSelect.value);
        const syncMemberPermissions = () => {
          const granted = new Set((data.memberPermissions || []).filter(row => row.member_id === memberSelect.value).map(row => row.permission));
          permissionChecks.querySelectorAll("input[type=checkbox]").forEach(input => { input.checked = granted.has(input.value); });
        };
        (data.permissionCatalog || []).forEach(item => {
          const label = el("label", item.description || item.permission_code);
          const input = document.createElement("input");
          input.type = "checkbox"; input.value = item.permission_code;
          label.prepend(input); permissionChecks.append(label);
        });
        memberSelect.addEventListener("change", syncMemberPermissions);
        syncMemberPermissions();
        const reason = document.createElement("textarea"); reason.placeholder = "Reason for permission change"; reason.maxLength = 1000;
        const card = el("section", undefined, "imperial-authority-card");
        card.append(el("h3", "Signet Privileges · Granular permissions"), field("Member", memberSelect), permissionChecks, field("Audit reason", reason));
        card.append(actionButton("SEAL PERMISSION CHANGES", async () => {
          try {
            const selected = [...permissionChecks.querySelectorAll("input:checked")].map(input => input.value);
            await request("POST", { action:"set_permissions", memberId:memberSelect.value, permissions:selected, reason:reason.value });
            setStatus("PERMISSION DECREE SEALED."); await load();
          } catch(error) { setStatus(error.message, true); }
        }));
        body.append(card);
      }
      if (canChambers && (data.chambers || []).length) {
        const chamberSelect = select(data.chambers.map(ch => ({id:ch.id,label:ch.display_name+" · "+ch.visibility_state})), "id", "label");
        const visibility = select(["PUBLIC","DISCOVERABLE_LOCKED"], "", "");
        const card = el("section", undefined, "imperial-authority-card");
        card.append(el("h3", "Chamber doors · Visibility policy"), field("Chamber", chamberSelect), field("Visibility", visibility));
        card.append(actionButton("UPDATE CHAMBER VISIBILITY", async () => {
          try {
            await request("POST", {action:"set_chamber_visibility", chamberId:chamberSelect.value, visibility:visibility.value});
            setStatus("CHAMBER POLICY UPDATED."); await load();
          } catch(error) { setStatus(error.message, true); }
        }));
        body.append(card);
      }
      if (isSovereign) {
        const mode = select(["OFF","EMPEROR_ONLY","APPROVAL_REQUIRED","AUTOMATIC"], "", "");
        if (data.config?.rank_challenge_mode) mode.value = data.config.rank_challenge_mode;
        const card = el("section", undefined, "imperial-authority-card");
        card.append(el("h3", "Rank challenge protocol"), field("Challenge mode", mode));
        card.append(actionButton("SAVE CHALLENGE POLICY", async () => {
          try { await request("POST", {action:"set_challenge_mode", mode:mode.value}); setStatus("CHALLENGE POLICY UPDATED."); }
          catch(error) { setStatus(error.message, true); }
        }));
        body.append(card);
        const capacityCard = el("section", undefined, "imperial-authority-card");
        capacityCard.append(el("h3", "Noble capacity ledger"));
        (data.capacity || []).forEach(row => {
          const input = document.createElement("input");
          input.type = "number"; input.min = "0"; input.value = row.capacity ?? ""; input.placeholder = "Unlimited";
          const enabled = document.createElement("input"); enabled.type = "checkbox"; enabled.checked = row.enabled !== false;
          const line = el("div", undefined, "imperial-capacity-row");
          line.append(el("strong", row.rank_code + " · " + row.title_gender), input, enabled);
          input.addEventListener("change", () => { line.dataset.capacity = input.value; });
          enabled.addEventListener("change", () => { line.dataset.enabled = String(enabled.checked); });
          line._save = async () => request("POST", {action:"set_rank_capacity", rank:row.rank_code, gender:row.title_gender, capacity:input.value === "" ? null : Number(input.value), enabled:enabled.checked});
          capacityCard.append(line);
        });
        capacityCard.append(actionButton("SAVE CAPACITY LEDGER", async () => {
          try { for (const line of capacityCard.querySelectorAll(".imperial-capacity-row")) await line._save(); setStatus("CAPACITY LEDGER UPDATED."); }
          catch(error) { setStatus(error.message, true); }
        }));
        body.append(capacityCard);
      }
      if (isSovereign && (data.challenges || []).length) {
        const challengeCard = el("section", undefined, "imperial-authority-card");
        challengeCard.append(el("h3", "Rank challenge petitions"));
        data.challenges.forEach(challenge => {
          const row = el("div", undefined, "imperial-challenge-row");
          row.append(el("p", challenge.target_rank + " · " + challenge.reason));
          row.append(el("small", "Petition " + challenge.id + " · " + new Date(challenge.created_at).toLocaleString()));
          const decide = async approve => {
            try {
              await request("POST", {action:"review_rank_challenge",challengeId:challenge.id,approve,reason:approve ? "Approved by the Emperor" : "Declined by the Emperor"});
              setStatus(approve ? "RANK PETITION APPROVED." : "RANK PETITION DECLINED.");
              await load();
            } catch(error) { setStatus(error.message, true); }
          };
          row.append(actionButton("APPROVE", () => decide(true)), actionButton("DECLINE", () => decide(false)));
          challengeCard.append(row);
        });
        body.append(challengeCard);
      }
      if (canSystem && data.auditLogs?.length) {
        const audit = el("section", undefined, "imperial-authority-card");
        audit.append(el("h3", "Imperial audit ledger"));
        data.auditLogs.slice(0, 30).forEach(row => audit.append(el("p", new Date(row.created_at).toLocaleString()+" · "+row.action+" · "+(row.reason || "No reason recorded"))));
        body.append(audit);
      }
      setStatus("AUTHORITY DATA LOADED · SERVER-SIDE PERMISSIONS ENFORCED.");
    } catch(error) {
      body.replaceChildren(el("p", error.message, "imperial-authority-error"));
      setStatus(error.message, true);
    }
  }
  load();
});
