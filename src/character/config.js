// World distances in metres, time in seconds, angles in radians.
export const playerConfig = {
  height: 1.70, radius: .4, step: .25, gravity: 9.81, jumpHeight: .45,
  walk: 3.6, run: 8.5, acceleration: 24, braking: 36, turn: 13,
  flight: {normal:16, fast:28, rise:10, fastRise:18, ceiling:140},
  collision: {hz:90, maxTravel:.12, skin:.002, stairDamping:20},
  camera: {eye:1.62},
  animation: {fade:.20, idleThreshold:.04, runThreshold:2.35, runLean:.08, turnLean:.09,
    minTravelSpeed:.2, stanceHeight:.04, sampleHz:60, liftThreshold:.025, minAir:.08},
  ik: {damping:18, tolerance:.006, maxOffset:.25, footLift:.12, soleProbe:.09, maxTilt:.48},
  // Null uses measured root travel/contact events. Override after inspecting a specific export.
  models: {
    nam: {label:'Nam', yaw:0, Walk:null, Run:null, takeoff:null, landing:null, runPhase:0},
    nu: {label:'Nữ', yaw:0, Walk:null, Run:null, takeoff:null, landing:null, runPhase:0}
  }
};
