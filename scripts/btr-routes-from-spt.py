# The BTR's stops, routes, roads and drive times for the app (src/data/btrRoutes.json), from the offline SPT copy on E:
# (owner, 05.12.2026: «по времени пути от точки до точки мы можем узнать… где сейчас едет БТР или где он стоит»).
#   roads:  E:/SPT-photo/btr/<map>-splines.json (MapPathConfig.PathSplines of the game, sampled by the RaidOsPhoto worker)
#   routes: E:/SPT/SPT_Runtime/SPT_Data/database/globals.json config.BTRSettings.MapsConfigs
#   timing: E:/SPT/SPT_Runtime/SPT_Data/database/templates/locationServices.json BTRServerSettings.ServerMapBTRSettings
# Drive times measured in SPT raids override the length-based estimate (length / 8 m/s + the map's turn allowance).
# python scripts/btr-routes-from-spt.py > src/data/btrRoutes.json
import json, math, sys

SPT = 'E:/SPT/SPT_Runtime/SPT_Data/database'
MAPS = {
    'woods': {'game': 'Woods', 'extra': 7, 'measured': {('p5', 'p4'): 36, ('p4', 'p1'): 97, ('p1', 'p2'): 62, ('p2', 'p8'): 141}},
    'streets-of-tarkov': {'game': 'TarkovStreets', 'extra': 15, 'measured': {('p4', 'p3'): 37.5, ('p3', 'p1'): 80, ('p1', 'p2'): 33, ('p2', 'p6'): 44.5}},
}
NAMES = {
    'woods': {'p1': ('Бункер Диких', 'Scav bunker'), 'p2': ('Затопленная деревня', 'Sunken village'), 'p3': ('Развилка', 'Crossroads'),
              'p4': ('Лесопилка', 'Sawmill'), 'p5': ('КПП USEC', 'USEC checkpoint'), 'p6': ('База МЧС', 'Emercom base'),
              'p7': ('Старая лесопилка', 'Old sawmill'), 'p8': ('Депо', 'Depot')},
    'streets-of-tarkov': {'p1': ('Кинотеатр «Родина»', 'Rodina cinema'), 'p2': ('Трамвай', 'Tram'), 'p3': ('Центр города', 'City center'),
              'p4': ('Упавший кран', 'Collapsed crane'), 'p5': ('Бывший БП Диких', 'Old Scav checkpoint'), 'p6': ('Отель «Пайнвуд»', 'Pinewood hotel')},
}
# The stops' places: tarkov.dev's btrStops (the same within a metre as where the BTR stood in the SPT raids).
STOPS = {
    'woods': {'p1': (178, -719), 'p2': (-176, -667), 'p3': (-94, -389), 'p4': (-2, -139), 'p5': (240, -65), 'p6': (-139, 243), 'p7': (-495, -263), 'p8': (-633, 142)},
    'streets-of-tarkov': {'p1': (-147, 403), 'p2': (-225, 236), 'p3': (-4, 203), 'p4': (207, 249), 'p5': (126, 35), 'p6': (-125, 72)},
}
globals_ = json.load(open(f'{SPT}/globals.json', encoding='utf-8'))['config']['BTRSettings']['MapsConfigs']
server = json.load(open(f'{SPT}/templates/locationServices.json', encoding='utf-8'))['BTRServerSettings']['ServerMapBTRSettings']

def thin(points, every=4):
    kept = points[::every]
    if kept[-1] != points[-1]: kept.append(points[-1])
    return [[round(p[0], 1), round(p[2], 1)] for p in kept]

out = {'source': 'SPT (client 0.16.9.5.40743) database and the game\'s own road splines, 05.12.2026; drive times checked against live 1.3.5 logs', 'maps': {}}
for app_id, m in MAPS.items():
    splines = {s['id']: s for s in json.load(open(f"E:/SPT-photo/btr/{m['game']}-splines.json", encoding='utf-8'))}
    cfg = globals_[m['game']]
    srv = server[m['game']]
    def road(a, b):
        i, j = sorted([a, b], key=lambda p: int(p[1:]))
        return splines.get(f's_{i}_{j}'), (i, j) != (a, b)
    stops = {}
    roads = {}
    routes = []
    for r in cfg['pathsConfigurations']:
        if not r['active']: continue
        pts = r['pathPoints']
        legs = [(r['enterPoint'], pts[0])] + list(zip(pts, pts[1:] + pts[:1]))
        for a, b in legs:
            s, reverse = road(a, b)
            if not s: sys.exit(f"no road {a}-{b} on {m['game']}")
            key = '-'.join(sorted([a, b], key=lambda p: int(p[1:])))
            if key not in roads:
                measured = m['measured'].get((a, b)) or m['measured'].get((b, a))
                pts_ = s['points']
                lo, hi = key.split('-')
                anchor = STOPS[app_id].get(lo) or STOPS[app_id].get(hi)
                near = lambda q: math.hypot(q[0] - anchor[0], q[2] - anchor[1])
                # the road's points run from `lo` to `hi`
                if (lo in STOPS[app_id] and near(pts_[-1]) < near(pts_[0])) or (lo not in STOPS[app_id] and near(pts_[0]) < near(pts_[-1])): pts_ = pts_[::-1]
                roads[key] = {'length': round(s['length'], 1), 'seconds': measured or round(s['length'] / srv['MoveSpeed'] + m['extra']), 'measured': bool(measured), 'points': thin(pts_)}
        for p in pts:
            if p not in stops:
                x, z = STOPS[app_id][p]
                stops[p] = {'ru': NAMES[app_id][p][0], 'en': NAMES[app_id][p][1], 'x': x, 'z': z}
        routes.append({'id': r['id'], 'enter': r['enterPoint'], 'stops': pts, 'circles': r['circleCount']})
    out['maps'][app_id] = {
        'spawnSeconds': [srv['SpawnPeriod']['x'], srv['SpawnPeriod']['y']],
        'pauseSeconds': [srv['PauseDurationRange']['x'], srv['PauseDurationRange']['y']],
        'readySeconds': srv['ReadyToDepartureTime'],
        'speed': srv['MoveSpeed'],
        'stops': dict(sorted(stops.items(), key=lambda kv: int(kv[0][1:]))),
        'routes': routes,
        'roads': roads,
    }
json.dump(out, sys.stdout, ensure_ascii=False, separators=(',', ':'))
