# Packs each assets/<kit>/*.glb into assets/<kit>.json ({name: base64}), because the
# Claude page host can't serve .glb files. Run after adding or removing a model.
import base64, json, os, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
for kit in sorted(os.listdir(root)):
    d = os.path.join(root, kit)
    if not os.path.isdir(d): continue
    out = {f[:-4]: base64.b64encode(open(os.path.join(d, f), 'rb').read()).decode() for f in sorted(os.listdir(d)) if f.endswith('.glb')}
    json.dump(out, open(os.path.join(root, kit + '.json'), 'w'))
    print(kit, len(out), os.path.getsize(os.path.join(root, kit + '.json')))
