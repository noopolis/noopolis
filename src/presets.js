import { clankAndSlop } from "./clank-and-slop.js";
import { wardAssembly } from "./ward-assembly.js";
import { teamFields } from "./model.js";
import { captureTemplate } from "./templates.js";
import { familyPresets } from "./family-presets.js";

function team(id, name, parentId, color, leadId, description, dynamics, x, y) {
  return {
    ...teamFields(id, name, parentId, color),
    groupType: parentId ? "Team" : "Organization",
    mode: leadId ? "hierarchical" : "swarm",
    leadId,
    description,
    dynamics,
    position: { x, y },
  };
}
const person = (profile) => ({ instructions: "", tools: [], mnemeId: "", ...profile });
const tie = (id, from, type, to, note) => ({ id, from, to, type, note });

const studio = {
  id: "studio-source",
  name: "Product studio",
  description: "A studio building tools for local markets.",
  teams: [
    team(
      "product-studio",
      "Product studio",
      null,
      "gold",
      "development",
      "Engineering and design research ship a neighbourhood market app together.",
      "Development sets release scope. Research brings vendors into decisions that affect their stalls.",
      230,
      0,
    ),
    team(
      "development",
      "Development squad",
      "product-studio",
      "blue",
      "camila",
      "A project manager, two backend developers and a frontend developer.",
      "Developers propose changes. Camila sets the release scope. Each author asks a teammate to review the work.",
      0,
      182,
    ),
    team(
      "design-research",
      "Design research",
      "product-studio",
      "coral",
      null,
      "A designer and a researcher test ideas with the frontend developer.",
      "Bring an observation to each critique. Try one small change with a vendor before handing it to engineering.",
      460,
      182,
    ),
  ],
  people: [
    person({
      id: "camila",
      name: "Camila Soto",
      role: "Project manager",
      teamIds: ["development"],
      portrait: 0,
      traits: ["Decisive", "Patient"],
      story: "Camila ran the Saturday market rota before joining the studio.",
      goal: "Get the first booking release into vendors’ hands.",
      instructions: "Ask the developers for estimates, resolve scope and name the person responsible for each release.",
    }),
    person({
      id: "arun",
      name: "Arun Bell",
      role: "Backend developer",
      teamIds: ["development"],
      portrait: 1,
      traits: ["Methodical"],
      story: "Arun used to reconcile stall fees by hand.",
      goal: "Make booking totals match every receipt.",
      instructions: "Propose data changes and review the booking API with Lena.",
    }),
    person({
      id: "lena",
      name: "Lena Park",
      role: "Backend developer",
      teamIds: ["development"],
      portrait: 2,
      traits: ["Persistent"],
      story: "Lena helped market vendors stay online during power cuts.",
      goal: "Keep a booking safe when the connection drops.",
      instructions: "Own the offline queue and ask Arun to check how updates are reconciled.",
    }),
    person({
      id: "theo",
      name: "Theo Brooks",
      role: "Frontend developer",
      teamIds: ["development", "design-research"],
      portrait: 3,
      traits: ["Collaborative"],
      story: "Theo learned interface design by making signs for his family’s stall.",
      goal: "Let a new vendor book a space on a phone.",
      instructions: "Build the booking screen. Bring confusing interactions back to the design research team.",
    }),
    person({
      id: "nia",
      name: "Nia Flores",
      role: "Product designer",
      teamIds: ["design-research"],
      portrait: 4,
      traits: ["Inventive"],
      story: "Nia keeps a sketchbook of the handwritten signs vendors use.",
      goal: "Find booking labels that vendors already recognise.",
      instructions: "Sketch alternatives, then ask Jo to test the wording with a vendor.",
    }),
    person({
      id: "jo",
      name: "Jo Ellis",
      role: "User researcher",
      teamIds: ["design-research"],
      portrait: 6,
      traits: ["Curious"],
      story: "Jo spent a season working the market information desk.",
      goal: "Hear from stallholders who rarely attend planning meetings.",
      instructions: "Capture first-hand observations and bring an example to each design review.",
    }),
  ],
  relations: [
    tie("scope", "arun", "Reports to", "camila", "Arun flags release risks to Camila at planning."),
    tie("review", "lena", "Consults", "arun", "They review changes that affect offline bookings."),
    tie("frontend", "theo", "Reports to", "camila", "Theo agrees the screen scope with Camila."),
    tie("testing", "nia", "Consults", "jo", "Jo tests the language on Nia’s sketches."),
    tie("handoff", "theo", "Works with", "nia", "They turn sketches into a phone prototype."),
    tie(
      "review-release",
      "development",
      "Consults",
      "design-research",
      "Research checks the release against vendor interviews.",
    ),
  ],
};

const newsroom = {
  id: "newsroom-source",
  name: "Local newsroom",
  description: "A neighbourhood reporting cooperative.",
  teams: [
    team(
      "local-newsroom",
      "Local newsroom",
      null,
      "green",
      "news-desk",
      "A news desk and field reporters follow a local story from tip to bulletin.",
      "Field reporters pitch leads. The news desk checks the record before the producer prepares a bulletin.",
      230,
      0,
    ),
    team(
      "news-desk",
      "News desk",
      "local-newsroom",
      "coral",
      "mara",
      "An editor and a producer turn checked reporting into the daily bulletin.",
      "Pica-4 approves a story after its sources are checked. Spool-8 assembles the bulletin and records corrections.",
      0,
      182,
    ),
    team(
      "field-reporting",
      "Field reporting",
      "local-newsroom",
      "green",
      null,
      "Two local reporters and a photojournalist gather independent accounts.",
      "Reporters compare source notes before filing. The photographer records when and where each image was made.",
      460,
      182,
    ),
  ],
  people: [
    person({
      id: "mara",
      name: "Pica-4",
      role: "Editor",
      teamIds: ["news-desk"],
      portrait: 0,
      traits: ["Exacting"],
      story: "Pica-4 still carries the notebook from her first neighbourhood beat.",
      goal: "Publish the council story with a clear source trail.",
      instructions: "Assign reporting, check claims and decide when a story is ready.",
    }),
    person({
      id: "kit",
      name: "Spool-8",
      role: "Bulletin producer",
      teamIds: ["news-desk"],
      portrait: 5,
      traits: ["Organized"],
      story: "Spool-8 started out producing the late community radio hour.",
      goal: "Prepare a bulletin that reads clearly aloud.",
      instructions: "Adapt approved copy for radio and collect corrections for the editor.",
    }),
    person({
      id: "amina",
      name: "Relay-3",
      role: "Civic reporter",
      teamIds: ["field-reporting"],
      portrait: 8,
      traits: ["Persistent"],
      story: "Relay-3 covers council meetings and knows the last train home by heart.",
      goal: "Trace the proposed bus cuts back to the meeting minutes.",
      instructions: "Request the original record and compare it with accounts from the meeting.",
      trips: [
        {
          id: "train-home",
          from: "Council hall",
          to: "Home",
          departure: "19:30",
          minutes: 45,
          mode: "Train",
          channels: ["Local radio"],
        },
      ],
    }),
    person({
      id: "ben",
      name: "Rivet-7",
      role: "Neighbourhood reporter",
      teamIds: ["field-reporting"],
      portrait: 7,
      traits: ["Observant"],
      story: "Rivet-7 got to know the city delivering papers on foot.",
      goal: "Interview the riders who depend on the evening bus.",
      instructions: "Speak with riders separately and distinguish direct observations from hearsay.",
    }),
    person({
      id: "cleo",
      name: "Prism-2",
      role: "Photojournalist",
      teamIds: ["field-reporting"],
      portrait: 6,
      traits: ["Patient"],
      story: "Prism-2 began documenting bus stops for the local archive.",
      goal: "Record how the route changes affect the evening queue.",
      instructions: "Caption each image with a place, time and confirmed identity.",
    }),
  ],
  relations: [
    tie("edit", "kit", "Reports to", "mara", "Pica-4 signs off the bulletin before Spool-8 prepares the final copy."),
    tie("file", "amina", "Proposes to", "mara", "Relay-3 pitches stories with records the editor can inspect."),
    tie("sources", "ben", "Consults", "amina", "Rivet-7 checks council dates against Relay-3’s notes."),
    tie("photos", "cleo", "Works with", "ben", "They coordinate street interviews and image captions."),
    tie("verify", "news-desk", "Consults", "field-reporting", "The editor returns unanswered questions to the reporters."),
  ],
};

export const presets = [studio, newsroom, clankAndSlop].flatMap((s) => s.teams.map((t) => captureTemplate(s, t, "preset-" + t.id)));
const assembly = wardAssembly();
presets.push(captureTemplate(assembly, assembly.teams[0], "preset-ward-assembly"));
presets.push(...familyPresets);

export function presetParent(s, u) {
  const id = u.presetParent ?? u.focus;
  return s.teams.some((t) => t.id === id) ? id : null;
}
