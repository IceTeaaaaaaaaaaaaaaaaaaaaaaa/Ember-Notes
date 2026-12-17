// Built-in note templates, plus the board presets. Pure data, shared by the app and the main process.
// A vault can add or override templates with notes in its Templates/ folder (same as Obsidian).

export const TEMPLATES_DIR = "Templates";

export interface TemplateDef {
  id: string;
  name: string;
  category: "Everyday" | "School" | "Work" | "Game dev" | "Home & life";
  description: string;
  /** lucide icon name, mapped in the renderer */
  icon: string;
  /** default note title; {{date}} etc. are filled in */
  title?: string;
  /** folder new notes go in */
  folder?: string;
  body: string;
}

export interface BoardPreset {
  id: string;
  name: string;
  description: string;
  columns: string[];
  /** card kind: new cards get this template's properties and sections */
  cards?: "bug" | "task" | "content";
}

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Fills {{date}}, {{time}}, {{title}}, {{weekday}}, {{longdate}}, {{tomorrow}}, {{year}}, {{week}}. */
export function fillTemplate(text: string, vars: { title?: string; date?: Date } = {}): string {
  const d = vars.date ?? new Date();
  const tomorrow = new Date(d);
  tomorrow.setDate(d.getDate() + 1);
  const jan1 = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7);
  const map: Record<string, string> = {
    date: isoDate(d),
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    title: vars.title ?? "",
    weekday: d.toLocaleDateString(undefined, { weekday: "long" }),
    longdate: d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    tomorrow: isoDate(tomorrow),
    year: String(d.getFullYear()),
    week: String(week),
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => map[k.toLowerCase()] ?? m);
}

export const BUILTIN_TEMPLATES: TemplateDef[] = [
  {
    id: "daily",
    name: "Daily note",
    category: "Everyday",
    description: "Today's plan, tasks and notes. Used by Today's note.",
    icon: "CalendarDays",
    title: "{{date}}",
    folder: "Daily",
    body: `*{{longdate}}*

## Today

- [ ]

## Notes

`,
  },
  {
    id: "meeting",
    name: "Meeting",
    category: "Work",
    description: "Attendees, agenda, decisions and action items.",
    icon: "Users",
    title: "Meeting {{date}}",
    body: `**Date:** {{date}} {{time}}
**Attendees:**

## Agenda

1.

## Notes

## Decisions

-

## Action items

- [ ]
`,
  },
  {
    id: "project",
    name: "Project",
    category: "Work",
    description: "Goal, milestones, tasks and links for a project.",
    icon: "Rocket",
    body: `## Goal

What does done look like?

## Why

## Milestones

| Milestone | Due | Status |
| --- | --- | --- |
|  |  |  |

## Tasks

- [ ]

## Resources

-
`,
  },
  {
    id: "weekly",
    name: "Weekly review",
    category: "Everyday",
    description: "What went well, what didn't, next week's focus.",
    icon: "CalendarRange",
    title: "Week {{week}} {{year}}",
    body: `## What went well

-

## What didn't

-

## Next week's top 3

1.
2.
3.

## Notes
`,
  },
  {
    id: "journal",
    name: "Journal",
    category: "Everyday",
    description: "A short reflection: mood, gratitude, thoughts.",
    icon: "NotebookPen",
    title: "Journal {{date}}",
    body: `*{{longdate}}*

**Mood:**

## Grateful for

-

## On my mind

`,
  },
  {
    id: "book",
    name: "Book notes",
    category: "Everyday",
    description: "Summary, key ideas and quotes from a book.",
    icon: "BookOpen",
    body: `**Author:**
**Started:** {{date}}
**Rating:** ☆☆☆☆☆

## In one sentence

## Key ideas

-

## Quotes

>

## What I'll do differently
`,
  },
  {
    id: "homework",
    name: "Homework",
    category: "School",
    description: "Subject, due date, the task, steps and questions to ask.",
    icon: "GraduationCap",
    title: "Homework {{date}}",
    body: `**Subject:**
**Due:** 📅 {{tomorrow}}

## Assignment

What exactly do I have to hand in?

## Steps

- [ ] Read the instructions
- [ ]
- [ ] Check my work

## Questions for the teacher

-

## Notes
`,
  },
  {
    id: "class",
    name: "Class notes",
    category: "School",
    description: "Cornell-style notes: notes, key terms and a summary.",
    icon: "School",
    title: "Class {{date}}",
    body: `**Subject:**
**Topic:**
**Date:** {{date}}

## Notes

-

## Key terms

| Term | Meaning |
| --- | --- |
|  |  |

## Questions

-

## Summary (in my own words)

`,
  },
  {
    id: "exam",
    name: "Exam prep",
    category: "School",
    description: "Topics to cover, a study plan and practice questions.",
    icon: "ClipboardCheck",
    body: `**Exam date:** 📅
**Subject:**

## Topics

- [ ]
- [ ]

## Study plan

| Day | What I'll study |
| --- | --- |
|  |  |

## Practice questions

1.

## Things I keep forgetting

-
`,
  },
  {
    id: "gdd",
    name: "Game design doc",
    category: "Game dev",
    description: "Pitch, core loop, progression, monetization and art direction.",
    icon: "Gamepad2",
    body: `## Pitch

One sentence: what is the game and why is it fun?

## Core loop

1. Player does…
2. Which earns…
3. Which unlocks…

## Target players

## Controls

| Action | PC | Mobile | Console |
| --- | --- | --- | --- |
| Move | WASD | Thumbstick | Left stick |

## Progression

-

## Monetization

| Item | Type | Price (Robux) | Why players buy it |
| --- | --- | --- | --- |
|  | Game pass |  |  |
|  | Developer product |  |  |

## Art direction

Palette, references, mood.

## Milestones

- [ ] Prototype
- [ ] Playtest
- [ ] Launch
`,
  },
  {
    id: "level",
    name: "Level / map design",
    category: "Game dev",
    description: "Goal, layout, encounters and playtest notes for one level.",
    icon: "Map",
    body: `## Goal of this level

What should the player learn or feel?

## Layout sketch

Type /sketch to draw the map.

## Beats

1. Start:
2. Challenge:
3. Reward:

## Checkpoints & spawns

-

## Playtest notes

- [ ]
`,
  },
  {
    id: "updatelog",
    name: "Update log",
    category: "Game dev",
    description: "Player-facing patch notes: new, changed, fixed.",
    icon: "Megaphone",
    title: "Update {{date}}",
    body: `# Update {{date}}

## ✨ New

-

## 🔧 Changed

-

## 🐛 Fixed

-

## 💬 Thanks

Thanks for playing!
`,
  },
  {
    id: "bug",
    name: "Bug report",
    category: "Game dev",
    description: "Steps to reproduce, expected vs actual, priority.",
    icon: "Bug",
    body: `**Priority:** Medium
**Place:**
**Platform:** PC / Mobile / Console

## Steps to reproduce

1.

## Expected

## Actual

## Notes / screenshots
`,
  },
  {
    id: "recipe",
    name: "Recipe",
    category: "Home & life",
    description: "Ingredients, steps, time and servings.",
    icon: "ChefHat",
    body: `**Serves:** 4
**Prep:** 15 min · **Cook:** 30 min

## Ingredients

- [ ]
- [ ]

## Steps

1.

## Notes

`,
  },
  {
    id: "trip",
    name: "Trip plan",
    category: "Home & life",
    description: "Dates, bookings, packing list and itinerary.",
    icon: "Plane",
    body: `**Dates:**
**Where:**

## Bookings

| What | Confirmation | When |
| --- | --- | --- |
|  |  |  |

## Packing list

- [ ] Passport / ID
- [ ] Chargers
- [ ]

## Itinerary

### Day 1

-
`,
  },
  {
    id: "workout",
    name: "Workout",
    category: "Home & life",
    description: "Exercises, sets and reps, and how it felt.",
    icon: "Dumbbell",
    title: "Workout {{date}}",
    body: `| Exercise | Sets | Reps | Weight |
| --- | --- | --- | --- |
|  |  |  |  |

**How it felt:**
`,
  },
  {
    id: "shopping",
    name: "Shopping list",
    category: "Home & life",
    description: "A checklist grouped by aisle.",
    icon: "ShoppingCart",
    title: "Shopping {{date}}",
    body: `## Fresh

- [ ]

## Pantry

- [ ]

## Other

- [ ]
`,
  },
];

export const BOARD_PRESETS: BoardPreset[] = [
  { id: "blank", name: "Blank board", description: "Ideas, Doing, Done.", columns: ["Ideas", "Doing", "Done"] },
  {
    id: "bugs",
    name: "Bug & feature tracker",
    description: "Bugs, To do, Doing, Testing, Live. Cards have priority, place and steps to reproduce.",
    columns: ["Bugs", "To do", "Doing", "Testing", "Live"],
    cards: "bug",
  },
  { id: "roadmap", name: "Game roadmap", description: "Backlog, Next update, In progress, Shipped.", columns: ["Backlog", "Next update", "In progress", "Shipped"], cards: "task" },
  { id: "week", name: "Weekly planner", description: "One list per weekday.", columns: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Weekend"], cards: "task" },
  { id: "school", name: "School assignments", description: "To do, Working on it, Handed in.", columns: ["To do", "Working on it", "Handed in"], cards: "task" },
  { id: "content", name: "Content calendar", description: "Ideas, Writing, Scheduled, Published.", columns: ["Ideas", "Writing", "Scheduled", "Published"], cards: "content" },
];

/** Properties and sections a new card on a board of this kind starts with. */
export function cardStarter(kind: BoardPreset["cards"]): { props: Record<string, unknown>; body: string } {
  if (kind === "bug")
    return {
      props: { type: "Bug", priority: "Medium", place: "" },
      body: "## Steps to reproduce\n\n1. \n\n## Expected\n\n## Actual\n",
    };
  if (kind === "task") return { props: { priority: "Medium" }, body: "- [ ] \n" };
  if (kind === "content") return { props: { due: "" }, body: "## Outline\n\n- \n" };
  return { props: {}, body: "" };
}
