# 3D-rigged Veyra (set aside)

An experiment, not part of the game. Characters stay 2D sprites for now (decision, 29 November 2026).

Veyra modelled in 3D (a Blender stand-in with a cloth-simulated poncho, then a Meshy model in `rig/models/`), rigged, animated at v31's timings and rendered side-on to frames: colour with soft occlusion and ink outlines, plus camera-space normals so the game's lights could shade her. The pipeline worked; the result was "not quite working."

- `rig/build_veyra.py`: builds, rigs, animates and renders the stand-in in Blender.
- `rig/build_meshy.py`, `rig/preview_model.py`: the same for the Meshy model.
- `rig/pack.py`: packs the renders into sheets.
- `assets/veyra-rig-*.png`, `veyra-rig.json`: the last packed sheets (idle 12, run 12, jump 7, land 3).

```
python3 -m venv bl && bl/bin/pip install bpy==5.2.2
bl/bin/python rig/build_veyra.py /tmp/veyra     # about 2 minutes on CPU
python3 rig/pack.py /tmp/veyra assets
```

It was wired into the chamber test (`game25d/`, key V) until it was set aside; that code is in git history before the move.
