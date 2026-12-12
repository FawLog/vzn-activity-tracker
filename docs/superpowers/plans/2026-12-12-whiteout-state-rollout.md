# WhiteoutStats State Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace VZN's predicted state dates with an unattended provider calendar, preserving alliance records.

**Architecture:** Validate a full dated Events-section snapshot, normalize provider windows and identities, then ingest into a reversible group-scoped overlay. Keep officer workflows on native records with conservative automatic attachment.

**Tech Stack:** Python 3.12, SQLite, React, TypeScript, GitHub Actions, independent collector.

**Spec:** docs/superpowers/specs/2026-12-12-whiteout-state-rollout.md

- [ ] Verify and parse all visible date formats, explicit/implicit year rollover, 24:00, same-day shorthand, duplicates and gaps; fixture against state 4284.
- [ ] Add transactional group and state scoped storage and activation, narrowly reversible; expose public dates without exposing officer evidence.
- [ ] Attach supported existing workflows by exact match or uniquely identified cycle; preserve all historical and hidden records; no manual linking in the ordinary flow.
- [ ] Verify imported cards on desktop/mobile and offline-source behavior, Bear unchanged, duplicate and date-shift behavior.
- [ ] Prove unattended delivery independently of production VPS. Run six green CI jobs on exact head, deploy and activate only against verified snapshot, then recheck production without manufacturing records.
