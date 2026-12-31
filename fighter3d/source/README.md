# Apex Duel source

Game code: `npm install`, then `sh build.sh` (writes ../fighter3d.js).

Fighter models (only needed to change a design; needs Python with numpy, scipy, Pillow):

    cd tools
    git clone https://github.com/makehumancommunity/mpfb2
    python3 build.py            # all 15, or: python3 build.py ryuzen kael

Designs are in tools/designs.py. tools/skeleton.glb supplies the animation skeleton.
