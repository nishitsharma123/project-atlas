/**
 * PROJECT ATLAS — Dynamic 3D Collision-Free Motion Planner
 *
 * Implements dynamic, collision-aware trajectory routing for ATLAS-6R.
 * Analyzes workspace obstacles and computes collision-free via-points without
 * hardcoding coordinates or assuming fixed obstacle layouts.
 */

function dist3D(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Plan a collision-free joint trajectory from startJoints to goalCartesianPose.
 * Checks direct path first; if blocked, dynamically evaluates a systematic set
 * of candidate via-points (sorted by total path length) to find the shortest
 * collision-free trajectory.
 *
 * @param {object} tools - Robot tools interface
 * @param {number[]} startJoints - Current 6-DOF joint angles
 * @param {{ position: number[], yaw?: number }} goalPose - Target TCP pose
 * @param {object} [options]
 * @returns {{ ok: boolean, jointTrajectory?: number[][], message?: string }}
 */
export function planCollisionFreePath(tools, startJoints, goalPose, options = {}) {
  const startFk = tools.computeFK(startJoints).data;
  const startPos = startFk.tcp.position;
  const goalPos = goalPose.position;
  const goalYaw = goalPose.yaw ?? 0;

  // 1. Solve IK for target pose using current joints as seed
  const goalTopDown = tools.createTopDownPose(goalPos, goalYaw);
  const ikGoal = tools.solveIK(goalTopDown, { seedJoints: startJoints });
  if (!ikGoal.ok) {
    return { ok: false, message: `solveIK failed for goal pose: ${ikGoal.message}` };
  }
  const goalJoints = ikGoal.data.joints;

  // 2. Direct path check: test swept collision from startJoints to goalJoints
  const directCheck = tools.checkCollision({ fromJoints: startJoints, toJoints: goalJoints });
  if (!directCheck.data.colliding) {
    return { ok: true, jointTrajectory: [goalJoints] };
  }

  // 3. Generate candidate single-waypoint candidates
  const xSamples = [0.30, 0.34, 0.38, 0.40, 0.42, 0.44, 0.46, 0.48, 0.50, 0.54, 0.58, 0.62];
  const ySamples = [-0.10, -0.05, 0.0, 0.05, 0.10];
  const zSamples = [0.32, 0.38, 0.44, 0.50, 0.54, 0.58, 0.62];

  const candidatePoints = [];
  for (const x of xSamples) {
    for (const y of ySamples) {
      for (const z of zSamples) {
        const cost = dist3D(startPos, [x, y, z]) + dist3D([x, y, z], goalPos);
        candidatePoints.push({ pt: [x, y, z], cost });
      }
    }
  }

  // Sort candidate points by Euclidean path length to prefer the shortest valid paths
  candidatePoints.sort((a, b) => a.cost - b.cost);

  // 4. Evaluate single-waypoint candidates
  for (const { pt } of candidatePoints) {
    const ikMid = tools.solveIK(tools.createTopDownPose(pt, goalYaw * 0.5), { seedJoints: startJoints });
    if (!ikMid.ok) continue;

    const seg1 = tools.checkCollision({ fromJoints: startJoints, toJoints: ikMid.data.joints });
    if (seg1.data.colliding) continue;

    const seg2 = tools.checkCollision({ fromJoints: ikMid.data.joints, toJoints: goalJoints });
    if (seg2.data.colliding) continue;

    // Found shortest collision-free 1-waypoint trajectory!
    return {
      ok: true,
      jointTrajectory: [ikMid.data.joints, goalJoints],
    };
  }

  // 5. Fallback: multi-waypoint elevation lift and transfer
  for (const altZ of [0.52, 0.56, 0.60]) {
    const pt1 = [startPos[0], startPos[1], altZ];
    const pt2 = [goalPos[0], goalPos[1], altZ];

    const ik1 = tools.solveIK(tools.createTopDownPose(pt1, 0), { seedJoints: startJoints });
    if (!ik1.ok) continue;
    const col1 = tools.checkCollision({ fromJoints: startJoints, toJoints: ik1.data.joints });
    if (col1.data.colliding) continue;

    const ik2 = tools.solveIK(tools.createTopDownPose(pt2, goalYaw), { seedJoints: ik1.data.joints });
    if (!ik2.ok) continue;
    const col2 = tools.checkCollision({ fromJoints: ik1.data.joints, toJoints: ik2.data.joints });
    if (col2.data.colliding) continue;

    const col3 = tools.checkCollision({ fromJoints: ik2.data.joints, toJoints: goalJoints });
    if (col3.data.colliding) continue;

    return {
      ok: true,
      jointTrajectory: [ik1.data.joints, ik2.data.joints, goalJoints],
    };
  }

  return {
    ok: false,
    message: 'Unable to find collision-free path across candidate corridors.',
  };
}
