/** Minimal, deterministic vehicle dynamics used by the playable canyon / track mode.
 * World units are metres; vehicle-local convention: forward = -X (matches Huajing GLB).
 * This is a deliberately compact "arcade-sim" model: yaw inertia, grip ellipse, drag,
 * rolling resistance, surface grip and a simple wall response. Not a tyre model.
 */
export type DriveState = {
  x: number
  z: number
  y: number
  yaw: number
  speed: number // m/s along local forward
  steer: number // rad road-wheel angle, smoothed
  yawRate: number
  slip: number
  gear: number // 1..6 for sound / dash
  rpm: number // rpm for sound / dash
  throttle: number
  brake: number
  lateralG: number
  airborne: boolean
  hit: number // collision impulse magnitude, decays
  distance: number
}

export type DriveInput = { throttle: boolean; brake: boolean; steerLeft: boolean; steerRight: boolean; handbrake: boolean }

export const GEAR_MAX = [13, 23, 34, 47, 62, 82] // m/s top speed per gear (arcade ratios)
const GEAR_TOP = GEAR_MAX[GEAR_MAX.length - 1]
export const MAX_SPEED = 80
const WHEELBASE = 3.105 // Huajing S wheelbase in metres

export function createDrive(): DriveState {
  return {
    x: 0, z: 0, y: 0, yaw: 0, speed: 0, steer: 0, yawRate: 0, slip: 0, gear: 1, rpm: 850,
    throttle: 0, brake: 0, lateralG: 0, airborne: false, hit: 0, distance: 0,
  }
}

export function resetDrive(s: DriveState, x: number, z: number, y: number, yaw: number) {
  s.x = x; s.z = z; s.y = y; s.yaw = yaw
  s.speed = 0; s.steer = 0; s.yawRate = 0; s.slip = 0; s.gear = 1; s.rpm = 850
  s.throttle = 0; s.brake = 0; s.lateralG = 0; s.airborne = false; s.hit = 0; s.distance = 0
}

/** Advance one fixed step. Returns collision impulse for audio/feedback. */
export function stepDrive(s: DriveState, input: DriveInput, dt: number, grip = 1): void {
  const v = s.speed
  const absV = Math.abs(v)
  const thr = input.throttle ? 1 : 0
  const brk = input.brake ? 1 : 0
  s.throttle += (thr - s.throttle) * Math.min(1, dt * 9)
  s.brake += (brk - s.brake) * Math.min(1, dt * 12)

  // --- longitudinal forces -------------------------------------------------
  // AWD-ish big SUV: strong launch, tapering pull. Reverse is limited.
  let drive = 0
  if (thr) {
    if (v < -0.8) drive = 16 * brk // braking from reverse
    else drive = 8.2 * (1 - Math.min(1, absV / GEAR_TOP) ** 1.4) + 1.2
  }
  if (brk) {
    if (v > 0.8) drive -= 17.5
    else if (thr && v > -8) drive = 0 // both pedals: hold / launch control-ish
    else drive -= 6.2 * (1 - Math.min(1, absV / 10)) + 0.6 // reverse
  }
  // Engine braking / rolling drag when coasting, stronger with speed.
  const coast = !thr && !brk
  let drag = 0.25 + 0.0048 * v * v
  if (coast) drag += 1.25 + absV * 0.055
  if (input.handbrake) drag += 12
  s.speed += (drive * grip - Math.sign(v) * drag) * dt
  if (Math.abs(s.speed) < 0.06 && !thr && !brk) s.speed = 0
  s.speed = Math.max(-10, Math.min(MAX_SPEED, s.speed))

  // --- steering, speed sensitive ------------------------------------------
  const maxSteer = 0.56 / (1 + absV * 0.035) // rad, less lock at speed
  const target = ((input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0)) * maxSteer
  const rate = input.handbrake ? 9 : 7.5
  s.steer += (target - s.steer) * Math.min(1, dt * rate)
  if (Math.abs(v) < 0.3) s.steer *= Math.max(0, 1 - dt * 4)

  // bicycle model yaw target + light lateral grip limit
  let yawWanted = (v / WHEELBASE) * Math.tan(s.steer)
  const latLimit = 10.2 * grip / Math.max(3.5, absV) // rad/s maximum lateral accel
  const yawTarget = Math.max(-latLimit, Math.min(latLimit, yawWanted))
  const yawResponse = input.handbrake ? 2.2 : 5.6
  s.yawRate += (yawTarget - s.yawRate) * Math.min(1, dt * yawResponse)
  // natural self-align when stopped
  if (absV < 0.2) s.yawRate *= Math.max(0, 1 - dt * 8)
  s.yaw += s.yawRate * dt

  // slip angle estimate (visual / tyre scrub)
  const latSpeed = v * Math.sin(s.steer) * 0.42
  const yawSlip = s.yawRate * absV * 0.02
  s.slip += ((latSpeed - yawSlip) * 0.12 - s.slip) * Math.min(1, dt * 4)
  const slipDrag = Math.min(0.35, Math.abs(s.slip) * 0.022)
  s.speed *= 1 - slipDrag * dt
  s.lateralG = s.yawRate * v / 9.81

  // --- integrate in world x/z --------------------------------------------
  // forward local -X: dx = -cos(yaw)*v*dt ; dz = sin(yaw)*v*dt
  s.x += -Math.cos(s.yaw) * s.speed * dt
  s.z += Math.sin(s.yaw) * s.speed * dt
  s.distance += absV * dt
  s.hit = Math.max(0, s.hit - dt * 5)

  // --- automatic gearbox for dash / audio ----------------------------------
  const g = Math.min(GEAR_MAX.length, Math.max(1, s.gear))
  let top = GEAR_MAX[g - 1]
  if (absV > top * 0.94 && g < GEAR_MAX.length) s.gear = g + 1
  else if (absV < top * 0.62 && g > 1) s.gear = g - 1
  const g2 = s.gear, top2 = GEAR_MAX[g2 - 1], low2 = g2 === 1 ? 0 : GEAR_MAX[g2 - 2] * 0.56
  const f = Math.max(0, Math.min(1.05, (absV - low2 * 0.6) / Math.max(1, top2 - low2 * 0.6)))
  const targetRpm = 900 + f * 5600 + (thr ? 400 : 0)
  s.rpm += (targetRpm - s.rpm) * Math.min(1, dt * 6)
}
