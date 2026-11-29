# python3 tools/contrast-check.py  (after node tools/contrast-test.mjs): edge contrast of every tappable control
import json
from PIL import Image
D=json.load(open('/tmp/ct/scenes.json'))
def lum(c):
    f=lambda v:(v/255/12.92) if v/255<=.03928 else ((v/255+.055)/1.055)**2.4
    return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])
def cr(a,b):
    x,y=lum(a),lum(b); return (max(x,y)+.05)/(min(x,y)+.05)
bad=[];tot=0
for sc in D['OUT']:
    im=Image.open(sc['f']).convert('RGB'); W,H=im.size
    for e in sc['els']:
        tot+=1
        if e["bw"]<0.9: bad.append(f"{sc['tag']}: '{e['t']}' ({e['cls']}) NO border"); continue
        cx=int((e['x']+e['w']/2)*2); y0=int(e['y']*2)
        out=im.getpixel((cx,max(0,y0-6)))
        band=[im.getpixel((cx,y)) for y in range(max(0,y0-2),min(H,y0+7))]
        c=max(cr(p,out) for p in band); cf=cr(im.getpixel((cx,int((e['y']+e['h']/2)*2))),out)
        if c<3 and cf<3: bad.append(f"{sc['tag']}: '{e['t']}' ({e['cls']}) edge {c:.2f}:1, fill {cf:.2f}:1")
print('controls',tot,'problems',len(bad)); [print(' -',b) for b in bad[:60]]
