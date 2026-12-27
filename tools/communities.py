"""Fetch Census B02001 via Census Reporter or use cached JSON in the given directory."""
import json,sys,subprocess
from pathlib import Path
out=Path(__file__).resolve().parents[1]
cache=Path(sys.argv[1]) if len(sys.argv)>1 else out/'raw'
cache.mkdir(exist_ok=True)
rows=[]
for kind in ('','050','160'):
    f=cache/('pop'+kind)
    if not f.exists():
        geo=kind+'%7C04000US13' if kind else '04000US13'
        subprocess.run(['curl','-fsSL','https://api.censusreporter.org/1.0/data/show/acs2024_5yr?table_ids=B02001&geo_ids='+geo,'-o',str(f)],check=True)
    chunk=json.loads(f.read_text())
    assert chunk['release']['id']=='acs2024_5yr'
    for code,geo in chunk['geography'].items():
        if not code.startswith(kind or '040'):continue
        a=chunk['data'][code]['B02001']
        values=[[a[field]['B0200100'+str(i)] for i in range(1,9)] for field in ('estimate','error')]
        assert sum(values[0][1:])==values[0][0]
        rows.append([code,geo['name'].removesuffix(', GA'),*values])
rows.sort(key=lambda row:(row[0][:3],row[1]))
assert len(rows)==835
(out/'communities.js').write_text('const communities='+json.dumps(rows,separators=(',',':'))+';\n')
