#!/usr/bin/env python3
"""Run the simulation tests, each part in a browser of its own, a few at a time.

    python3 tests/run.py                 # everything; prints failures and a count
    python3 tests/run.py roads shops     # only these parts
    python3 tests/run.py -v              # print the passes too
"""
import concurrent.futures as cf, html, os, re, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
JOBS = max(1, min(6, (os.cpu_count() or 2) - 1))

def run(part):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        dom = subprocess.run(
            ['google-chrome', '--headless', '--disable-gpu', '--no-sandbox', f'--user-data-dir={profile}', '--dump-dom',
             f'file://{HERE}/sim.html?part={part}'], capture_output=True, text=True, timeout=180).stdout
    found = re.search(r'<pre>(.*?)</pre>', dom, re.S)
    lines = html.unescape(found.group(1)).splitlines() if found else []
    if f'DONE {part}' not in lines: lines.append(f'FAIL {part} did not finish')
    return part, [l for l in lines if not l.startswith('DONE')]

def main():
    with open(f'{HERE}/sim.html') as f: every = re.findall(r'^parts\.(\w+) =', f.read(), re.M)
    parts = [a for a in sys.argv[1:] if not a.startswith('-')] or every
    unknown = set(parts) - set(every)
    if unknown: sys.exit(f"no such part: {', '.join(unknown)} (there are {', '.join(every)})")
    passed = failed = 0
    with cf.ThreadPoolExecutor(JOBS) as pool:
        for part, lines in pool.map(run, parts):
            good = sum(l.startswith('PASS') for l in lines)
            passed += good; failed += sum(l.startswith('FAIL') for l in lines)
            print(f'{part}: {good} passed')
            for l in lines:
                if '-v' in sys.argv or not l.startswith('PASS'): print('  ' + l)
    print(f'{passed} passed, {failed} failed')
    sys.exit(1 if failed else 0)

main()
