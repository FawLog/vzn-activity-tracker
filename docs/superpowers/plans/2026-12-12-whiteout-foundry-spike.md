# Whiteout Foundry Spike Implementation Plan

> For agentic workers: execute this plan using superpowers:executing-plans.

**Goal:** Validate one live state-level Foundry range against VZN's existing officer workflow on an isolated test instance.
**Architecture:** Keep the external window in a separate test-only inbox and link it to an existing native VZN alliance cycle. Never schedule an alliance time from a state window and never edit the alliance cycle from a refresh.
**Tech stack:** Public rendered HTML, Python, SQLite, FastAPI test client, pytest.
**Spec:** Approved test-stand proposal: one Foundry range, officer linkage, two legions, and no loss of edits on repeat. No merge, production timer, live database reads/writes, logins, or new production route.

## Steps

- [x] Capture the public Foundry date text for state 4284.
- [x] Write a parser and inbox test using the captured format, including UTC and 24:00.
- [x] Write an integration scenario with an isolated group, native VZN cycle, different officer-set battle times and saved evidence for each legion.
- [ ] Run test suite and verify repeats, source drift, unavailable source, and preserved officer edits.
- [ ] Review whether to add persistent schema and calendar UI in the next iteration.
