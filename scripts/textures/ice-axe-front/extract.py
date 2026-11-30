# Reads the Red Rebel ice axe's mesh and textures from the offline game copy (read only) into a work folder for a render
# (shoot.mjs); nothing of it goes into the repository. python extract.py <game>/EscapeFromTarkov_Data/StreamingAssets/Windows/assets/content/weapons/rebel <work folder>
# The textures are in <that folder>/textures/client_assets.bundle: the same way, Texture2D → <name>.png.
import sys, os, UnityPy
src_dir, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for name in ['weapon_dmm_rebel_adze_axe_container.bundle', 'client_assets.bundle']:
    env = UnityPy.load(os.path.join(src_dir, name))
    for obj in env.objects:
        t = obj.type.name
        if t in ('Mesh', 'Texture2D', 'Material', 'GameObject', 'MeshRenderer', 'SkinnedMeshRenderer', 'MeshFilter'):
            try:
                data = obj.read()
                nm = getattr(data, 'm_Name', getattr(data, 'name', ''))
                print(name[:20], t, nm)
                if t == 'Mesh':
                    with open(os.path.join(out, f'{nm}.obj'), 'w') as f: f.write(data.export())
                elif t == 'Texture2D':
                    data.image.save(os.path.join(out, f'{nm}.png'))
            except Exception as e:
                print('  skip', t, e)
for root, _, files in os.walk(os.path.join(src_dir, 'textures')):
    for f in files: print('textures:', os.path.join(root, f)[len(src_dir):])
