"""Pripraví merania staníc SHMÚ pre appku: python3 skript/data.py <výstup> [adresa doterajších dát]

stanice.json  zoznam staníc s posledným meraním a druhom zrážok
h/<id>.json   hodinové teploty za 30 dní
SHMÚ nedovoľuje čítať svoje súbory priamo z webovej stránky, preto ich pripravuje tento skript.
"""
import datetime as D, json, pathlib, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from zoneinfo import ZoneInfo

BASE = "https://opendata.shmu.sk/meteorology/climate/now/data/"
SK, UTC, HOURS = ZoneInfo("Europe/Bratislava"), D.timezone.utc, 24 * 30

def get(url, tries=2):
    for _ in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return json.load(r)
        except Exception as e:
            err = e
    print("chýba", url[-40:], err)

def rows(ts):  # súbory sú pomenované miestnym časom, minúty vnútri sú v UTC
    t = D.datetime.fromtimestamp(ts, SK)
    return (get(BASE + t.strftime("%Y%m%d/aws1min%%20-%%20%Y-%m-%d%%20%H-%M-00.json")) or {}).get("data") or []

def sec(r):
    return int(D.datetime.fromisoformat(r["minuta"]).replace(tzinfo=UTC).timestamp())

def mm(r):  # zrážky za posledných 10 minút
    return round(sum(v for t, v in r.items() if t > max(r) - 600), 2) if r else None

def druh(r):  # 1 sneh, 0 dážď, medzi tým oboje; minúty za poslednú polhodinu
    return round(sum(r.values()) / len(r), 2) if r else None

def main(out, old):
    out = pathlib.Path(out); (out / "h").mkdir(parents=True, exist_ok=True)
    st = json.loads((pathlib.Path(__file__).parent / "stanice.json").read_text())
    now = int(D.datetime.now(UTC).timestamp()); top = now // 3600 * 3600; first = top - (HOURS - 1) * 3600
    T = {s[0]: {} for s in st}
    if old:
        with ThreadPoolExecutor(8) as ex:
            for s, j in zip(st, ex.map(lambda s: get(f"{old}/h/{s[0]}.json", 1), st)):
                if j: T[s[0]] = {j["t0"] + i * 3600: v for i, v in enumerate(j["T"]) if v is not None}
    have = {h for x in T.values() for h in x}
    # najnovšiu hodinu treba prípadne doplniť; diery staršie než 2 dni už SHMÚ nedoplní
    want = [h for h in range(first, top + 1, 3600) if h not in have and (not have or h > min(have))
            and (h > top - 48 * 3600 or not have or h > max(have))]
    with ThreadPoolExecutor(8) as ex:
        for h, data in zip(want, ex.map(rows, want)):
            best = {}
            for r in data:
                d = abs(sec(r) - h)
                if r["ind_kli"] in T and r["t"] is not None and -40 < r["t"] < 45 and d <= 900 and d < best.get(r["ind_kli"], (901,))[0]:
                    best[r["ind_kli"]] = (d, r["t"])
            for k, (_, t) in best.items(): T[k][h] = t
    last, rain, kind = {}, {}, {}
    full = 0
    for k in range(-1, 6):  # posledné meranie, súbor pribúda každých 5 minút a jeho meno môže byť o chvíľu napred
        data = rows(now // 300 * 300 - k * 300)
        full += bool(data)
        for r in data:
            if r["zra_uhrn"] is not None:
                rain.setdefault(r["ind_kli"], {})[sec(r)] = r["zra_uhrn"]
            c = r.get("stav_poc") or 0  # 51-65 mrholenie a dážď, 71-78 a 85-86 sneženie
            if 51 <= c <= 55 or 61 <= c <= 65 or 71 <= c <= 78 or c in (85, 86):
                kind.setdefault(r["ind_kli"], {})[sec(r)] = float(c > 70)
            if r["t"] is not None and -40 < r["t"] < 45 and sec(r) > last.get(r["ind_kli"], (0,))[0]:
                last[r["ind_kli"]] = (sec(r), r["t"])
        if len(last) > 50 and full >= 3: break
    if len(last) < 20 and not have: sys.exit("SHMÚ neposlalo merania")
    for s in st:
        (out / "h" / f"{s[0]}.json").write_text(json.dumps({"t0": first, "T": [T[s[0]].get(h) for h in range(first, top + 1, 3600)]}, separators=(",", ":")))
    (out / "stanice.json").write_text(json.dumps({"at": now, "s": [s + list(last.get(s[0], (None, None))) + [mm(rain.get(s[0])), druh(kind.get(s[0]))] for s in st]}, ensure_ascii=False, separators=(",", ":")))
    print("staníc s meraním", len(last), "hodín stiahnutých", len(want))

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
