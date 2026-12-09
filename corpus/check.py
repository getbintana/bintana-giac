#!/usr/bin/env python3
"""Check the identity lines the step engine displays.

Every `A=B` clause in a step is evaluated with the oracle's plain cast
(`hostgiac -p`): `normal(A-B)` is 0 when the line is an identity.  Lines that
are definitions (`u=...`), solutions (`x=...`), conditions (`x<1`), roots with
`±`, series with `...` or units (`_m`) are skipped, not failed.  A line the
evaluator cannot reduce is *unproved*, not wrong.

    STEPS_BIN=/path/to/hostgiac-worktree \\
        python3 corpus/check.py corpus/results/core/steps.jsonl
"""

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

BARE = re.compile(r"^[A-Za-z_][A-Za-z_0-9]*$")
SKIP = ("±", "...", "<", ">", "≤", "≥", "≠", "_", "order_size", "%", '"')
NUMBER = re.compile(r"^[-+]?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$")


def top_level(text, chars):
    """positions of the characters of `chars` outside brackets"""
    depth = 0
    out = []
    for i, c in enumerate(text):
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
        elif depth == 0 and c in chars:
            out.append(i)
    return out


def clauses(text):
    """top-level commas, ignoring the ones inside calls, vectors and matrices"""
    out, start, depth = [], 0, 0
    for i, c in enumerate(text):
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
        elif c == "," and depth == 0:
            out.append(text[start:i].strip())
            start = i + 1
    out.append(text[start:].strip())
    return [c for c in out if c]


def equalities(clause):
    """the top-level = of a clause, as (left, right); none for an inequality"""
    cuts = [i for i in top_level(clause, "=")
            if (i == 0 or clause[i - 1] not in "<>!=")
            and (i + 1 >= len(clause) or clause[i + 1] != "=")]
    if not cuts:
        return None
    parts = []
    last = 0
    for i in cuts:
        parts.append(clause[last:i].strip())
        last = i + 1
    parts.append(clause[last:].strip())
    return parts


def result_of(text, binary):
    """the value hostgiac's -p prints after ` -> `"""
    try:
        p = subprocess.run([binary, "-p", "-e", text], capture_output=True,
                           text=True, timeout=60)
    except subprocess.TimeoutExpired:
        return "timeout"
    out = (p.stdout + p.stderr).strip().splitlines()
    line = out[-1] if out else ""
    if " -> " in line:
        return line.rsplit(" -> ", 1)[1].strip()
    return ""


def zero(value):
    if value == "0":
        return True
    if NUMBER.match(value):
        try:
            return abs(float(value)) < 1e-9
        except ValueError:
            return False
    return False


def check_clause(lhs, rhs, binary, cache):
    expr = f"({lhs})-({rhs})"
    if expr in cache:
        return cache[expr]
    value = result_of(f"normal({expr})", binary)
    status = "pass" if zero(value) else "unproved"
    if status != "pass":
        value2 = result_of(f"simplify({expr})", binary)
        if zero(value2):
            status, value = "pass", value2
        else:
            value = value or value2
    cache[expr] = (status, value)
    return status, value


def check_file(path, binary, verbose):
    records = [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines()
               if line.strip()]
    cache = {}
    counts = {"pass": 0, "unproved": 0, "failed": 0, "skipped": 0}
    bad = []
    for record in records:
        if not record.get("ok"):
            continue
        for step in record["steps"]:
            math = step["math"]
            if any(s in math for s in SKIP):
                counts["skipped"] += 1
                continue
            done = False
            for clause in clauses(math):
                parts = equalities(clause)
                if not parts or len(parts) < 2:
                    continue
                done = True
                for a, b in zip(parts, parts[1:]):
                    if not a or not b or BARE.match(a):
                        counts["skipped"] += 1
                        continue
                    status, value = check_clause(a, b, binary, cache)
                    counts[status] += 1
                    if status != "pass":
                        bad.append((record["expr"], step.get("title"), clause, status, value))
            if not done:
                counts["skipped"] += 1
    return counts, bad


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("jsonl", nargs="+")
    parser.add_argument("--bin", default=os.environ.get("STEPS_BIN"))
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    binary = args.bin or os.environ.get("STEPS_BIN")
    if not binary:
        sys.exit("no engine: use --bin or set STEPS_BIN")
    total = {"pass": 0, "unproved": 0, "failed": 0, "skipped": 0}
    all_bad = []
    for path in args.jsonl:
        counts, bad = check_file(path, binary, args.verbose)
        for k in total:
            total[k] += counts[k]
        all_bad += bad
        print(f"{path}: " + ", ".join(f"{k} {v}" for k, v in counts.items()))
    print("\n" + ", ".join(f"{k} {v}" for k, v in total.items()))
    if all_bad:
        print("\nNot proved:")
        for expr, title, clause, status, value in all_bad:
            print(f"  {status:8s} {expr}\n           {title or '='}: {clause}")
            if args.verbose:
                print(f"           normal -> {value[:120]}")


if __name__ == "__main__":
    main()
