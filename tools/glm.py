#!/usr/bin/env python3
"""Rayos GLM del GOES-19 (NOAA, datos abiertos en AWS) de los últimos 20 minutos sobre Mendoza.
Salida (stdout): {"t": epoch_ms, "flashes": [[lat, lon, edad_min], ...]}"""
import concurrent.futures, datetime, json, re, sys, urllib.request

BUCKET = "https://noaa-goes19.s3.amazonaws.com"
BBOX = (-37.0, -30.5, -71.5, -65.5)          # sur, norte, oeste, este
WINDOW_MIN = 20


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return r.read()
        except Exception:
            if i == tries - 1:
                raise


def list_keys(now):
    keys = []
    for h in (now - datetime.timedelta(hours=1), now):
        prefix = h.strftime("GLM-L2-LCFA/%Y/%j/%H/")
        xml = get(f"{BUCKET}/?list-type=2&prefix={prefix}").decode()
        keys += re.findall(r"<Key>([^<]+\.nc)</Key>", xml)
    out = []
    for k in keys:
        m = re.search(r"_s(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})", k)
        if not m:
            continue
        y, j, hh, mm, ss = map(int, m.groups())
        start = datetime.datetime(y, 1, 1, hh, mm, ss, tzinfo=datetime.timezone.utc) + datetime.timedelta(days=j - 1)
        age = (now - start).total_seconds() / 60
        if 0 <= age <= WINDOW_MIN:
            out.append((k, age))
    return out


def flashes(path, age):
    """Lee un archivo GLM (de a uno: la librería HDF5 no admite lecturas en paralelo)."""
    import netCDF4, numpy as np
    ds = netCDF4.Dataset(path)
    try:
        lat = np.ma.filled(ds.variables["flash_lat"][:].astype("f8"), np.nan)
        lon = np.ma.filled(ds.variables["flash_lon"][:].astype("f8"), np.nan)
    finally:
        ds.close()
    s, n, w, e = BBOX
    ok = (lat >= s) & (lat <= n) & (lon >= w) & (lon <= e)
    return [[round(float(a), 3), round(float(o), 3), round(age, 1)] for a, o in zip(lat[ok], lon[ok])]


def download(item):
    import os, tempfile
    i, (key, age) = item
    path = os.path.join(tempfile.gettempdir(), f"glm_{i}.nc")
    with open(path, "wb") as f:
        f.write(get(f"{BUCKET}/{key}"))
    return path, age


def main():
    now = datetime.datetime.now(datetime.timezone.utc)
    keys = list_keys(now)
    if not keys:
        sys.exit("No hay archivos GLM recientes")
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        files = list(ex.map(download, enumerate(keys)))
    out, bad = [], 0
    for path, age in files:
        try:
            out += flashes(path, age)
        except Exception as e:
            bad += 1
            print("archivo ilegible:", e, file=sys.stderr)
    if bad == len(files):
        sys.exit("No se pudo leer ningún archivo GLM")
    newest = min(a for _, a in keys)
    print(f"{len(files)} archivos, {len(out)} rayos en la zona", file=sys.stderr)
    json.dump({"t": int((now.timestamp() - newest * 60) * 1000), "files": len(files), "flashes": out[:8000]}, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
