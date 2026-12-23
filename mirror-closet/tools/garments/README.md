# Garment models

The scripts that made `public/wear/`. The app does not need them to run.

They expect a working folder with the scripts in `work/`, and these sources beside it:

- `mh/`: a clone of github.com/makehumancommunity/makehuman (body)
- `deb/x/`: the unpacked Ubuntu package `makehuman-data` 1.1.1 (clothes and rig)
- `kh/`: the `Models/MaterialsVariantsShoe` folder of github.com/KhronosGroup/glTF-Sample-Assets (sneakers)

With Python packages `bpy`, `numpy`, `scipy` and `pillow`, from that folder:

```sh
python work/man.py              # mannequin
python work/build.py blazer     # one garment; repeat for each type
python work/export.py OUTPUT    # all models, textures and index.json
```

`export.py` also works out, for each vertex, which garments cover it. The app hides those parts, so nothing pokes through. After changing one garment, export them all.
