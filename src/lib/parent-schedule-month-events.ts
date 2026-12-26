import type { SchoolClassRow, SemesterRow, StudentScheduleRow } from "@/lib/data/types";
import type { CalendarEvent } from "@/lib/dashboard/schedule-calendar-shared";
import {
  CATALOG_SLOT_META,
  PARENT_SCHEDULE_SLOT_DISPLAY_ORDER,
  SLOT_START_TIME,
  SLOT_TO_WEEKDAY,
  eventTypeFromBadgeTone,
  catalogSlotIdFromScheduleSlot,
  scheduleBadgeStatusLabel,
  type ParentScheduleSlotKey,
} from "@/lib/schedule-slots";

// Semester boundaries are New York school dates, not instants. Use UTC only
// for calendar arithmetic so the viewer's timezone cannot shift the date key.
function schoolDate(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(raw + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return null;
  return date;
}

function addEvent(target: Record<string, CalendarEvent[]>, key: string, event: CalendarEvent) {
  target[key] = [...(target[key] ?? []), event];
}

function cleanClassName(label: string): string {
  return label
    .replace(/^Rejected 2nd:\s*/i, "")
    .replace(/^Rejected:\s*/i, "")
    .replace(/^2nd:\s*/i, "")
    .replace(/\s+-\s+(Core|Enrichment)$/i, "")
    .trim();
}

function classLookup(classes: SchoolClassRow[], semesterId: string) {
  const byId = new Map<string, SchoolClassRow>();
  const byName = new Map<string, SchoolClassRow | undefined>();
  for (const row of classes) {
    if (row.semesterId !== semesterId) continue;
    byId.set(row.id, row);
    const name = cleanClassName(row.name).toLowerCase();
    // Older badges have no ID. Only a unique title can identify their section.
    byName.set(name, byName.has(name) ? undefined : row);
  }
  return (classId: string | undefined, name: string) =>
    classId ? byId.get(classId) : byName.get(name.toLowerCase());
}

function slotLabel(slot: ParentScheduleSlotKey): string {
  const catalogSlot = catalogSlotIdFromScheduleSlot(slot);
  if (catalogSlot) return CATALOG_SLOT_META[catalogSlot].label;
  if (slot.startsWith("b1")) return "Block 1";
  if (slot.startsWith("b2")) return "Block 2";
  return slot;
}

export function studentScheduleToMonthEvents(
  row: StudentScheduleRow | null,
  classes: SchoolClassRow[] = [],
  semester?: SemesterRow | null,
): Record<string, CalendarEvent[]> {
  if (!row || !semester) return {};
  const start = schoolDate(semester.startsOn);
  const end = schoolDate(semester.endsOn);
  if (!start || !end || start > end) return {};
  const events: Record<string, CalendarEvent[]> = {};
  const resolveClass = classLookup(classes, semester.id);
  for (const [slot, weekdays] of Object.entries(SLOT_TO_WEEKDAY) as [ParentScheduleSlotKey, number[]][]) {
    const displaySlot = slotLabel(slot);
    const lessons = (row[slot] ?? [])
      .filter((badge) => badge.tone !== "empty" && badge.label !== "--")
      .map((badge, index) => {
        const name = cleanClassName(badge.label);
        const details = resolveClass(badge.classId, name);
        return {
          time: SLOT_START_TIME[slot],
          title: details ? cleanClassName(details.name) : name || badge.label,
          type: eventTypeFromBadgeTone(badge.tone),
          description: `${displaySlot} · ${SLOT_START_TIME[slot]} · ${row.name}`,
          sortOrder: PARENT_SCHEDULE_SLOT_DISPLAY_ORDER[slot] + index,
          classDetails: details,
          statusLabel: scheduleBadgeStatusLabel(badge, "calendar"),
          scheduleSlotLabel: displaySlot,
        };
      });
    if (!lessons.length) continue;
    for (const day = new Date(start); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
      if (!weekdays.includes(day.getUTCDay())) continue;
      const key = day.toISOString().slice(0, 10);
      lessons.forEach((lesson, index) => {
        addEvent(events, key, { ...lesson, id: `${row.id}-${slot}-${key}-${index}` });
      });
    }
  }
  return events;
}
