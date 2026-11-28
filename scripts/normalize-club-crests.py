"""Normalize only approved club crests in deployment copies; keep sources intact."""
import hashlib
import io
import json
import math
import re
from pathlib import Path
from PIL import Image, ImageOps, ImageChops, ImageStat

# Current league, historic opponents, cup and loan club assets. Never infer from
# arbitrary photos, sponsor images or competition emblems.
CLUBS = """나미테테.webp 다이너모스.png 라이플리.webp 레드라이온즈.png 루베.webp 루비리.webp 마스터즈.png 마이티원더러스.png 마이티타이거즈.png 마푸스타즈.webp 마프코.png 모얄레.png 미툰두.png 방궤.png 불루이글지.png 비전아카데미.webp 빅불렛츠.png 송궤보더.webp 스포르팅.png 시보.png 실버스트라이크즈.png 에우티니.webp 에크와이웨니.png 에크웬데니.webp 에크하야.png 엠방웨니.png 은디란데.webp 은타자.webp 음벨와.webp 음주주해머스.webp 익스트림.webp 젠다.webp 창갈루메.webp 치람보.png 치바비.webp 치사파.png 치티파.png 치폴로폴로.webp 치하메.webp 친테체.webp 칠롭웨.webp 칠룸바.webp 카롱가.png 카무주.png 크렉.png 포모.webp 하드노커즈.png""".split()
# dd.svg renders to a virtually full circle (~78.6% weighted alpha area).
# Preserve its vector source. Cap extent at 98% to avoid edge clipping.
REFERENCE_AREA = .7856
MAX_EXTENT = .98
TOLERANCE = .035

def metrics(image):
    alpha = image.getchannel("A")
    box = alpha.getbbox()
    visible = alpha.point(lambda v: 255 if v >= 16 else 0).getbbox()
    if not box or not visible:
        raise ValueError("Empty crest")
    w,h = image.size
    x,y,r,b = box
    area = sum(i*n for i,n in enumerate(alpha.histogram())) / 255
    return {"width":w,"height":h,"bounds":list(box),"visibleBounds":list(visible),
            "extent":max(r-x,b-y)/max(w,h),"alphaArea":area/max(w,h)**2,
            "transparentFraction":alpha.histogram()[0]/(w*h),
            "centerOffset":max(abs((x+r)/2-w/2),abs((y+b)/2-h/2))/max(w,h)}

def normalize(image):
    m = metrics(image)
    x,y,r,b = m["bounds"]
    crop = image.crop((x,y,r,b))
    if image.getchannel("A").getextrema()[0] == 255:
        return image, "opaque-background-review"
    density = m["alphaArea"] / m["extent"]**2
    desired = min(MAX_EXTENT, math.sqrt(REFERENCE_AREA/density))
    if abs(m["extent"]-desired)<=TOLERANCE and m["centerOffset"]<=TOLERANCE:
        return image, "within-tolerance"
    # Move full nonzero-alpha rectangle onto a centered square; do not resample
    # the artwork, remove opaque backgrounds, or discard faint pixels.
    side = max(1, math.ceil(max(crop.size)/desired))
    canvas = Image.new("RGBA",(side,side))
    canvas.paste(crop,((side-crop.width)//2,(side-crop.height)//2))
    return canvas,"normalized"

def encode_crest(candidate, budget):
    stream=io.BytesIO()
    candidate.save(stream,"WEBP",lossless=True,method=6,exact=True)
    lossless=stream.getvalue()
    with Image.open(io.BytesIO(lossless)) as check:
        assert check.convert("RGBA").tobytes()==candidate.tobytes()
    if len(lossless)<=budget:
        return lossless,"lossless",0
    alpha=candidate.getchannel("A")
    options=[]
    # Existing responsive WebP quality is 88. Prefer higher quality for the
    # normalized full-size fallback; never sacrifice silhouette/alpha.
    for quality in (94,90,88):
        stream=io.BytesIO()
        candidate.save(stream,"WEBP",quality=quality,method=6,alpha_quality=100,exact=True)
        encoded=stream.getvalue()
        with Image.open(io.BytesIO(encoded)) as opened:
            decoded=opened.convert("RGBA")
        if decoded.getchannel("A").tobytes()!=alpha.tobytes():
            continue
        error=max(ImageStat.Stat(ImageChops.difference(candidate.convert("RGB"),decoded.convert("RGB")),alpha).mean)
        if error<=5:
            options.append((encoded,"webp-q"+str(quality),error))
            if len(encoded)<=budget:
                return options[-1]
    return min(options+[(lossless,"lossless",0)],key=lambda v:len(v[0]))

def replace_refs(text, mapping):
    if not mapping:
        return text
    pattern = re.compile(r"""(["'])(\./)?(""" + "|".join(re.escape(n) for n in sorted(mapping,key=len,reverse=True)) + r""")\1""")
    return pattern.sub(lambda m:m[1]+(m[2] or "")+mapping[m[3]]+m[1],text)

def generate(root):
    root=Path(root)
    mapping={}
    rows=[]
    for name in sorted(CLUBS):
        original=root/name
        if not original.is_file():
            raise ValueError("Missing approved crest: "+name)
        original_bytes=original.read_bytes()
        with Image.open(original) as opened:
            if getattr(opened,"is_animated",False):
                raise ValueError("Animated crest needs manual review: "+name)
            image=ImageOps.exif_transpose(opened).convert("RGBA")
        before=metrics(image)
        candidate,status=normalize(image)
        after=metrics(candidate)
        if status=="normalized":
            encoded,encoding,error=encode_crest(candidate,len(original_bytes))
            target="utd-crest-"+hashlib.sha256(encoded).hexdigest()[:16]+".webp"
            (root/target).write_bytes(encoded)
            mapping[name]=target
        else:
            target=name
            encoding,error='original',0
        assert original.read_bytes()==original_bytes
        rows.append({"source":name,"target":target,"status":status,"before":before,
                     "after":after,"scale":after["extent"]/before["extent"],
                     "sourceBytes":len(original_bytes),"targetBytes":(root/target).stat().st_size,
                     "encoding":encoding,"maxChannelMeanError":error})
    # All consumers share the same generated filename (including historic maps
    # and loan/cup fields). Exact quoted local paths only; no global substring
    # substitutions, remote URLs, CSS dimensions, or source edits.
    references={}
    for path in sorted(root.iterdir()):
        if not path.is_file() or path.suffix not in (".js",".html",".css") or path.name.startswith("push-") or path.name=="OneSignalSDKWorker.js":
            continue
        text=path.read_text(encoding="utf8")
        changed=replace_refs(text,mapping)
        if changed!=text:
            path.write_text(changed,encoding="utf8")
            references[path.name]=[name for name,target in mapping.items() if target in changed]
    used=set(n for names in references.values() for n in names)
    if used!=set(mapping):
        raise ValueError("Unmapped crest consumers: "+str(sorted(set(mapping)-used)))
    report={"reference":"dd.svg","referenceArea":REFERENCE_AREA,"mapping":mapping,"rows":rows,"references":references}
    (root/"crest-normalization.json").write_text(json.dumps(report,ensure_ascii=False,sort_keys=True),encoding="utf8")
    print("Crest normalization: "+json.dumps({"total":len(rows),"normalized":len(mapping),"references":references},ensure_ascii=False))
    return report

if __name__=="__main__":
    import sys
    generate(sys.argv[1])
