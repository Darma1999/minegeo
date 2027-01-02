# Pembanding independen: letak & sistem koordinat citra hasil ekspor menurut GDAL (mesin yang sama dengan QGIS).
# python georef-cek.py <berkas>… → JSON per berkas: { epsg, name, gt, w, h, titik: pusat bercak putih (koordinat dunia) }
import json
import sys
from osgeo import gdal, osr
import numpy as np
gdal.UseExceptions()
out = {}
for p in sys.argv[1:]:
    try:
        d = gdal.Open(p)
        gt = d.GetGeoTransform(can_return_null=True)
        w = d.GetProjection()
        r = {'w': d.RasterXSize, 'h': d.RasterYSize, 'gt': gt, 'wkt': w, 'epsg': None, 'name': None, 'area': d.GetMetadataItem('AREA_OR_POINT')}
        if w:
            s = osr.SpatialReference()
            s.ImportFromWkt(w)
            try:
                s.AutoIdentifyEPSG()
            except Exception:
                pass
            r['epsg'], r['name'] = s.GetAuthorityCode(None), s.GetName()
            r['tm'] = [s.GetProjParm(k, 0.0) for k in ('central_meridian', 'scale_factor', 'false_easting', 'false_northing')]
        r['titik'] = []
        if gt and d.RasterCount >= 3:
            m = (d.GetRasterBand(1).ReadAsArray().astype(float) + d.GetRasterBand(3).ReadAsArray()) / 2
            if d.RasterCount >= 4:
                m = m * (d.GetRasterBand(4).ReadAsArray() > 128)
            H, W = m.shape
            # bercak: kelompok piksel terang (isi banjir sederhana)
            on = m > 150
            seen = np.zeros_like(on)
            for y, x in zip(*np.nonzero(on)):
                if seen[y, x]:
                    continue
                st, L = [(y, x)], []
                seen[y, x] = True
                while st:
                    a, b = st.pop()
                    L.append((a, b))
                    for q, z in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                        if 0 <= q < H and 0 <= z < W and on[q, z] and not seen[q, z]:
                            seen[q, z] = True
                            st.append((q, z))
                    if len(L) > 200000:
                        break
                if len(L) > 200000 or len(L) < 4:
                    continue
                L = np.array(L, float)
                y0, x0 = int(L[:, 0].min()) - 2, int(L[:, 1].min()) - 2
                y1, x1 = int(L[:, 0].max()) + 3, int(L[:, 1].max()) + 3
                y0, x0 = max(0, y0), max(0, x0)
                v = np.clip(m[y0:y1, x0:x1] - 41, 0, None)
                yy, xx = np.mgrid[y0:y0 + v.shape[0], x0:x0 + v.shape[1]]
                c, q = (v * (xx + .5)).sum() / v.sum(), (v * (yy + .5)).sum() / v.sum()
                r['titik'].append([gt[0] + gt[1] * c + gt[2] * q, gt[3] + gt[4] * c + gt[5] * q])
        out[p] = r
    except Exception as e:
        out[p] = {'galat': str(e)}
print(json.dumps(out))
