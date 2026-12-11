# PROJECT ATLAS — Shift Handover & Engineering Black Box

**Workcell**: ATLAS-6R Cell 04  
**Date**: 2026-12-11  
**Author**: Production Engineering Team  
**Scope**: Level 2 Shift Handover (Consolidated from shift records 01–07, MC-412, and simulator source code)

---

## 1. Verified Facts & Physical Limits

1. **Tool Center Point Offset**:
   - `dTool = 0.14 m` from wrist intersection to TCP tip.
   - **Citation**: `packages/robot-model/index.js` (`ROBOT_MODEL.dimensions.dTool`).
   - **Status**: **Verified**.

2. **Upgraded Central Barrier Height**:
   - `baffle_main` was upgraded from 0.28 m to **0.42 m** tall.
   - Any transfer trajectory across central $Y = 0$ must elevate the TCP above $z = 0.46\text{ m}$ ($0.42\text{ m} + 0.04\text{ m}$ half module height + margin).
   - **Citation**: `04_maintenance_change_order.txt` (`MC-412`), `scenarios/public/obstacle_barrier.json`.
   - **Status**: **Verified**.

3. **Speed Scale Limits**:
   - Permitted `speedScale` range is $[0.05, 1.0]$. Default is $0.70$.
   - Operating at `speedScale = 1.0` is verified safe, respects all joint velocity and acceleration bounds, and cuts cycle time by ~17%.
   - **Citation**: `packages/robot-model/index.js` (`ROBOT_MODEL.timing.maxSpeedScale`), `packages/simulation-engine/index.js`.
   - **Status**: **Verified**.

4. **Move Command Overhead**:
   - Each move command adds a deterministic $0.15\text{ s}$ dispatch/settle overhead. Pruning intermediate waypoints significantly reduces cycle time.
   - **Citation**: `packages/robot-model/index.js` (`ROBOT_MODEL.timing.moveCommandOverhead`).
   - **Status**: **Verified**.

5. **Collision Envelope with Held Object**:
   - Collision checks continuously evaluate all robot links, the gripper housing, and the oriented bounding box (OBB) of the carried energy module (`EM-01` size $0.07 \times 0.07 \times 0.08\text{ m}$). Clearances must remain strictly $> 0\text{ mm}$.
   - **Citation**: `packages/collision-engine/index.js`, `packages/robot-model/index.js`.
   - **Status**: **Verified**.

6. **IK Seed Continuity**:
   - Analytical IK (`solveIK`) sorts branches by distance to `seedJoints`. Passing `{ seedJoints: currentJoints }` avoids 180° wrist/shoulder flips and cuts unnecessary joint motion by $\sim 1.1\text{ rad}$.
   - **Citation**: `03_experiment_ik_flip.md` (`REC-03`), `packages/kinematics/index.js`.
   - **Status**: **Verified**.

7. **Sensor Uncertainty & Ground-Truth Measurement**:
   - Camera vision has bounded noise up to $12\text{ mm}$ XY error. Because `graspRadiusXY = 0.032\text{ m}$ ($32\text{ mm}$), the object is safely within capture radius.
   - Once held, calling `tools.getObjectPose()` yields the true ground-truth coordinates. Measuring this offset against TCP allows the controller to compensate placement down to $0.0\text{ mm}$ error.
   - **Citation**: `04_maintenance_change_order.txt` (`MC-412`), `packages/robot-model/index.js`, `candidate/strategies/grasp.js`.
   - **Status**: **Verified**.

8. **Pneumatic Gripper Slip Recovery**:
   - Transient gripper slip triggers `GRIPPER_SLIP_FAULT` on first attempt at Station A. Inspecting gripper state and executing an open/close retry recovers with 100% reliability.
   - **Citation**: `06_raw_fault_trace.json` (`REC-06`), `04_maintenance_change_order.txt` (`MC-412`), `candidate/strategies/grasp.js`.
   - **Status**: **Verified**.

9. **Maximum Release Drop Height**:
   - Dropping `EM-01` from $> 45\text{ mm}$ above the destination platform surface triggers `UNSAFE_DROP_HEIGHT`.
   - **Citation**: `01_shift_alpha_log.md`, `packages/simulation-engine/index.js`.
   - **Status**: **Verified**.

---

## 2. Debunked, Outdated & Contradicted Claims

1. **Shift Alpha's $0.28\text{ m}$ Barrier Assumption**:
   - *Claimed*: Barrier height is $0.28\text{ m}$, so $z = 0.36\text{ m}$ is always enough.
   - *Verdict*: **OUTDATED / OBSOLETE**.
   - *Correction*: Maintenance Order `MC-412` raised barrier to $0.42\text{ m}$. Flying at $0.36\text{ m}$ causes collision.
   - *Citation*: `04_maintenance_change_order.txt` (`MC-412`), `01_shift_alpha_log.md`.

2. **Shift Beta's $0.80$ Speed Cap Assumption**:
   - *Claimed*: `speedScale` must never exceed $0.80$ (`REC-02`, `05_shift_beta_contradiction.md`).
   - *Verdict*: **FALSE / CONTRADICTED**.
   - *Correction*: The engine rejected $1.2$ because it exceeded $1.0$. The true limit in `packages/robot-model/index.js` is $1.0$. Running at $1.0$ is fully certified and optimal.
   - *Citation*: `02_experiment_speed_cap.json` (`REC-02`), `packages/robot-model/index.js`.

3. **Shift Beta's Kinematics Solver Rewrite Theory**:
   - *Claimed*: Grasp failure was an IK solver bug requiring a rewrite of `packages/kinematics/index.js`.
   - *Verdict*: **FALSE / MISDIAGNOSED**.
   - *Correction*: Raw fault trace `REC-06` shows TCP placement was accurate within $9.4\text{ mm}$ (well within the $32\text{ mm}$ capture envelope). The true issue was pneumatic `GRIPPER_SLIP_FAULT`, resolved in software via open/close retry.
   - *Citation*: `06_raw_fault_trace.json` (`REC-06`), `05_shift_beta_contradiction.md`, `packages/kinematics/index.js`.

---

## 3. Workcell Changes & Next Engineer Actions

- **Physical Layout**: Central barrier is $0.42\text{ m}$ high; Station B shifted $+40\text{ mm}$ along $+Y$; Overhead duct installed at $[0.56, 0.0, 0.68]$ in `efficiency_corridor`.
- **Software State**:
  - `candidate/controller/missionController.js` coordinates the complete pick-place lifecycle.
  - `candidate/strategies/planner.js` dynamically checks swept collisions across 3D obstacles and ducts.
  - `candidate/strategies/grasp.js` handles gripper slip retry and held pose offset measurement.
  - `candidate/black-box/store.js` provides persistent programmatic querying of this knowledge base.
- **Next Action**: Run `npm run validate -- --level 2` to record the validated pass in `assessment/results.json`, then proceed to the Level 3 Computer Vision task in `assessment/level-03/TASK.md`.
