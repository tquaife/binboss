#!/usr/bin/env python3
"""Play every possible team on every campaign day and report which make money.

    python3 tests/balance.py            # all six days
    python3 tests/balance.py 2 3        # only Tuesday and Wednesday
    python3 tests/balance.py --recycling  # on recycling days
    python3 tests/balance.py --quick    # only one team in thirteen
    python3 tests/balance.py --rain     # or --snow, which slow everybody down
    python3 tests/balance.py --raw out  # also save every result to out.json

The bot is steady but not clever, so use it to compare teams, not to predict a person's score.
"""
import concurrent.futures as cf, html, json, os, re, statistics, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
JOBS = max(1, min(8, (os.cpu_count() or 2) - 1))
PARTS = 3 if '--quick' in sys.argv else 8
LEVELS = 6
RECYCLING = '&recycling' if '--recycling' in sys.argv else ''
QUICK = '&every=13' if '--quick' in sys.argv else ''
WEATHER = next((f'&weather={w}' for w in ('rain', 'snow') if f'--{w}' in sys.argv), '')

def run(job):
    level, part = job
    with tempfile.TemporaryDirectory() as profile:
        dom = subprocess.run(
            ['google-chrome', '--headless', '--disable-gpu', '--no-sandbox', f'--user-data-dir={profile}', '--dump-dom',
             f'file://{HERE}/balance.html?level={level}&part={part}&parts={PARTS}{RECYCLING}{WEATHER}{QUICK}'],
            capture_output=True, text=True, timeout=1800).stdout
    return level, json.loads(html.unescape(re.search(r'<pre id="out">(.*?)</pre>', dom, re.S).group(1)))

def report(n, data):
    level, rows = data['level'], data['rows']
    name = lambda r: data['lorries'][r['lorry']]['name'] + ' + ' + ', '.join(data['crew'][i]['name'] for i in r['crew'])
    best = lambda r: r['runs'][0]
    rows.sort(key=lambda r: -best(r)['profit'])
    profits = [best(r)['profit'] for r in rows]
    print(f"\nDAY {n + 1}, {level['map']}: fee {level['fee']}, shift {level['shift']}s, {rows[0]['total']} {'bags' if RECYCLING else 'bins'}; {len(rows)} teams")
    print(f"  best profit: top {profits[0]}, middle {statistics.median(profits):.0f}, bottom {profits[-1]};"
          f" {sum(p > 0 for p in profits)} teams can make money")
    def line(r):
        b = best(r)
        print(f"  {b['profit']:>5}  cost {r['cost']:>3}  {b['emptied']:>2}/{r['total']} in {b['time']:>3}s  {name(r)}")
    print('  best teams:'); [line(r) for r in rows[:8]]
    print('  cheapest team, and dearest:'); line(min(rows, key=lambda r: r['cost'])); line(max(rows, key=lambda r: r['cost']))
    top = rows[:20]
    print('  in the top 20: ' + ', '.join(f"{c['name']} {sum(i in r['crew'] for r in top)}" for i, c in enumerate(data['crew'])))
    print('                 ' + ', '.join(f"{l['name']} {sum(r['lorry'] == i for r in top)}" for i, l in enumerate(data['lorries'])))
    for k in range(1, 5):
        print(f"  best with {k}: {max(best(r)['profit'] for r in rows if len(r['crew']) == k)}", end='')
    print()

def main():
    merged = {}
    levels = [int(a) - 1 for a in sys.argv[1:] if a.isdigit()] or range(LEVELS)
    with cf.ThreadPoolExecutor(JOBS) as pool:
        for level, data in pool.map(run, [(l, p) for l in levels for p in range(PARTS)]):
            if level in merged: merged[level]['rows'] += data['rows']
            else: merged[level] = data
    for n in sorted(merged): report(n, merged[n])
    if '--raw' in sys.argv:
        with open(sys.argv[sys.argv.index('--raw') + 1] + '.json', 'w') as f: json.dump(merged, f)

main()
