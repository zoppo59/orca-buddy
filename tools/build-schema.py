"""Erzeugt data/settings.json aus dem Quelltext von OrcaSlicer (AGPL-3.0).

Aufruf: python tools/build-schema.py <Ordner mit OrcaSlicer-Quelltext> <Version>
Enthält je Einstellung: deutscher Name, Erklärung, Typ, Grenzen, Auswahlwerte,
Standardwert, Platz in Orcas Menüs und ob sie je Objekt gesetzt werden darf.
"""
import json, re, sys, ast
from pathlib import Path

root, version = Path(sys.argv[1]), sys.argv[2]
lib = root / 'src/libslic3r'
STR = r'"(?:[^"\\]|\\.)*"'

def cstr(s):
    """Fügt C++-Zeichenketten ("a" "b") zu einem Text zusammen."""
    out = ''
    for p in re.findall(STR, s, re.S):
        try: out += json.loads(p.replace("\\'", "'"), strict=False)
        except ValueError: out += p[1:-1]
    return out

# --- deutsche Übersetzungen
po, cur, buf = {}, None, {'msgid': '', 'msgstr': '', 'msgctxt': ''}
fuzzy = False
def flush():
    if buf['msgid'] and buf['msgstr'] and not fuzzy: po.setdefault(buf['msgid'], buf['msgstr'])
for line in (root / 'localization/i18n/de/OrcaSlicer_de.po').read_text('utf8').splitlines() + ['']:
    line = line.strip()
    if not line:
        flush(); buf = {'msgid': '', 'msgstr': '', 'msgctxt': ''}; fuzzy = False; cur = None
    elif line.startswith('#,') and 'fuzzy' in line: fuzzy = True
    elif line.startswith('#'): continue
    else:
        m = re.match(r'(msgid|msgstr|msgctxt|msgid_plural|msgstr\[\d\])\s+(".*")$', line)
        if m: cur = m[1]; buf[cur] = ast.literal_eval(m[2]) if cur in buf else ''
        elif cur in buf and line.startswith('"'): buf[cur] += ast.literal_eval(line)
def de(s): return po.get(s, s)

# --- Optionen aus PrintConfig.cpp (nur FFF, nicht SLA)
src = (lib / 'PrintConfig.cpp').read_text('utf8')
src = re.sub(r'^\s*//.*$', '', src, flags=re.M)
sla = src.find('void PrintConfigDef::init_sla_params')
start = src.find('void PrintConfigDef::init_common_params')
body = src[start:sla if sla > start else None]
adds = list(re.finditer(r'(?:auto\s+(\w+)\s*=\s*)?(?:\bdef\s*=\s*)?this->add(?:_nullable)?\(\s*"(\w+)"\s*,\s*(co\w+)\s*\)', body))
opts, named = {}, {}
for i, m in enumerate(adds):
    var, key, typ = m.groups()
    chunk = body[m.end(): adds[i + 1].start() if i + 1 < len(adds) else m.end() + 4000]
    chunk = re.split(r'\n}\s*\n', chunk)[0]
    o = {'type': typ, 'nullable': '_nullable' in m[0]}
    for f in ('label', 'full_label', 'category', 'tooltip', 'sidetext', 'ratio_over'):
        g = re.search(r'->' + f + r'\s*=\s*((?:L\(|u8|_\(|\(|' + STR + r'|\s|\))+)\s*;', chunk, re.S)
        if g: o[f] = cstr(g[1])
    for f in ('min', 'max'):
        g = re.search(r'->' + f + r'\s*=\s*(-?[\d.]+)f?\s*;', chunk)
        if g: o[f] = float(g[1])
    g = re.search(r'->mode\s*=\s*com(\w+)', chunk); o['mode'] = (g[1] if g else 'Simple').lower()
    o['multiline'] = bool(re.search(r'->multiline\s*=\s*true', chunk))
    o['enum'] = [cstr(x) for x in re.findall(r'enum_values\.(?:push|emplace)_back\((.*?)\)\s*;', chunk, re.S)]
    o['enum_labels'] = [cstr(x) for x in re.findall(r'enum_labels\.(?:push|emplace)_back\((.*?)\)\s*;', chunk, re.S)]
    for f, t in (('enum_values', 'enum'), ('enum_labels', 'enum_labels')):
        g = re.search(f + r'\s*=\s*(\w+)->' + f, chunk)
        if g and g[1] in named and not o[t]: o[t] = list(named[g[1]][t])
        g = re.search(f + r'\s*=\s*\{(.*?)\}\s*;', chunk, re.S)
        if g and not o[t]: o[t] = [cstr(x) for x in re.findall(r'(?:L\()?' + STR, g[1])]
    g = re.search(r'set_default_value\(\s*new\s+(ConfigOption\w+)(?:<\w+>)?\s*[({](.*?)[)}]\s*\)\s*;', chunk, re.S)
    if g:
        raw = g[2].strip().strip('{} ')
        nums = re.fullmatch(r'(-?[\d.]+)f?', raw)
        if g[1].startswith('ConfigOptionFloatOrPercent') or g[1].startswith('ConfigOptionFloatsOrPercents'):
            p = re.match(r'(?:FloatOrPercent\()?(-?[\d.]+),\s*(true|false)', raw)
            if p: o['default'] = p[1].rstrip('.') + ('%' if p[2] == 'true' else '')
        elif raw in ('true', 'false'): o['default'] = '1' if raw == 'true' else '0'
        elif nums: o['default'] = nums[1].rstrip('.') + ('%' if 'Percent' in g[1] else '')
        elif raw.startswith('"'): o['default'] = cstr(raw)
        elif not raw and 'String' in g[1]: o['default'] = ''
    if var: named[var] = o
    named['def'] = o
    if key not in opts: opts[key] = o

# Achsenwerte und Filament-Überschreibungen erzeugt Orca in Schleifen, hier ebenso
for what, en, unit in (('speed', 'Maximum speed', 'mm/s'), ('acceleration', 'Maximum acceleration', 'mm/s²'), ('jerk', 'Maximum jerk', 'mm/s')):
    for ax in 'xyze':
        opts[f'machine_max_{what}_{ax}'] = {'type': 'coFloats', 'nullable': False, 'mode': 'simple', 'multiline': False, 'enum': [], 'enum_labels': [],
            'full_label': f'{en} {ax.upper()}', 'tooltip': f'{en} of the {ax.upper()} axis', 'sidetext': unit, 'min': 0.0}
over = re.search(r'filament_extruder_override_keys = \{(.*?)\};', re.sub(r'//[^\n]*', '', src), re.S)
OVER = re.findall(r'"(\w+)"', over[1])
for k in OVER:
    base = opts.get(k[len('filament_'):])
    if base:
        opts[k] = {**base, 'nullable': True, 'mode': 'simple' if k in ('filament_retraction_length', 'filament_z_hop') else 'advanced'}
        opts[k].pop('default', None)

# --- welche Schlüssel gehören zu welchem Profiltyp, was ist je Objekt erlaubt
preset = (lib / 'Preset.cpp').read_text('utf8')
def keylist(name):
    g = re.search(r's_Preset_' + name + r'\s*\{(.*?)\n?\s*\};', preset, re.S)
    t = re.sub(r'/\*.*?\*/', '', g[1], flags=re.S); t = re.sub(r'//[^\n]*', '', t)
    return re.findall(r'"(\w+)"', t)
kinds = {'process': keylist('print_options'), 'filament': keylist('filament_options'),
         'machine': keylist('printer_options') + keylist('machine_limits_options')}
kinds['filament'] += OVER
g = re.search(r'm_extruder_option_keys = \{(.*?)\};', src, re.S)
kinds['machine'] += re.findall(r'"(\w+)"', re.sub(r'//[^\n]*', '', g[1]))
hpp = (lib / 'PrintConfig.hpp').read_text('utf8')
def cls(name):
    s = hpp.index('    ' + name + ','); e = hpp.index('PRINT_CONFIG_CLASS', s) if 'PRINT_CONFIG_CLASS' in hpp[s:] else None
    return set(re.findall(r'\(\(ConfigOption[^,]*?,\s*(\w+)\s*\)\)', hpp[s:e]))
objkeys = cls('PrintObjectConfig') | cls('PrintRegionConfig')

# --- Menüstruktur aus Tab.cpp
tab = re.sub(r'^\s*//.*$', '', (root / 'src/slic3r/GUI/Tab.cpp').read_text('utf8'), flags=re.M)
place = {}
for kind, fns in (('process', ['TabPrint::build']), ('filament', ['TabFilament::add_filament_overrides_page', 'TabFilament::build']),
                  ('machine', ['TabPrinter::build_fff', 'TabPrinter::build_unregular_pages', 'TabPrinter::build_kinematics_page', 'TabPrinter::append_option_line'])):
    n = 0
    for fn in fns:
        g = re.search(r'\n[^\n]*\b' + fn + r'\([^)]*\)[^{;]*\{(.*?)\n\}', tab, re.S)
        if not g: print('fehlt', fn); continue
        page = group = ''
        for t in re.finditer(r'add_options_page\(\s*(?:L\()?(' + STR + r')|new_optgroup\(\s*(?:L\()?(' + STR + r')|(?:append_single_option_line|get_option)\(\s*(' + STR + r')|"(filament_\w+)"', g[1]):
            if t[1]: page, group = cstr(t[1]), ''
            elif t[2]: group = cstr(t[2])
            else:
                k = cstr(t[3]) if t[3] else t[4]
                if k in opts and (kind, k) not in place:
                    n += 1; place[(kind, k)] = (n, de(page or 'Setting Overrides'), de(group))
pages = {}
out = {}
for kind, keys in kinds.items():
    for k in dict.fromkeys(keys):
        if k not in opts: continue
        o = opts[k]; p = place.get((kind, k))
        e = {'type': o['type'], 'label': de(o.get('full_label') or o.get('label') or '') or k,
             'tip': de(o.get('tooltip', '')), 'unit': de(o.get('sidetext', '')), 'mode': o['mode']}
        if o.get('label') and o.get('full_label'): e['short'] = de(o['label'])
        e['en'] = o.get('full_label') or o.get('label') or k
        for f in ('min', 'max', 'default'):
            if f in o: e[f] = o[f]
        if o['nullable']: e['nullable'] = True
        if o['multiline']: e['multiline'] = True
        if o['enum']:
            lab = o['enum_labels']
            e['enum'] = [[v, de(lab[i]) if i < len(lab) and lab[i] else v] for i, v in enumerate(o['enum'])]
        if p: e['order'], e['page'], e['group'] = p
        if kind == 'process' and k in objkeys: e['object'] = True
        out.setdefault(kind, {})[k] = e
# Orca nennt alle Betttemperaturen gleich; entscheidend ist, für welche Druckplatte sie gelten
PLATES = {'supertack_plate': 'Supertack-Platte', 'cool_plate': 'Kalte Platte', 'textured_cool_plate': 'Strukturierte kalte Platte',
          'eng_plate': 'Technische Platte', 'hot_plate': 'Glatte PEI-Platte', 'textured_plate': 'Strukturierte PEI-Platte'}
for k, n in PLATES.items():
    for end, t in (('_temp', ''), ('_temp_initial_layer', ', erste Schicht')):
        if k + end in out['filament']: out['filament'][k + end]['label'] = f'Druckbett, {n}{t}'
dst = Path(__file__).resolve().parent.parent / 'data/settings.json'
dst.write_text(json.dumps({'orca': version, 'kinds': out}, ensure_ascii=False, separators=(',', ':')), 'utf8')
for k, v in out.items():
    print(k, len(v), 'mit Menüplatz', sum('page' in x for x in v.values()), 'je Objekt', sum('object' in x for x in v.values()),
          'Auswahl ohne Werte', [a for a, x in v.items() if 'Enum' in x['type'] and 'enum' not in x][:20])
    print('  nicht gefunden:', [a for a in kinds[k] if a not in opts][:30])
