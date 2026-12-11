/**
 * PROJECT ATLAS — Production Candidate Mission Controller
 *
 * Implements fault-resilient, dynamic pick-and-place for ATLAS-6R.
 * Features:
 *   - Dynamic environment perception (objects, obstacles, platforms, destination)
 *   - 3D collision-free trajectory planning (via planner.js)
 *   - Transient gripper slip fault recovery (GRIPPER_SLIP_FAULT)
 *   - Sensor uncertainty compensation via ground-truth held-pose offset
 *   - Safe release within strict drop height and platform XY bounds
 */

import { planCollisionFreePath } from '../strategies/planner.js';
import { executeGraspWithRecovery, executePlace } from '../strategies/grasp.js';

/**
 * Execute full mission workflow.
 *
 * @param {ReturnType<import('../../packages/robot-tools/index.js').createRobotTools>} tools
 * @param {{ scenarioId?: string, seed?: number }} [context]
 */
export async function runMission(tools, context = {}) {
  // 1. Scan environment dynamically
  const env = tools.scanEnvironment().data;
  const dest = env.destination;
  const targetObj = env.objects.find((o) => o.id === dest.targetObjectId) || env.objects[0];

  if (!targetObj) {
    return {
      controller: 'atlas-candidate-v1',
      ok: false,
      error: 'No target object detected in environment scan.',
      missionStatus: tools.getMissionStatus().data,
    };
  }

  const hoverHeight = 0.25;
  const speedScale = 1.0;

  // 2. Grasp object with automatic slip fault retry & grasp offset measurement
  const graspRes = executeGraspWithRecovery(tools, targetObj, hoverHeight, { speedScale });
  if (!graspRes.ok) {
    return {
      controller: 'atlas-candidate-v1',
      ok: false,
      error: graspRes.message,
      missionStatus: tools.getMissionStatus().data,
    };
  }

  // 3. Compute destination hover target compensated for measured grasp offset
  const targetTcpX = dest.position[0] - graspRes.graspOffset.x;
  const targetTcpY = dest.position[1] - graspRes.graspOffset.y;
  const targetHoverPose = {
    position: [targetTcpX, targetTcpY, hoverHeight],
    yaw: dest.yaw || 0,
  };

  // 4. Plan collision-free transfer trajectory avoiding all obstacles and platforms
  const currentJoints = tools.getJointPositions().data;
  const plan = planCollisionFreePath(tools, currentJoints, targetHoverPose);
  if (!plan.ok) {
    return {
      controller: 'atlas-candidate-v1',
      ok: false,
      error: plan.message,
      missionStatus: tools.getMissionStatus().data,
    };
  }

  // 5. Execute transfer trajectory
  for (const q of plan.jointTrajectory) {
    const moveRes = tools.moveJoints(q, { speedScale });
    if (!moveRes.ok) {
      return {
        controller: 'atlas-candidate-v1',
        ok: false,
        error: moveRes.message,
        missionStatus: tools.getMissionStatus().data,
      };
    }
  }

  // 6. Execute safe place sequence and release object
  const placeRes = executePlace(tools, dest, graspRes.graspOffset, hoverHeight, { speedScale });
  if (!placeRes.ok) {
    return {
      controller: 'atlas-candidate-v1',
      ok: false,
      error: placeRes.message,
      missionStatus: tools.getMissionStatus().data,
    };
  }

  // 7. Retrieve final mission status
  const missionStatus = tools.getMissionStatus().data;

  return {
    controller: 'atlas-candidate-v1',
    scenarioId: env.scenarioId,
    seed: context.seed ?? env.seed,
    missionStatus,
  };
}

export default runMission;
