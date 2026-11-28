"""Create self-contained before/after pair sheets and assert build-only scope."""
import base64
import hashlib
import html
import io
import json
import sys
from pathlib import Path
from PIL import Image, ImageOps

before,after,out=map(Path,sys.argv[1:4])
out.mkdir(parents=True,exist_ok=True)
report=json.loads((after/"crest-normalization.json").read_text(encoding="utf8"))
assert report["reference"]=="dd.svg"
for name in ("dd.svg","style.css","OneSignalSDKWorker.js","push-client.js","push-config.js","match-alert-onboarding.js","manifest.json"):
    assert (before/name).read_bytes()==(after/name).read_bytes(),name
def uri(path):
    if path.suffix==".svg":
        return "data:image/svg+xml;base64,"+base64.b64encode(path.read_bytes()).decode()
    with Image.open(path) as image:
        im=ImageOps.exif_transpose(image).convert("RGBA")
        im.thumbnail((144,144),Image.Resampling.LANCZOS)
        buf=io.BytesIO();im.save(buf,"PNG")
        return "data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode()
reference=uri(before/"dd.svg")
rows=[]
for row in report["rows"]:
    original=before/row["source"];target=after/row["target"]
    assert original.read_bytes()==(after/row["source"]).read_bytes()
    assert original.stat().st_size==row["sourceBytes"],row["source"]
    assert target.stat().st_size==row["targetBytes"],row["target"]
    if row["status"]=="normalized":
        assert row["target"]=="utd-crest-"+hashlib.sha256(target.read_bytes()).hexdigest()[:16]+".webp"
        assert row["after"]["extent"]<=.98
    old,new=uri(original),uri(target)
    def pair(img):
        return '<div class="pair"><img alt="Chizumulu" src="'+reference+'"><span>vs</span><img alt="Opponent" src="'+img+'"></div>'
    rows.append('<article><strong>'+html.escape(row["source"])+'</strong><small>'+html.escape(row["status"])+' · '+format(row["scale"],".3f")+'× · '+str(row["sourceBytes"])+' → '+str(row["targetBytes"])+' B</small><div class="columns"><div>Before'+pair(old)+'</div><div>After'+pair(new)+'</div></div></article>')
for theme in ("light","dark"):
    bg,fg,card=("#f4f6fa","#162238","#fff") if theme=="light" else ("#101722","#f5f7fb","#233047")
    page='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UTD crest comparisons</title><style>*{box-sizing:border-box}body{margin:20px;font:15px system-ui,sans-serif;background:'+bg+';color:'+fg+'}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:12px}article{padding:12px;border-radius:8px;background:'+card+'}strong,small{display:block;overflow-wrap:anywhere}small{margin:6px 0 12px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:8px;text-align:center}.pair{display:flex;align-items:center;justify-content:space-around;gap:4px;background:linear-gradient(110deg,#06417d 50%,#d91e45 50%);color:white;padding:5px 2px;margin-top:4px}.pair img{width: min(68px,42%);aspect-ratio:1;height:auto;object-fit:contain}.pair span{font-size:10px}</style><h1>UTD optical crest comparison</h1><p>Unchanged Chizumulu SVG on the left of every pair. Before and after use identical image boxes. '+str(len(rows))+' raster club assets; opaque backgrounds are not automatically removed.</p><main>'+''.join(rows)+'</main>'
    (out/(theme+".html")).write_text(page,encoding="utf8")
(out/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf8")
print("Crest report: "+json.dumps({"total":len(rows),"normalized":len(report["mapping"]),"statuses":{status:sum(r["status"]==status for r in report["rows"]) for status in sorted(set(r["status"] for r in report["rows"]))},"bytesBefore":sum(r["sourceBytes"] for r in report["rows"]),"bytesAfter":sum(r["targetBytes"] for r in report["rows"])}, ensure_ascii=False))

# Keep exact per-club metrics available in Actions logs as well as the ZIP.
for row in report["rows"]:
    print("Crest detail: "+json.dumps({key:row[key] for key in ("source","target","status","scale","sourceBytes","targetBytes","encoding","maxChannelMeanError")}, ensure_ascii=False))
