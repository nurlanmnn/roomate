#!/bin/sh
# Renders every store picture from the HTML in this folder. Needs Google Chrome and Python with Pillow.
cd "$(dirname "$0")" || exit 1
T=$(mktemp -d)
shot(){ "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$T/$1" --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size="$2" --virtual-time-budget=4000 --screenshot="$T/$1.png" "file://$PWD/$1.html" >/dev/null 2>&1; }
shot screenshots 7236,2622 & shot header 3840,1646 & shot search 3840,2560 & wait
python3 - "$T" <<'P'
import sys
from PIL import Image
T=sys.argv[1]
im=Image.open(T+'/screenshots.png').convert('RGB')
assert im.size==(7236,2622),im.size
names=['01-know-who-owes-what','02-split-a-bill','03-settle-up','04-shopping-list','05-whose-turn','06-every-expense']
s=Image.new('RGB',(2030,717),'#fff')
for i,n in enumerate(names):
    t=im.crop((i*1206,0,i*1206+1206,2622));t.save(f'../screenshots/{n}.jpg',quality=93,subsampling=0);s.paste(t.resize((330,717),Image.LANCZOS),(i*340,0))
s.save('../screenshots/overview.png')
for n,z in (('header',(3840,1646)),('search',(3840,2560))):
    i=Image.open(f'{T}/{n}.png').convert('RGB');assert i.size==z,i.size;i.save(f'../creative/{n}.png')
P
