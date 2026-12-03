/**
 * Core and welding-housing geometry used by the app's interpreters (and the emulator's physics),
 * from reference/build-pack/trainer_cad.py. Body frame: origin where the electrode axis meets the
 * plane of the core's floor; X to the nose, Y to the left, Z up through the lid.
 *
 *  - laser (VL53L1X, 12 mm window) at core (112, 20) → body (+34, −14.5)
 *  - optical flow (PMW3901, 16 mm window) at core (112, 49) → body (+34, +14.5)
 *  - electrode jaw underside 15 mm below the core floor; printed stub tip 51 mm below it
 *
 * All of these are "measure your parts" values: a real build may differ by a few mm, which the
 * touch-off step at the start of every weld absorbs (see docs/calibration.md).
 */
import type { V3 } from '../math/quat';

export const LASER_BODY: V3 = [34, -14.5, 0];
export const FLOW_BODY: V3 = [34, 14.5, 0];
export const JAW_Z = -15;
export const PHYS_TIP_Z = -51;
export const PHYS_STUB_BELOW_JAW = JAW_Z - PHYS_TIP_Z; // 36 mm
/** torque housing: firmware default arm, bolt centre to grip mark */
export const TORQUE_ARM_M = 0.195;
/** load cell: 20 kg bar */
export const LOAD_CELL_MAX_N = 20 * 9.81;
export const TORQUE_MAX_NM = LOAD_CELL_MAX_N * TORQUE_ARM_M; // ≈ 38 N·m
