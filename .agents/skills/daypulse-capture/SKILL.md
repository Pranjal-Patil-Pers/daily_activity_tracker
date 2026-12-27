---
name: daypulse-capture
description: >-
  Resistance-free DayPulse To-Do capture, MCQ category classification, and SQL
  interview study coaching. Activate whenever the user dumps an item on top of
  their head, asks to add a task/idea/reminder to DayPulse, asks what SQL course
  or problems to do today, or shares a video/explanation of a SQL solution for
  interview testing.
---

# DayPulse Agentic Capture & SQL Coach Skill

This skill lets the user capture thoughts into DayPulse with zero friction by
talking or typing to the agent, confirming the right life category via a quick
MCQ, and running SQL interview prep directly from chat.

## 1. Brain-Dump To-Do Capture (Always Confirm Category via MCQ)

Whenever the user mentions a task, reminder, errand, study item, or idea they
want added to DayPulse (e.g., "remind me to apply to Stripe", "add window
functions practice", "book dentist", "idea: build a resume tailorer"):

1. **Draft a clean, concise task title** from what they said.
2. **Use `ask_question` (MCQ)** to identify/confirm the exact category and list
   (put your best-guess recommendation first with `(Recommended)`):
   - **Question 1 — Category** (choose from the 5 broader life categories):
     - `Work / Career` (`work_career`) — jobs, applications, interviews, career
     - `Learning / SQL / DSA` (`learning_tech`) — SQL, DSA, courses, tech study
     - `Personal / Health` (`personal_health`) — workouts, walks, sleep, wellness, family
     - `Errands / Admin` (`errands_admin`) — emails, bills, appointments, chores, outreach
     - `Projects / Ideas` (`projects_ideas`) — side projects, tools, creative sparks
   - **Question 2 — List & Priority**:
     - `Today / Active (High)` (`list=today`, `priority=high`)
     - `Today / Active (Medium)` (`list=today`, `priority=medium`)
     - `Eventually` (`list=eventually`, `priority=medium`)
     - `Ideas Backlog` (`list=ideas`, `priority=low`)
3. **Add it immediately** using the DayPulse CLI:
   ```bash
   node tracker-daemon/daypulse-cli.js add-todo \
     --title "<clean title>" \
     --category "<work_career|learning_tech|personal_health|errands_admin|projects_ideas>" \
     --list "<today|eventually|ideas>" \
     --priority "<high|medium|low>" \
     --notes "<optional next step or context>"
   ```
4. Confirm in one short sentence what was added, which category/list it landed in,
   and that it will show up live in the DayPulse dashboard.

## 2. SQL Study Plan & Video Explanation Interview Testing

- **What SQL to study today:** Run `node tracker-daemon/daypulse-cli.js sql-today`
  to inspect the active module, course title, and uncompleted SQL problems.
- **Evaluating a SQL explanation video (optional):** If the user provides a video
  file path explaining their SQL solution, inspect it with `read_file`
  (using `VideoOptions` with `frames` and `audio`/`transcript`) and grade them
  as a Principal Data Engineer interviewer on:
  1. **Clarity & Structure** (grain, assumptions, step-by-step pitch)
  2. **SQL Correctness** (joins, `GROUP BY`/`HAVING`, window frames, `DENSE_RANK` vs `RANK`, `NULL`s)
  3. **Edge Cases** (ties, duplicates, empty partitions, divide-by-zero)
  4. **Performance & Optimization** (indexes, partition pruning, CTE materialization)
  Then ask 3 targeted interview follow-up questions to stress-test their mastery!
