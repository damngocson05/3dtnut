# Campus characters

Place both self-contained files here, named exactly `nam.glb` and `nu.glb`. Reload the Vite app after adding them. Rebuild before publishing. Each needs a skinned humanoid with Idle, Walk, Run and Jump clips. The app lists missing files and invalid clips in Vietnamese and keeps exploration available. No placeholder character is rendered.

Use a Y-up rig facing +Z with a thigh → knee → foot chain on each side. Foot names can end in LeftFoot and RightFoot, LeftAnkle and RightAnkle, or Foot_L and Foot_R. The loader scales the first Idle pose to 1.70 metres, so keep detached props out of that pose's bounds.

## Calibration

Edit the matching profile in `src/character/config.js`. Set yaw in radians for a different forward axis. Walk and Run override the measured clip speed in metres per second. The controller measures horizontal root travel or stance-foot speed and uses the configured movement speeds as a fallback. Adjust runPhase in fractions of a cycle if left-foot contacts are out of sync. Set takeoff and landing in seconds from the start of Jump if automatic contact detection fails.

## Check locally

1. Press 2 and drag to orbit. Press C on level ground to switch rigs. Check both sets of feet in Idle.
2. Walk with WASD or arrows. Hold Shift and release it repeatedly on the same straight path. Watch the planted foot during transitions.
3. Jump with Space while running. Check the last grounded frame, horizontal momentum and the first landing frame.
4. Walk on stairs and across a slope. Check ankle tilt and knee direction. Back toward a wall and orbit to check camera clearance.
5. Use the mobile joystick with CHẠY toggled on, tap NHẢY and switch using ĐỔI NV. Use 1 for first person and 3 for the overview on desktop.

## TNUT K62 assets

The included nam.glb and nu.glb were exported from Blender 5.2. The packed working files are exports/TNUT_Characters/nam.blend and nu.blend. The first Idle frame measures 1.70 m from shoe sole to hair. The runtime GLBs use cutout hair and brows and explicit base colour factors for hair and denim.

- Body, morphs, skin, hair, shoes and garment meshes come from MakeHuman via [ara3d-data 1.4.0](https://www.npmjs.com/package/ara3d-data/v/1.4.0) under CC0. The female bob is by Margaret Toigo.
- Motion comes from [Quaternius Universal Animation Library Standard](https://github.com/J-Ponzo/gltf-universal-animation-library) under CC0. Idle_Loop, Walk_Loop and Jog_Fwd_Loop were retargeted to the campus rigs. Jump combines Jump_Start and Jump_Land.
- The uniform uses the project artwork in src/studentAvatar.js and src/assets/tnut-logo-official.png. The CC0 asset licenses do not cover the university emblem.
