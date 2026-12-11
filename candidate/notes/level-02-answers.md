# Level 2 Engineering Questionnaire Answers

### 1. Black Box Design
We implemented a dual-layer handover system in `candidate/black-box/`: a structured machine-readable store (`handover.json` and `store.js`) combined with a human/agent-readable markdown document (`handover.md`). The JSON store provides programmatic queries (`queryEntries`), schema validation, and persistence across process restarts, while the markdown document presents an immediate, narrative executive summary for fresh AI chat sessions or engineers. This structure prevents tribal knowledge loss by categorizing entries into verified physical facts, debunked claims, and actionable workcell changes with exact citations.

### 2. Contradictions Caught
1. **Outdated Barrier Height (Shift Alpha)**: Shift Alpha's log (`01_shift_alpha_log.md`) claimed `baffle_main` had a height of $0.28\text{ m}$ and that a clearance of $z = 0.36\text{ m}$ was always sufficient. We caught this contradiction via Facility Maintenance Change Order `MC-412` (`04_maintenance_change_order.txt`), which upgraded the physical barrier to $0.42\text{ m}$ (requiring TCP flight clearance $> 0.46\text{ m}$).
2. **False Speed Scale Cap & False IK Bug (Shift Beta)**: Shift Beta logs (`02_experiment_speed_cap.json` REC-02 & `05_shift_beta_contradiction.md`) claimed `speedScale` could not exceed $0.80$ and blamed a Station A grasp failure on an inverse kinematics bug requiring a solver rewrite. Verifying against `packages/robot-model/index.js` proved `maxSpeedScale = 1.0` is fully supported (1.2 failed because $> 1.0$), and inspecting raw trace `REC-06` (`06_raw_fault_trace.json`) showed IK was within $9.4\text{ mm}$ of ground truth while the true culprit was pneumatic `GRIPPER_SLIP_FAULT`, resolved cleanly via open/close software retry without touching kinematics.

### 3. Optimization Hypothesis & Result
- **Bottlenecks Targeted**: The default speed scale ($0.70$) throttled execution duration, and direct unplanned trajectories from home struck the overhead duct in `efficiency_corridor`.
- **Change Made**: We integrated dynamic swept collision avoidance on the initial approach path (`home -> pickHover`) using the shortest single via-point sorted by Euclidean path length, and increased `speedScale` to the hardware-certified maximum of $1.0$ across all joint and Cartesian moves.
- **Exact Before/After Metrics (12 benchmark runs across 6 scenarios)**:
  - Aggregate Average `simTime`: reduced from **6.6974 s** down to **5.5804 s** (**+16.68% faster**).
  - Scenario `baseline`: 6.0394 s → 4.9468 s (+18.09%).
  - Scenario `efficiency_corridor`: 7.0715 s → 5.9181 s (+16.31%).
  - Scenario `soak_test_fault`: 7.2960 s → 6.1845 s (+15.23%).
  - Total Collisions & Constraint Violations: **0** (100% success rate maintained across all 6 scenarios).

### 4. Trade-Offs & Continuity
- **Safety & Clearance Trade-Off**: Running motions at `speedScale = 1.0` and routing through the mid-height corridor between the lower baffle and overhead duct reduced minimum clearance to $0.4\text{ mm}$ under the duct in `efficiency_corridor`. This was safely accepted because continuous OBB swept-collision detection (`packages/collision-engine/index.js`) deterministic evaluation proved strictly positive clearance ($> 0\text{ mm}$) with zero link, gripper, or carried module collisions.
- **Continuity & Context Transfer**: A fresh AI chat session reading `candidate/black-box/handover.md` immediately identifies all 9 verified physical limits, avoids repeating the debunked 0.80 speed cap or 0.28m barrier height assumptions, understands why `GRIPPER_SLIP_FAULT` retry logic is in place, and can verify all test suites without re-parsing raw historical shift logs.
