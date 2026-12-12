"""Convert the OSM JSON snapshot cited in basis.md to a small local-metre layer."""
import json
import sys
from pathlib import Path

source = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
origin = [103.8437516, 1.273177]
ways = [i for i in source['elements'] if i['type'] == 'way']
nodes = {i['id']: i for i in source['elements'] if i['type'] == 'node'}

def xy(node):
    n = nodes[node]
    return [round(111290 * (n['lon'] - origin[0]), 1), round(110575 * (origin[1] - n['lat']), 1)]

out: dict = dict(origin=origin, credit='© OpenStreetMap contributors · ODbL 1.0',
           date=source.get('osm3s', {}).get('timestamp_osm_base', 'Retrieved 2026-12-13'),
           roads=[], buildings=[], stops=[])
for way in ways:
    tags = way.get('tags', {})
    kind = tags.get('highway', '').split('_')[0]
    if 'building' in tags and way['nodes'][0] == way['nodes'][-1]:
        ring = [xy(n) for n in way['nodes'][:-1]]
        if way['id'] == 1343518026:
            out['podium'] = ring
        elif way['id'] == 1343518031:
            out['shaft'] = ring
        elif len(ring) > 2 and all(max(map(abs, p)) < 565 for p in ring):
            out['buildings'].append(ring)
    elif kind in ('motorway','trunk','primary','secondary','tertiary','residential'):
        width = 11 if kind in ('motorway','trunk','primary') else 7
        out['roads'].append(dict(name=tags.get('name', ''), width=width, p=[xy(n) for n in way['nodes']]))
for i in (410478304,410460026,13987546455,1839626476):
    tags = nodes[i]['tags']
    out['stops'].append(dict(id=i, name=tags['name'], ref=tags['ref'], p=xy(i),
                             kind='Bus' if tags.get('highway') == 'bus_stop' else 'MRT'))
path = Path(__file__).resolve().parents[1] / '01_evidence/output/district.json'
path.write_text(json.dumps(out, separators=(',', ':'), ensure_ascii=False)+'\n', encoding='utf-8')
print(len(out['roads']), 'road lines;', len(out['buildings']), 'context outlines;', len(out['stops']), 'stops')
