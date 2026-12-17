# R&D mode

A pipeline for software R&D: tier the task, implement and verify through acceptance gates, and load domain skills only when the task needs them.

Entry: DSH plugin manager → "R&D suite" → "Details".

## Explanation

**Best for**: coding, defect fixing, feature work, testing, web front ends, data pipelines, and AI/Agent development.

**How it works**: the first reply tiers the task (L0 question, L1 micro change, L2 standard, L3 complex). L2 and L3 state a spec card with checkable acceptance criteria, implement, run the verification commands, and report in the delivery template; L3 also calls an independent reviewing subagent.

**Different from Standard mode**: earlier context compaction (about 199k), tighter read and search caps, domain skills loaded per task, and a built-in R&D workflow with safety rules.

## How to use

### Fix a defect

Describe the symptom and the expected behavior. The mode reproduces, locates, applies the smallest fix, and leaves a regression test.

### Add a feature

State the goal and acceptance criteria; L2/L3 first produce a spec card and plan, then implement and verify each criterion.

### Refactor a large area

L3 work gets a spec card, an independent reviewing subagent after implementation, and a delivery report.
