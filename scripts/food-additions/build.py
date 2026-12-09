#!/usr/bin/env python3
"""
Food additions, December 2026: reads the owner's CSV of 1,548 proposed foods, checks every row
and writes the ones that pass to src/data/library/additions/rows.json, plus a report of what
was added, merged, held and left out (scripts/food-additions/report.json).

Inputs:
  1. the CSV (path as the first argument),
  2. a dump of the current library (second argument), made by
     `DUMP=<file> npx vitest run scripts/food-additions/dump.test.ts --dir scripts`
     (see docs/food-additions.md).

Nothing is estimated here: a row with missing calories, protein, carbs or fat is left out; a
row whose numbers do not add up is kept only when it is a printed label or menu (as printed,
flagged), and left out when it is a recipe estimate.
"""
from __future__ import annotations

import csv
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/data/library/additions/rows.json'
REPORT = ROOT / 'scripts/food-additions/report.json'

CATEGORIES = {
    'bread', 'rice', 'dal', 'sabzi', 'paneer', 'egg', 'chicken', 'meat', 'fish', 'breakfast',
    'south', 'snack', 'sweet', 'drink', 'dairy', 'fruit', 'side', 'basic',
}

# Hold rows checked by hand against a published source (docs/food-additions.md, "Held rows").
# Each is added with the numbers given here, which equal the source; the CSV's own are ignored.
RESOLVED_HOLDS: dict[str, dict] = {}

# The four rows the source matched to an existing food, decided after comparing the numbers.
REVIEWED = {
    # The databank's entry is a thin dal (54 kcal/100 g); the row is a home-style tempered dal
    # (120 kcal, 4/4/9 checks): a different preparation, added with its own name.
    'mt-ind-whole-masoor-dal': ('add', None, 'thicker home-style dal with tadka, 120 vs 54 kcal'),
    # Same numbers as the existing record (129.5 kcal, same macros): one food, more names.
    'mt-ind-bread-poha': ('alias', 'indb-BFP042', 'identical values to Bread upma'),
    'mt-ind-homemade-full-fat-curd': ('alias', 'curd', 'identical values to Curd'),
    'mt-ind-sa-rep-smoked-pork': ('alias', 'smoked-pork', 'identical values to Smoked pork'),
}

# Rows whose estimate is replaced by a published table (docs/food-additions.md, "Sources").
# Gopalan et al., Nutritive Value of Indian Foods (NIN, 2004), fruits table, as listed per 100 g.
VALUE_FIX = {
    'mt-ind-ber-indian-jujube': {'kcal': 74, 'p': 1, 'c': 17, 'f': 0, 'fibre': None, 'source': 'reference',
                                 'note': 'Nutritive Value of Indian Foods (NIN 2004): Zizyphus, per 100 g edible portion'},
}

# Foods the brief asked to be findable that neither the library nor the file had as loggable foods.
EXTRA_ROWS = [
    {
        'id': 'nvif-rice-flakes-dry', 'name': 'Rice flakes, dry (poha)', 'brand': '', 'category': 'basic',
        'region': 'all', 'diet': 'veg', 'jain': 'true', 'source': 'reference', 'kcal_per_100g': '346',
        'protein_g': '7', 'carbs_g': '77', 'fat_g': '1', 'fibre_g': '1', 'default_amount': '50',
        'units': 'g', 'piece_g': '', 'piece_name': '', 'serving_g': '',
        'aliases': 'dry poha|raw poha|chira|chura|chivda raw|avalakki|aval|atukulu|beaten rice|flattened rice',
        'dataset': 'audit', 'measure_basis': 'g', 'serving_1_name': '', 'serving_1_amount': '', 'serving_1_kcal': '',
        'serving_2_name': '', 'serving_2_amount': '', 'serving_2_kcal': '', 'serving_3_name': '',
        'serving_3_amount': '', 'serving_3_kcal': '', 'serving_source': 'reference',
        'serving_note': 'Nutritive Value of Indian Foods (NIN 2004): rice flakes, per 100 g',
        'action': 'add_after_review', 'existing_id': '',
    },
]

# Rows whose diet in the CSV is wrong for the dish as usually made (docs/food-additions.md).
DIET_FIX = {
    # Frangipane (almond cream) is made with eggs.
    'mt-ind-almond-croissant': 'egg',
    # Cinnamon roll dough is an enriched dough with egg in standard recipes.
    'mt-ind-cinnamon-roll': 'egg',
}

NONVEG_WORDS = re.compile(
    r"\b(chicken|mutton|lamb|fish|prawns?|shrimps?|crab|pork|bacon|ham|salami|pepperoni|beef|"
    r"keema|meat|tuna|sausages?|anchov\w*|sardines?|squid|surimi|turkey|duck)\b",
    re.I,
)
# Names that carry a meat word but are vegetarian: soya keema, veg kebab, a cooking paste
# made for chicken.
VEG_KEEMA = re.compile(r'\b(soya|veg|veggie|paneer|mushroom|falafel|cooking paste)\b', re.I)
EGG_WORDS = re.compile(r'\b(egg|eggs|omelette|omelet|anda)\b', re.I)
NOT_EGG = re.compile(r'\b(eggless|egg[- ]free|eggplant|vegan)\b', re.I)

# Rows the name check matched to a library food that is a different food (checked by hand).
FORCE_ADD = {
    'mt-ind-plain-toor-dal-without-tadka': 'boiled dal with no tempering, not dal tadka',
    'mt-ind-indian-chicken-breast-curry': 'a curry, not plain cooked chicken',
    'mt-ind-ber-indian-jujube': 'Indian ber (Ziziphus mauritiana), not the Chinese jujube',
    'mt-ind-raw-mango': 'green mango, not ripe mango',
}
JAIN_NO = re.compile(r'\b(onion|pyaaz|pyaz|garlic|lahsun|potato|aloo|alu|carrot|gajar|beetroot|radish|mooli|ginger)\b', re.I)


def norm(s: str) -> str:
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    s = s.replace('&', ' and ').replace("'", '').replace('’', '')
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    return ' '.join(s.split())


COUNT = re.compile(r'\b\d+\s*(pc|pcs|piece|pieces)\b', re.I)
FILLER = {
    'plain', 'cooked', 'steamed', 'boiled', 'homemade', 'fresh', 'whole', 'regular', 'simple',
    'basic', 'indian', 'style', 'with', 'and', 'the', 'a', 'of', 'curry', 'sabzi', 'sabji',
}


def plain(s: str) -> str:
    words = [w for w in norm(re.sub(r'\(.*?\)', ' ', s)).split() if w and w not in FILLER]
    words = [w[:-1] if len(w) > 3 and w.endswith('s') and not w.endswith('ss') else w for w in words]
    return ' '.join(sorted(words))


def brand_key(brand: str, name: str) -> tuple[str, str]:
    b = norm(brand)
    n = norm(COUNT.sub(' ', name))
    for w in (b, b.split()[0] if b else ''):
        if w and n.startswith(w + ' '):
            n = n[len(w) + 1:]
    n = re.sub(r'\b(the|a|of|with|and)\b', ' ', n)
    return (b.split()[0] if b else '', ' '.join(sorted(n.split())))


def num(v: str) -> float | None:
    v = (v or '').strip()
    if v == '':
        return None
    try:
        return float(v)
    except ValueError:
        return None


def plural(word: str) -> str:
    """'sub' -> 'subs', 'pack (dry)' -> 'packs (dry)', 'patty' -> 'patties'."""
    m = re.match(r'^(.*?)(\s*\(.*\))?$', word)
    head, tail = m.group(1), m.group(2) or ''
    parts = head.split(' ')
    last = parts[-1]
    if last.endswith(('ss', 'x', 'ch', 'sh')):
        last = last + 'es'
    elif last.endswith('s') or last in ('ml', 'g', 'kg', 'l', 'tbsp', 'tsp'):
        pass
    elif last.endswith('y') and len(last) > 1 and last[-2] not in 'aeiou':
        last = last[:-1] + 'ies'
    else:
        last = last + 's'
    return ' '.join(parts[:-1] + [last]) + tail


def energy_gap(k: float, p: float, c: float, f: float, fib: float | None) -> float:
    """How far the stated calories are from 4/4/9, the closest of two carb conventions."""
    total = 4 * p + 4 * c + 9 * f
    gaps = [abs(k - total)]
    if fib:
        # Carbs that include fibre: fibre counted at 2 kcal/g (EU and Codex convention).
        gaps.append(abs(k - (4 * p + 4 * max(c - fib, 0) + 2 * fib + 9 * f)))
        # Carbs given as available carbs: fibre on top at 2 kcal/g.
        gaps.append(abs(k - (total + 2 * fib)))
    return min(gaps)


def energy_ok(k: float, gap: float) -> bool:
    return gap <= max(12.0, 0.15 * k)


SERVING_WORD = re.compile(r'^1\s+([a-z][a-z \-]*?)(?:\s*\(.*\))?$', re.I)


def build(csv_path: str, library_path: str) -> None:
    rows = list(csv.DictReader(open(csv_path, encoding='utf-8')))
    rows += EXTRA_ROWS
    library = json.load(open(library_path))
    # The additions themselves (when the dump was made with them loaded) are not the library.
    own = {r['id'] for r in rows if r['action'] != 'update_existing_aliases'}
    library = [f for f in library if f['id'] not in own and not f.get('retired')]
    report: dict[str, list] = defaultdict(list)

    lib_by_id = {f['id']: f for f in library}
    lib_brand = defaultdict(list)
    lib_plain: dict[str, dict] = {}
    for f in library:
        if f['brand']:
            lib_brand[brand_key(f['brand'], f['name'])].append(f)
        elif f['source'] in ('label', 'chain'):
            lib_brand[brand_key(f['name'].split(' ')[0], f['name'])].append(f)
        elif f['source'] not in ('label', 'chain'):
            for n in [f['name'], *f['aliases']]:
                lib_plain.setdefault(plain(n), f)

    out: list[dict] = []
    seen_brand: dict[tuple, dict] = {}
    seen_plain: dict[str, dict] = {}
    alias_merge: dict[str, list[str]] = defaultdict(list)

    def leave(row, why, kind='excluded'):
        report[kind].append({'id': row['id'], 'name': row['name'], 'why': why})

    for row in rows:
        action = row['action']
        rid = row['id']
        if action == 'update_existing_aliases':
            target = row['existing_id']
            if target not in lib_by_id:
                leave(row, f'existing id {target} not in the library')
                continue
            known = {norm(a) for a in lib_by_id[target]['aliases']} | {norm(lib_by_id[target]['name'])}
            add = [a.strip() for a in row['aliases'].split('|') if a.strip() and norm(a) not in known]
            add = [a for a in add if norm(a) != norm(row['name'])] + (
                [row['name']] if norm(row['name']) not in known else []
            )
            alias_merge[target] += add
            report['aliases_merged'].append({'id': target, 'from': rid, 'aliases': add})
            continue
        if action == 'review_existing_match':
            decision = REVIEWED.get(rid)
            if decision is None:
                leave(row, 'review_existing_match with no decision', 'held')
                continue
            if decision[0] == 'alias':
                target = decision[1]
                known = {norm(a) for a in lib_by_id[target]['aliases']} | {norm(lib_by_id[target]['name'])}
                add = [a.strip() for a in [row['name'], *row['aliases'].split('|')] if a.strip() and norm(a) not in known]
                alias_merge[target] += add
                report['aliases_merged'].append({'id': target, 'from': rid, 'aliases': add, 'why': decision[2]})
                continue
            report['reviewed_distinct'].append({'id': rid, 'name': row['name'], 'existing': row['existing_id'], 'why': decision[2]})
        if action == 'hold_for_validation' and rid not in RESOLVED_HOLDS:
            leave(row, row['serving_note'] or 'held for validation in the source', 'held')
            continue

        vals = RESOLVED_HOLDS.get(rid) or VALUE_FIX.get(rid) or {}
        if vals.get('source'):
            row = {**row, 'source': vals['source'], 'serving_note': vals.get('note', row['serving_note'])}
            report['values_replaced'].append({'id': rid, 'name': row['name'], 'by': vals.get('note')})
        k = vals.get('kcal', num(row['kcal_per_100g']))
        p = vals.get('p', num(row['protein_g']))
        c = vals.get('c', num(row['carbs_g']))
        f = vals.get('f', num(row['fat_g']))
        fib = vals.get('fibre', num(row['fibre_g']))
        if None in (k, p, c, f):
            leave(row, 'calories, protein, carbs or fat missing')
            continue
        if min(k, p, c, f) < 0 or k > 900 or p + c + f > 102 or (fib or 0) > 60:
            leave(row, f'impossible values ({k} kcal, {p} P, {c} C, {f} F per 100)')
            continue
        gap = energy_gap(k, p, c, f, fib)
        printed = False
        if not energy_ok(k, gap):
            if row['source'] in ('label', 'chain'):
                printed = True  # kept exactly as printed, flagged on the food page
                report['printed_kcal'].append({'id': rid, 'name': row['name'], 'kcal': k, 'gap': round(gap, 1)})
            else:
                leave(row, f'calories ({k}) do not match 4/4/9 of the macros (gap {gap:.0f} kcal)')
                continue

        diet = DIET_FIX.get(rid, row['diet'])
        name = row['name'].strip()
        if diet == 'veg' and NONVEG_WORDS.search(name) and not VEG_KEEMA.search(name):
            leave(row, f'diet says veg but the name says otherwise: {name}')
            continue
        if diet == 'veg' and EGG_WORDS.search(name) and not NOT_EGG.search(name):
            diet = 'egg'
            report['diet_fixed'].append({'id': rid, 'name': name, 'diet': 'egg'})
        if rid in DIET_FIX:
            report['diet_fixed'].append({'id': rid, 'name': name, 'diet': diet})
        jain = row['jain'] == 'true' and diet == 'veg' and not JAIN_NO.search(name)

        category = row['category'] if row['category'] in CATEGORIES else 'snack'
        brand = row['brand'].strip() or None
        liquid = row['measure_basis'] == 'ml'

        # Duplicates: the same product already in the library or earlier in the file.
        if brand:
            key = brand_key(brand, name)
            hit = lib_brand.get(key)
            if hit:
                same = [h for h in hit if abs(h['per100']['kcal'] - k) <= max(3, 0.03 * k)]
                if same:
                    report['duplicates_library'].append(
                        {'id': rid, 'name': name, 'existing': same[0]['id'], 'existing_name': same[0]['name']}
                    )
                    continue
            twin = seen_brand.get(key)
            if twin is not None and abs(twin['kcal'] - k) <= max(3, 0.03 * k):
                report['duplicates_csv'].append({'id': rid, 'name': name, 'kept': twin['id']})
                continue
        else:
            pk = plain(name)
            hit = lib_plain.get(pk) or next((lib_plain[plain(a)] for a in row['aliases'].split('|') if a.strip() and plain(a) in lib_plain), None)
            if hit is not None and action != 'review_existing_match' and rid not in FORCE_ADD:
                report['duplicates_library'].append(
                    {'id': rid, 'name': name, 'existing': hit['id'], 'existing_name': hit['name']}
                )
                continue
            if pk in seen_plain:
                report['duplicates_csv'].append({'id': rid, 'name': name, 'kept': seen_plain[pk]['id']})
                continue

        # Portions.
        piece_g = num(row['piece_g'])
        serving_g = num(row['serving_g'])
        piece_name = row['piece_name'].strip() or None
        servings = []
        for i in (1, 2, 3):
            sname = row[f'serving_{i}_name'].strip()
            amount = num(row[f'serving_{i}_amount'])
            skcal = num(row[f'serving_{i}_kcal'])
            if not sname or not amount or amount <= 0:
                continue
            ok = skcal is None or abs(skcal - k * amount / 100) <= max(3, 0.05 * skcal)
            if not ok:
                report['servings_dropped'].append(
                    {'id': rid, 'name': name, 'serving': sname, 'kcal': skcal, 'expected': round(k * amount / 100)}
                )
                continue
            servings.append([sname, amount])

        if piece_g is not None and not (0 < piece_g <= 3000):
            piece_g = None
        if serving_g is not None and not (0 < serving_g <= 3000):
            serving_g = None
        if piece_name and piece_name.lower() in ('serving', 'portion') and piece_g == serving_g:
            piece_g = None  # a "serving" called a piece: keep it as a serving

        # Count variants: "KFC Hot & Crispy Leg 3 pc" is the leg by the piece.
        counted = COUNT.search(name)
        if brand and counted:
            first = servings[0] if servings else None
            name = re.sub(r'\s{2,}', ' ', COUNT.sub(' ', name)).strip()
            if first and re.match(r'^1\s', first[0]):
                piece_g = first[1]
                m = re.match(r'^1\s+(.*)$', first[0])
                piece_name = m.group(1).strip() if m else piece_name
                piece_name = re.sub(r'^chicken piece$', 'piece', piece_name or '')

        # One serving word from the first serving when the row has neither a piece nor a serving.
        if piece_g is None and serving_g is None and servings:
            m = SERVING_WORD.match(servings[0][0])
            if m and not liquid:
                piece_g = servings[0][1]
                piece_name = m.group(1).strip()
            else:
                serving_g = servings[0][1]

        if piece_g and serving_g and abs(piece_g - serving_g) < 0.5:
            serving_g = None  # one portion offered twice
        units: list[str] = []
        if piece_g:
            units.append('piece')
        if serving_g:
            units.append('serving')
        units.append('ml' if liquid else 'g')
        if 'piece' in units or 'serving' in units:
            default = 1
        else:
            default = num(row['default_amount']) or 100

        serving_name = None
        if serving_g and liquid and servings:
            m = SERVING_WORD.match(servings[0][0])
            if m:
                serving_name = m.group(1).strip()
        elif serving_g and servings:
            m = SERVING_WORD.match(servings[0][0])
            if m and abs(servings[0][1] - serving_g) < 0.5 and m.group(1).strip() not in ('serving',):
                serving_name = m.group(1).strip()

        source = {
            'label': 'label', 'chain': 'chain', 'usda': 'usda', 'indb': 'indb',
            'recipe': 'recipe', 'reference': 'ingredient', 'estimate': 'ingredient',
        }.get(row['source'], 'ingredient')
        if source == 'recipe' and brand:
            source = 'label'
        # Estimated, not printed or tabled. Recipe rows need no flag: their page already says
        # "Calculated from a home recipe".
        estimate = row['source'] == 'estimate' and not brand

        aliases = []
        # A pack's or menu item's aliases are its own name again, or generic words ("instant
        # noodles") that search would read as naming the brand; brand names come from the app's
        # brand alias lists instead.
        for a in ([] if brand else row['aliases'].split('|')):
            a = a.strip()
            if a and norm(a) != norm(name) and norm(a) not in {norm(x) for x in aliases}:
                aliases.append(a)

        item = {
            'id': rid,
            'name': name,
            'brand': brand,
            'category': category,
            'region': row['region'] if row['region'] in ('north', 'south', 'west', 'east', 'all') else 'all',
            'diet': diet,
            'jain': jain,
            'source': source,
            'kcal': round(k, 2),
            'p': round(p, 2),
            'c': round(c, 2),
            'f': round(f, 2),
            'fibre': None if fib is None else round(fib, 2),
            'units': units,
            'amount': default,
            'pieceG': piece_g,
            'piece': [piece_name, plural(piece_name)] if piece_g and piece_name else None,
            'servingG': serving_g,
            'servingName': [serving_name, plural(serving_name)] if serving_name else None,
            'ml': liquid,
            'aliases': aliases,
            'servings': servings,
            'printed': printed,
            'estimate': bool(estimate),
            'note': row['serving_note'].strip() or None,
        }
        out.append(item)
        if brand:
            seen_brand[brand_key(brand, name)] = {'id': rid, 'kcal': k}
        else:
            seen_plain[plain(name)] = item
        report['added'].append({'id': rid, 'name': name, 'dataset': row['dataset'], 'action': action})

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
    report['alias_merge'] = [{'id': k, 'aliases': v} for k, v in alias_merge.items()]
    main = {f['id'] for f in library if f.get('tier') == 'main'}
    (OUT.parent / 'aliases.json').write_text(
        json.dumps({k: v for k, v in sorted(alias_merge.items()) if k not in main}, ensure_ascii=False, indent=1) + '\n'
    )
    report['alias_merge_main'] = [{'id': k, 'aliases': v} for k, v in alias_merge.items() if k in main]
    counts = {k: len(v) for k, v in report.items()}
    REPORT.write_text(json.dumps({'counts': counts, **report}, ensure_ascii=False, indent=1) + '\n')
    print(json.dumps(counts, indent=1))
    print(Counter(r['dataset'] for r in report['added']))


if __name__ == '__main__':
    build(sys.argv[1], sys.argv[2])
