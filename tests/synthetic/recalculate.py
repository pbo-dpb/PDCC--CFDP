"""Recalculates the workbooks prepared by generate.mjs with an engine unrelated to src/calculator.

Usage: python recalculate.py <folder>
Reads <name>.xlsx and <name>.json (cells to read, scenarios); writes <name>.out.json.
Requires the packages in tests/synthetic/requirements.txt.
"""

import json
import sys
from pathlib import Path

import formulas


def plain(value):
    value = getattr(value, "item", lambda: value)()
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    return str(value)


for path in sorted(Path(sys.argv[1]).glob("*.xlsx")):
    request = json.loads(path.with_suffix(".json").read_text())
    model = formulas.ExcelModel().loads(str(path)).finish()

    def key(cell):
        sheet, address = cell.rsplit("!", 1)
        return f"'[{path.name}]{sheet.upper()}'!{address}"

    def run(inputs, cells):
        solution = model.calculate(
            inputs={key(f"machine_readable!{a}"): v for a, v in inputs.items()} or None
        )
        return {cell: plain(solution[key(cell)].value[0, 0]) for cell in cells}

    result = {
        "saved": run({}, request["formulas"]),
        "scenarios": [
            run(inputs, request["outputs"]) for inputs in request["scenarios"]
        ],
    }
    path.with_suffix(".out.json").write_text(json.dumps(result))
