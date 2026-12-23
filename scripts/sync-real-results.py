import json
import urllib.request
import unicodedata
import datetime as dt
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data.json"
OUTPUT = ROOT / "real-results.json"
CACHE = ROOT / "real-results-cache.json"

data = json.loads(DATA.read_text())
season = data["season"]

LEAGUES = {
    "sl": "tur.1",
    "ucl": "uefa.champions"
}

ALIASES = [
    ["Gençlerbirliği", "Genclerbirligi"],
    ["Amed SK", "Amedspor", "Amed"],
    ["Çorum FK", "Corum FK", "Çorum"],
    ["Erzurum FK", "Erzurumspor FK", "Erzurumspor"],
    ["Başakşehir", "Istanbul Basaksehir", "RAMS Başakşehir"],
    ["Çaykur Rizespor", "Rizespor", "Caykur Rizespor"],
    ["Gaziantep FK", "Gaziantep"],
    ["Konyaspor", "Torku Konyaspor"],
    ["Bayern Münih", "Bayern Munich", "Bayern München"],
    ["PSG", "Paris Saint-Germain", "Paris Saint Germain"],
    ["AS Roma", "Roma"],
    ["Inter", "Internazionale", "Inter Milan"],
    ["Sporting CP", "Sporting Lisbon"],
    ["Bodø/Glimt", "Bodo/Glimt", "Bodo Glimt"],
    ["VfB Stuttgart", "Stuttgart"],
    ["RC Lens", "Lens"],
    ["Lille", "LOSC Lille"],
    ["Como", "Como 1907"],
    ["Sabah FK", "Sabah"],
    ["Slavia Prag", "Slavia Prague", "Slavia Praha"],
    ["AEK Athens", "AEK Atina"],
    ["Slovan Bratislava", "SK Slovan Bratislava"],
    ["Viking FK", "Viking"],
    ["LASK", "LASK Linz"],
    ["PSV", "PSV Eindhoven"],
    ["Atlético Madrid", "Atletico Madrid"],
    ["Manchester United", "Man United", "Man Utd"],
    ["Manchester City", "Man City"],
    ["Borussia Dortmund", "Dortmund"]
]

def norm(s):
    s = str(s).casefold().replace("ı","i").replace("ø","o")
    s = unicodedata.normalize("NFKD", s)
    return "".join(c for c in s if c.isascii() and c.isalnum())

alias_map = {
    norm(name): norm(group[0])
    for group in ALIASES
    for name in group
}

def team(s):
    n = norm(s)
    return alias_map.get(n,n)

def read(path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text())

def write(path, value):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(
        json.dumps(value, ensure_ascii=False, indent=2,
                   sort_keys=True) + "\n"
    )
    tmp.replace(path)

cache = read(CACHE, {})
if cache.get("season") != season:
    cache = {"season":season, "days":{}}

days = cache.setdefault("days", {})

today = dt.datetime.now(dt.timezone.utc).date()
year = int(str(season)[:4])
start = dt.date(year,8,1)
recent = today - dt.timedelta(days=7)

def fetch(code, day):
    url = (
        "https://site.api.espn.com/apis/site/v2/sports/"
        "soccer/" + code + "/scoreboard?dates=" +
        day.strftime("%Y%m%d")
    )
    req = urllib.request.Request(
        url, headers={"User-Agent":"Mozilla/5.0"}
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        body = json.load(r)

    if not isinstance(body.get("events"), list):
        raise ValueError("Invalid ESPN response")

    rows = []

    for e in body["events"]:
        se = e.get("season") or {}
        if se.get("year") != year:
            continue

        if code == "uefa.champions":
            if se.get("slug") != "league-phase":
                continue

        status = e.get("status",{}).get("type",{})
        if not status.get("completed"):
            continue
        if status.get("name") != "STATUS_FULL_TIME":
            continue

        competitions = e.get("competitions",[])
        if len(competitions) != 1:
            continue

        sides = {
            t.get("homeAway"):t
            for t in competitions[0].get("competitors",[])
        }

        if "home" not in sides or "away" not in sides:
            continue

        h,a = sides["home"],sides["away"]

        try:
            hg,ag = int(h["score"]),int(a["score"])
            hn = h["team"]["displayName"]
            an = a["team"]["displayName"]
        except (KeyError,ValueError,TypeError):
            continue

        if min(hg,ag) < 0:
            continue

        if not e.get("id"):
            continue

        rows.append({
            "id":str(e["id"]),
            "home":hn,
            "away":an,
            "homeGoals":hg,
            "awayGoals":ag,
            "date":e.get("date"),
            "status":"finished",
            "source":"ESPN"
        })

    return rows

requests = 0
errors = 0

for key,code in LEAGUES.items():
    day = start

    while day <= today:
        cache_key = key + ":" + day.isoformat()

        if cache_key not in days or day >= recent:
            try:
                days[cache_key] = fetch(code,day)
                requests += 1
                if days[cache_key]:
                    print(cache_key, len(days[cache_key]), flush=True)
            except Exception as e:
                errors += 1
                print("WARNING:",cache_key,str(e),flush=True)

            time.sleep(0.35)

        day += dt.timedelta(days=1)

    write(CACHE,cache)

output = {"season":season,"matches":{}}

for key,league in data["leagues"].items():
    if key not in LEAGUES:
        continue

    events = {}

    for k,rows in days.items():
        if k.startswith(key+":"):
            for r in rows:
                events[r["id"]] = r

    real_index = {}
    for r in events.values():
        pair = (team(r["home"]),team(r["away"]))
        real_index.setdefault(pair,[]).append(r)

    sim_index = {}
    for m in league["matches"]:
        pair = (team(m["home"]),team(m["away"]))
        sim_index.setdefault(pair,[]).append(m)

    matched = 0
    hits = 0

    for pair,matches in sim_index.items():
        candidates = real_index.get(pair,[])

        if len(matches)!=1 or len(candidates)!=1:
            continue

        m,r = matches[0],candidates[0]

        if m.get("status")!="finished":
            continue

        output["matches"][m["id"]] = {
            **r,
            "home":m["home"],
            "away":m["away"],
            "week":m["week"],
            "league":key
        }

        matched += 1

        if (m["homeGoals"],m["awayGoals"]) == (
            r["homeGoals"],r["awayGoals"]
        ):
            hits += 1
            print("HIT:",key,m["week"],m["home"],
                  m["homeGoals"],"-",m["awayGoals"],
                  m["away"])

    print("LEAGUE:",key,
          "REAL:",len(events),
          "MATCHED:",matched,
          "HITS:",hits)

if not output["matches"]:
    raise SystemExit("No verified matches. Existing results preserved.")

previous = read(OUTPUT, {})
if previous.get("season")==season:
    old_ids = set(previous.get("matches",{}))
    if old_ids - set(output["matches"]):
        raise SystemExit(
            "Existing matches missing from new results. "
            "Previous results preserved."
        )

write(OUTPUT,output)

print("REQUESTS:",requests)
print("ERRORS:",errors)
print("COMPARED:",len(output["matches"]))
print("REAL RESULTS SYNC: OK")
