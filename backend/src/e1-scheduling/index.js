// E1: Trip Scheduling and Route Optimization Engine (owner: Siddalingesh Halyal)
//
// The engine's only public entry. Pure algorithms on an in-memory snapshot:
// E1 never talks to the database. E2 gives it a snapshot, E1 returns only
// the changes, E3 locks and E2 commits them (handbook 4.12, 4.20).
//   solve(event, snapshot)                handbook 4.19 solve(), pure
//   createSolver({ getTrip, getSnapshot }) async solve(event) for E3
// Algorithms (handbook 4.18):
//   detectConflicts / validateSchedule    hash map + interval overlap
//   replaceBus, candidatesFor             filter + min-heap + greedy (flowchart 1)
//   propagateDelay                        dependency graph + BFS (flowchart 2)
//   allocatePlatforms                     conflict graph colouring

export { solve, createSolver } from './solve.js';
export { Timetable, overlaps, PLATFORM_OCCUPY_MIN } from './timetable.js';
export { detectConflicts, validateSchedule } from './conflicts.js';
export { replaceBus, candidatesFor, disruptionCost, earliestFreeStart, SMALL_BUS_PENALTY } from './replacement.js';
export { propagateDelay, buildDependents } from './delay-propagation.js';
export { allocatePlatforms, buildConflictGraph } from './platform-colouring.js';
export { MinHeap } from './min-heap.js';
