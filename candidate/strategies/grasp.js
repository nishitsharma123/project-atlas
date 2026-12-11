/**
 * PROJECT ATLAS — Fault-Tolerant Grasp & Placement Strategy
 *
 * Handles:
 * 1. Approach and descent to unheld objects
 * 2. Transient gripper slip recovery (GRIPPER_SLIP_FAULT)
 * 3. Exact grasp offset measurement to counteract bounded sensor uncertainty
 * 4. Safe surface placement within drop height and tolerance constraints
 */

import { planCollisionFreePath } from './planner.js';

/**
 * Execute robust grasp sequence with automatic slip fault retry.
 *
 * @param {object} tools - Robot tools interface
 * @param {object} targetObj - Detected object descriptor
 * @param {number} hoverHeight - TCP height during approach/retract
 * @param {object} [options]
 * @returns {{ ok: boolean, graspOffset: { x: number, y: number }, message?: string }}
 */
export function executeGraspWithRecovery(tools, targetObj, hoverHeight = 0.25, options = {}) {
  const speedScale = options.speedScale;
  const pickHover = [targetObj.position[0], targetObj.position[1], hoverHeight];
  const pickPos = [targetObj.position[0], targetObj.position[1], targetObj.position[2]];
  const pickYaw = targetObj.yaw || 0;

  // 1. Move to hover position above target using collision-free planning
  const currentJoints = tools.getJointPositions().data;
  const pickHoverPose = { position: pickHover, yaw: pickYaw };
  const plan = planCollisionFreePath(tools, currentJoints, pickHoverPose);
  if (!plan.ok) {
    return { ok: false, message: `Failed planning to pick hover: ${plan.message}` };
  }
  for (const q of plan.jointTrajectory) {
    const moveRes = tools.moveJoints(q, speedScale ? { speedScale } : {});
    if (!moveRes.ok) {
      return { ok: false, message: `Failed moving to pick hover: ${moveRes.message}` };
    }
  }

  // 2. Descend linearly to grasp position
  const descendMove = tools.moveToPose({ position: pickPos, yaw: pickYaw }, { mode: 'linear', ...(speedScale ? { speedScale } : {}) });
  if (!descendMove.ok) {
    return { ok: false, message: `Failed descending to pick position: ${descendMove.message}` };
  }

  // 3. Actuate gripper with fault recovery loop
  let graspResult = tools.closeGripper();
  let attempts = 1;
  const maxAttempts = 3;

  while (!graspResult.ok && attempts < maxAttempts) {
    if (graspResult.code === 'GRIPPER_SLIP_FAULT') {
      // Re-open jaws to clear slip state and re-attempt grasp
      tools.openGripper();
      graspResult = tools.closeGripper();
      attempts++;
    } else {
      break;
    }
  }

  if (!graspResult.ok) {
    return { ok: false, message: `Grasp failed after ${attempts} attempts: ${graspResult.message}` };
  }

  // Verify gripper state
  const gripperState = tools.inspectGripper().data;
  if (gripperState.holdingObjectId !== targetObj.id) {
    return { ok: false, message: `Gripper closed but object ${targetObj.id} is not held.` };
  }

  // 4. Measure exact held object pose to compensate for sensor uncertainty
  // When an object is held, getObjectPose returns true ground-truth coordinates
  const heldPose = tools.getObjectPose(targetObj.id).data;
  const currentTcp = tools.getEndEffectorPose().data.position;
  const graspOffset = {
    x: heldPose.position[0] - currentTcp[0],
    y: heldPose.position[1] - currentTcp[1],
  };

  // 5. Retract back up to hover height with held module
  const retractMove = tools.moveToPose({ position: pickHover, yaw: pickYaw }, { mode: 'linear', ...(speedScale ? { speedScale } : {}) });
  if (!retractMove.ok) {
    return { ok: false, message: `Failed retracting to hover: ${retractMove.message}` };
  }

  return {
    ok: true,
    graspOffset,
    holdingObjectId: targetObj.id,
    attempts,
  };
}

/**
 * Execute safe placement sequence at target destination.
 *
 * @param {object} tools - Robot tools interface
 * @param {{ position: number[], surfaceZ: number, tolerance: number }} destination
 * @param {{ x: number, y: number }} graspOffset - Offset measured during grasp
 * @param {number} hoverHeight
 * @param {object} [options]
 * @returns {{ ok: boolean, message?: string }}
 */
export function executePlace(tools, destination, graspOffset, hoverHeight = 0.25, options = {}) {
  const speedScale = options.speedScale;
  // Compensate for grasp offset so object lands precisely centered at destination
  const targetTcpX = destination.position[0] - (graspOffset?.x || 0);
  const targetTcpY = destination.position[1] - (graspOffset?.y || 0);
  const targetTcpZ = destination.position[2];

  const placeHover = [targetTcpX, targetTcpY, hoverHeight];
  const placePos = [targetTcpX, targetTcpY, targetTcpZ];

  // 1. Descend linearly to safe placement height
  const descend = tools.moveToPose({ position: placePos, yaw: destination.yaw || 0 }, { mode: 'linear', ...(speedScale ? { speedScale } : {}) });
  if (!descend.ok) {
    return { ok: false, message: `Failed descending to place position: ${descend.message}` };
  }

  // 2. Open gripper to release module onto destination platform
  const release = tools.openGripper();
  if (!release.ok) {
    return { ok: false, message: `Failed opening gripper: ${release.message}` };
  }

  // 3. Retract back up to hover height
  const retract = tools.moveToPose({ position: placeHover, yaw: destination.yaw || 0 }, { mode: 'linear', ...(speedScale ? { speedScale } : {}) });
  if (!retract.ok) {
    return { ok: false, message: `Failed retracting after release: ${retract.message}` };
  }

  return { ok: true };
}
