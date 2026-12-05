"""Build pinned Web source list from a local Atlas checkout and cache bounded GitHub archives."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import argparse, hashlib, json, re, subprocess, zipfile

root = Path(__file__).resolve().parents[1]
output = root / "src/renderer/atlas/sources.json"
def collect(atlas):
    catalog = {i["url"].lower() for i in json.loads((output.parent/"catalog.json").read_text())["items"]}
    found = {}
    for name in ["jam-games", "multilingual-games", "community-games", "wikidata-games"]:
        for row in (atlas / "data" / (name + ".jsonl")).read_text().splitlines():
            g = json.loads(row)
            url,rev = g["source_url"],g.get("source_revision","")
            if not re.fullmatch(r"https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", url) or url.lower() not in catalog: continue
            if not re.fullmatch("[a-f0-9]{40}",rev) or g.get("license_id") not in ("MIT","Apache-2.0","BSD-2-Clause","BSD-3-Clause","ISC","CC0-1.0"): continue
            if not ("JavaScript" in g.get("languages",[]) or "Web" in g.get("platforms",[])): continue
            if url.lower().endswith("/gabrielecirulli/2048"): continue
            game = {"id":"web-"+hashlib.sha256(url.lower().encode()).hexdigest()[:12], "title":g["name"],"url":url,"revision":rev,"license":g["license_id"]}
            weight = 0 if name=="jam-games" else 1 if g.get("source_probe",{}).get("gameplay") else 2
            found.setdefault(url.lower(),(weight,game))
    return [v for _,v in sorted(found.values(),key=lambda r:(r[0],r[1]["id"]))]

def download(game):
    if not re.fullmatch(r"web-[a-f0-9]{12}", game["id"]) or not re.fullmatch(r"https://github\.com/[\w.-]+/[\w.-]+",game["url"]) or not re.fullmatch(r"[a-f0-9]{40}",game["revision"]):
        raise ValueError("Invalid pinned source")
    target = args.cache / (game["id"]+".zip")
    if target.is_file() and zipfile.is_zipfile(target):
        with zipfile.ZipFile(target) as z:
            if z.comment.decode(errors="replace")==game["revision"]: return "cached"
    url = "https://codeload.github.com/" + game["url"].split("github.com/")[1] + "/zip/" + game["revision"]
    result = subprocess.run(["curl","-q","-fs","--max-filesize","1800000","--max-time","18","--connect-timeout","6",url],stdout=subprocess.PIPE)
    if result.returncode or len(result.stdout)>1800000: return str(result.returncode)
    target.write_bytes(result.stdout)
    return "ok"

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--atlas",type=Path)
    p.add_argument("--cache",type=Path)
    p.add_argument("--limit",type=int)
    p.add_argument("--offset",type=int,default=0)
    args=p.parse_args()
    if args.atlas:
        games=collect(args.atlas)
        output.write_text(json.dumps(games,ensure_ascii=False,separators=(",",":"))+"\n")
    else: games=json.loads(output.read_text())
    print("Pinned",len(games),flush=True)
    if args.cache:
        args.cache.mkdir(parents=True,exist_ok=True)
        stats={}
        with ThreadPoolExecutor(max_workers=8) as pool:
            for i,res in enumerate(pool.map(download,games[args.offset:][:args.limit]),1):
                stats[res]=stats.get(res,0)+1
                if i%50==0:print(i,stats,flush=True)
        print(stats)
