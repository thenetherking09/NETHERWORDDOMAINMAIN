"use client";

import { useState } from "react";

type Resident = {
  id: string;
  npc_code: string;
  display_name: string;
  role_code: string;
  appearance: Record<string, unknown>;
};

type Dialogue = {
  id: string;
  npc_id: string;
  trigger_code: string;
  dialogue_text: string;
  required_access_class: string | null;
  display_order: number;
};

const ACTIONS = [
  ["GREETING", "Speak"],
  ["FACILITIES", "Ask about this place"],
  ["DIRECTIONS", "Ask for directions"],
  ["ACCESS", "Ask about restricted doors"],
  ["ASSISTANCE", "Request assistance"],
] as const;

const ROLE_HELP: Record<string, string> = {
  MAID: "I can help with the ordinary comforts and arrangements of this chamber.",
  CHAMBER_ATTENDANT: "I attend to this chamber and can explain its facilities and the services available here.",
  HOUSEKEEPER: "I can help you understand the rooms and arrangements maintained along this corridor.",
  GALLERY_ATTENDANT: "I can guide you through the exhibition corridors and explain how the collections are arranged.",
  ARCHIVE_ATTENDANT: "I can help you understand the records kept here. Private entries remain visible only to their owner.",
  GUARD: "I maintain the order of this passage. I can explain the access rules, but I cannot grant authority.",
  GATE_GUARD: "The outer threshold is watched. I can explain entry procedures and direct you to the public reception rooms.",
  SENTRY: "This passage is protected. I can explain the rules of entry, but I cannot override the sovereign seal.",
  GUIDE: "I can help you find the halls and facilities available to your signet.",
  DOOR_ATTENDANT: "I attend the doors of this passage. I can explain which registered routes are available to you.",
};

const ROLE_LABELS: Record<string, string> = {
  MAID: "Household Maid",
  CHAMBER_ATTENDANT: "Chamber Attendant",
  HOUSEKEEPER: "Housekeeper",
  GALLERY_ATTENDANT: "Gallery Attendant",
  ARCHIVE_ATTENDANT: "Archive Attendant",
  GUARD: "Castle Guard",
  GATE_GUARD: "Gate Guard",
  SENTRY: "Sentry",
  GUIDE: "Castle Guide",
  DOOR_ATTENDANT: "Door Attendant",
};

export function ResidentConversation({
  residents,
  dialogues,
  memberTitle,
  accessibleDestinations,
}: {
  residents: Resident[];
  dialogues: Dialogue[];
  memberTitle: string;
  accessibleDestinations: string[];
}) {
  const [activeResident, setActiveResident] = useState(residents[0]?.id ?? "");
  const [response, setResponse] = useState("");
  const [activeAction, setActiveAction] = useState("");

  if (!residents.length) return null;

  const resident = residents.find((item) => item.id === activeResident) ?? residents[0];

  function speak(trigger: string) {
    setActiveAction(trigger);
    const options = dialogues
      .filter((item) => item.npc_id === resident.id && item.trigger_code === trigger)
      .sort((a, b) => a.display_order - b.display_order);
    const stored = options[0]?.dialogue_text;

    if (stored) {
      setResponse(stored);
      return;
    }

    if (trigger === "DIRECTIONS") {
      setResponse(
        accessibleDestinations.length
          ? "From here, your signet may proceed to: " + accessibleDestinations.join(", ") + ". I will not direct you through a door your current access cannot open."
          : "There are no adjoining registered destinations available from this room. The Castle Directory can show your other authorized routes.",
      );
      return;
    }

    if (trigger === "ACCESS") {
      setResponse("Every restricted door answers to its own access policy. Rank, title, chamber ownership and administrative permission are separate. I cannot grant access or alter a member's authority.");
      return;
    }

    if (trigger === "FACILITIES") {
      setResponse(ROLE_HELP[resident.role_code] ?? "I can explain the facilities and registered routes of this part of the castle.");
      return;
    }

    if (trigger === "ASSISTANCE") {
      setResponse("Tell me which facility or registered room you need help understanding. I can guide you, but sensitive account and authority changes must be handled through the proper secure chamber.");
      return;
    }

    setResponse("A respectful greeting to you, " + memberTitle + ". I am " + resident.display_name + ". How may I assist during your passage through the castle?");
  }

  return (
    <section className="resident-panel" aria-labelledby="resident-title">
      <div className="resident-panel-heading">
        <div>
          <p className="eyebrow">CASTLE RESIDENTS · HOUSEHOLD AND GUARD</p>
          <h2 id="resident-title">Those Who Attend the Castle</h2>
        </div>
        <span className="directory-count">{residents.length} ON DUTY</span>
      </div>

      <div className="resident-layout">
        <div className="resident-list" role="group" aria-label="Residents present">
          {residents.map((item) => (
            <button
              type="button"
              className={item.id === resident.id ? "resident-choice resident-choice-active" : "resident-choice"}
              key={item.id}
              onClick={() => {
                setActiveResident(item.id);
                setResponse("");
                setActiveAction("");
              }}
            >
              <span className="resident-seal" aria-hidden="true">{item.display_name.slice(0, 1)}</span>
              <span>
                <strong>{item.display_name}</strong>
                <small>{ROLE_LABELS[item.role_code] ?? "Castle Resident"}</small>
              </span>
            </button>
          ))}
        </div>

        <div className="resident-conversation">
          <div className="resident-identity">
            <span className="resident-role">{ROLE_LABELS[resident.role_code] ?? "Castle Resident"}</span>
            <h3>{resident.display_name}</h3>
            <p>{ROLE_HELP[resident.role_code] ?? "A resident of the castle, ready to assist."}</p>
          </div>
          <div className="resident-actions">
            {ACTIONS.map(([trigger, label]) => (
              <button
                type="button"
                key={trigger}
                className={activeAction === trigger ? "resident-action resident-action-active" : "resident-action"}
                onClick={() => speak(trigger)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="resident-response" aria-live="polite" aria-atomic="true">
            {response || "The resident waits for your words."}
          </div>
        </div>
      </div>
    </section>
  );
}
