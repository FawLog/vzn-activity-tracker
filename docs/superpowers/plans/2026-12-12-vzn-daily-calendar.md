# VZN Daily Calendar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Keep the existing, enabled VZN calendar synchronized without SSH or a browser on the production VPS.

**Architecture:** External daily reader → JSON in a dedicated data-only branch → bounded HTTPS pull in the application. The current snapshot is not replaced on failures, and officer records stay in VZN.

**Tech Stack:** Python 3.12, SQLite, FastAPI lifespan, GitHub data ref, scheduled external cloud browser.

**Spec:** docs/superpowers/specs/2026-12-12-vzn-daily-calendar.md

- [ ] Verify missing/wrong/stale responses, disabled overlays, idempotency, and date rollover in real SQLite tests.
- [ ] Verify read-only transport and separate staging before switching production code; do not modify approved CI or deploy controls.
- [ ] Enable one daily collection at 06:30 Europe/Minsk with fail-closed checks, then verify daily run from capture to the live VZN calendar.
