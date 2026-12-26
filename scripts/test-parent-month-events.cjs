const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const originalResolveFilename = Module._resolveFilename;

Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  if (request.startsWith("@/")) {
    return originalResolveFilename.call(this, path.join(root, "src", request.slice(2)), parent, isMain, options);
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

require.extensions[".ts"] = function loadTypeScript(module, filename) {
  const source = require("node:fs").readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};

const { studentScheduleToMonthEvents: calendar } = require("../src/lib/parent-schedule-month-events.ts");

const semester = { id: "fall", startsOn: "2026-10-27", endsOn: "2026-11-03" };
const section = { id: "a", semesterId: "fall", name: "Robotics", teacher: "First", room: "1" };
const other = { ...section, id: "b", teacher: "Second", room: "2" };
const old = { ...other, semesterId: "spring", id: "c" };
const schedule = (classId, label = "Robotics") => ({
  id: "student", name: "Example", b3Tue: [{ tone: "approved", label, classId }],
  b3Thu: [{ tone: "empty", label: "--" }],
});
const first = (row, classes) => calendar(row, classes, semester)["2026-10-27"][0];

for (const classes of [[section, other, old], [old, other, section]]) {
  const current = first(schedule("a", "Previous title"), classes);
  assert.equal(current.classDetails.teacher, "First");
  assert.equal(current.classDetails.room, "1");
  assert.equal(current.title, "Robotics");
  assert.equal(first(schedule("b"), classes).classDetails.room, "2");
  assert.equal(first(schedule("c"), classes).classDetails, undefined);
  assert.equal(first(schedule(undefined), classes).classDetails, undefined);
}
assert.equal(first(schedule(undefined, "2nd: Robotics - Enrichment"), [section,old]).classDetails.id, "a");
assert.equal(first(schedule("missing"), [section]).classDetails, undefined);
const events = calendar(schedule("a"), [section], semester);
assert.deepEqual(Object.keys(events), ["2026-10-27", "2026-11-03"]);
assert.notEqual(events["2026-10-27"][0].id, events["2026-11-03"][0].id);
for (const startsOn of ["2026-02-30", "2026-11-04", "invalid"]) {
  assert.deepEqual(calendar(schedule("a"), [section], { ...semester, startsOn }), {});
}
console.log("Parent calendar identity and date checks passed");
