"""Pripraví výstrahy SHMÚ pre appku: python3 skript/vystrahy.py <výstup.json> [adresa doterajšieho súboru]

Zdroj je MeteoAlarm (CC BY 4.0), lebo otvorené dáta SHMÚ výstrahy niekedy celé dni neobnovia
a ani jeden z nich nedovoľuje čítanie priamo z webovej stránky.
Keď sa stiahnutie nepodarí, ostane doterajší súbor aj s pôvodným časom overenia.
"""
import datetime as D, json, pathlib, re, sys, time, urllib.request

URL = "https://feeds.meteoalarm.org/api/v1/warnings/feeds-slovakia"

def get(url):
    with urllib.request.urlopen(url, timeout=40) as r:
        return json.load(r)

def sec(s):
    return int(D.datetime.fromisoformat(s.replace("-00:00", "+00:00")).timestamp())

def text(s):  # riadky v odseku sú len zalomené, odseky delí prázdny riadok
    return "\n".join(re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", s or "") if p.strip())

def clean(feed, now):
    out = {}
    for w in feed["warnings"]:
        a = w["alert"]
        if a.get("status") != "Actual" or a.get("msgType") == "Cancel": continue
        i = next((i for i in a["info"] if i["language"].startswith("sk")), a["info"][0])
        P = {p["valueName"]: p["value"] for p in i.get("parameter", [])}
        level = int(P["awareness_level"].split(";")[0]) - 1  # 1 žltá, 2 oranžová, 3 červená
        start, end = sec(i.get("onset") or i.get("effective") or a["sent"]), sec(i["expires"])
        if end <= now or level < 1: continue
        for ar in i["area"]:
            ids = [g["value"] for g in ar.get("geocode", []) if g["valueName"] == "EMMA_ID"]
            t = {"e": i["event"], "l": level, "a": start, "b": end, "h": text(i.get("headline")),
                 "x": text(i.get("description")).replace("V okrese " + ar["areaDesc"], "V okrese @"), "i": text(i.get("instruction"))}
            o = out.setdefault(json.dumps(t, sort_keys=True), {**t, "o": []})["o"]
            o += [k for k in ids if k not in o]
    return sorted(out.values(), key=lambda t: (-t["l"], t["a"]))

def main(out, old):
    now, res = int(time.time()), None
    for n in range(3):
        try:
            res = {"at": now, "w": clean(get(URL), now)}; break
        except Exception as e:
            print("MeteoAlarm:", repr(e)); time.sleep(5 * n)
    if not res and old:
        try: res = get(old)
        except Exception as e: print("ani starý súbor:", repr(e))
    if not res: return print("výstrahy chýbajú")
    p = pathlib.Path(out); p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")))
    print("výstrahy overené pred", now - res["at"], "s:", [(w["e"], w["l"], len(w["o"])) for w in res["w"]])

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
