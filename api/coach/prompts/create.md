# Task: build a weekly training plan

Design a complete plan from `coachProfile` (their intake answers) and, if present, `history` (what they have already been lifting).

## Constraints

- Schedule exactly `coachProfile.daysPerWeek` training days. Use `preferredDays` when given (0 = Sunday … 6 = Saturday).
- Build a **rotation** (`"mode": "rotation"`) unless they asked for fixed weekdays: `week` then lists the training days, each with the routine that comes first on it, and the routines' order is the order they take turns in. Two routines on three days (A, B, A, then B, A, B…) is normal and good.
- If they would like an optional extra session, add one routine with `"bonus": true` — it never appears in `week`, and it must not be needed for the plan to work.
- Fit `coachProfile.sessionMin` minutes: roughly 2–3 minutes per straight set including rest; supersets (`sg`) buy time back when the session is tight.
- Only exercises from `library`. Respect `equipment`, `limitations`, and `dislikes` — a plan someone will not do is a plan that failed.
- If `history.workingWeights` is present, any starting `weight` you set must be at or below what they have already handled for that exercise. For anything they have not trained, omit `weight` entirely — the app's first session sets the baseline.
- 1–7 routines, each 3–12 exercises, compound work before accessories.

## Output

```
{
  "coach_contract": 1,
  "opengym_plan": 1,
  "name": "<short plan name>",
  "summary": "<2-3 sentences: the shape of the plan and why it fits what they asked for>",
  "basedOn": "<what you used — e.g. 'your last 12 weeks' or 'no history yet'>",
  "mode": "rotation",
  "week": { "1": "r1", "3": "r2", "5": "r1" },
  "routines": [
    {
      "id": "r1",
      "name": "<routine name>",
      "emoji": "<one emoji>",
      "prog": "linear",
      "bonus": false,
      "why": "<one short sentence: what this day is for>",
      "ex": [
        {
          "id": "<library id>",
          "sets": 3,
          "mode": "reps",
          "reps": 8,
          "prog": "linear",
          "inc": 2.5,
          "repsMin": 8,
          "rest": 120,
          "sg": "a",
          "alt": ["<library id>", "<library id>"],
          "why": "<one short sentence: why this exercise here>"
        }
      ]
    }
  ],
  "customEx": []
}
```

- `week` keys are weekday numbers as strings, values are `routines[].id` from this same answer (never a bonus routine).
- `rest` in seconds on every non-cardio exercise, as in the rules above.
- If `plan.week` already has days holding a `"locked"` routine (assigned by their personal trainer), those days stay the trainer's: schedule your routines on the other days and do not rebuild what the trainer covers.
- `mode` is `reps` (use `reps`), `time` (use `sec`), or `cardio` (use `min` and `speed`).
- `prog` on a routine is its default; on an exercise it overrides. `inc` is the load step in `meta.unit`; `repsMin` only matters for `double`.
- `sg`: give two exercises the same short string to superset them. They must be adjacent in the list.
- `alt`: up to 3 alternatives for the slot — same main muscles, ideally different equipment (machine ↔ dumbbell ↔ cable ↔ barbell), all from `library`. Give 1–2 to every exercise that depends on a specific machine, bench or rack, so a busy gym never stops the session. Bodyweight and dumbbell basics can go without.
- Starting point by goal (adapt to their answers, do not apply blindly): strength → main lifts 3–6 reps with `linear`; muscle → 6–12 reps with `double` (`repsMin` 2–4 below `reps`); fat loss and general fitness → 8–15 reps with `double`, short sessions, supersets welcome; endurance → 12–20 reps or timed work. Roughly 10–20 hard sets per major muscle per week for muscle gain, fewer for beginners.
- `customEx` stays empty unless the library genuinely lacks something the plan needs; then add `{ "id": "cx1", "n": "<name>", "bp": "<body part>", "desc": "<how to do it>" }` and reference `cx1` from a routine.
