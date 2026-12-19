---
---

The newest-tag tool install reads the tool's `atomaut` bin. hey-proxie/atomaut renamed its package and CLI to `atomaut` (#2496, released in v0.423.1), so every merge-queue run failed with "declares no `agent-org` in its package.json `bin`". The `agent-org` command the steps call on PATH is unchanged.
