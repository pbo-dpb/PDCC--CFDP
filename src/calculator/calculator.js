import { utils } from "xlsx";
import { parseFormula } from "./parser.js";
import { applyOperator, FUNCTIONS, toNumber } from "./functions.js";

export const MACHINE_READABLE_SHEET_NAME = "machine_readable";

const SUPPORTED_FUNCTIONS = ["IF", ...Object.keys(FUNCTIONS)];

const isRange = (value) => value?.range !== undefined;

/** Excel reads A2:A1 as A1:A2. */
function rangeBounds(address) {
    const { s, e } = utils.decode_range(address);
    return {
        start: { r: Math.min(s.r, e.r), c: Math.min(s.c, e.c) },
        end: { r: Math.max(s.r, e.r), c: Math.max(s.c, e.c) },
    };
}

/** Raised when a cell cannot be calculated. The message names the cell at fault. */
export class CalculationError extends Error {}

/**
 * Prepares a workbook read by SheetJS so that it can be recalculated with different inputs.
 *
 * - `calculate(inputs, fields)` takes and returns values keyed by address on the machine_readable
 *   sheet: `calculate({ M2: 5 }, ["M4"])` returns `{ M4: 5 }`.
 * - `recalculate(inputs)` returns a function giving the value of any cell of the workbook.
 * - `unsupported` lists the formulas that cannot be calculated. They only throw if they are needed.
 */
export function createCalculator(workbook) {
    const cells = new Map();
    const unsupported = [];
    const sheetNames = new Map(
        workbook.SheetNames.map((name) => [name.toLowerCase(), name]),
    );

    for (const sheet of workbook.SheetNames) {
        for (const [address, source] of Object.entries(
            workbook.Sheets[sheet],
        )) {
            if (address.startsWith("!")) continue;

            const cell = {
                key: `${sheet}!${address}`,
                sheet,
                isError: source.t === "e",
                saved: source.t === "e" ? source.w : source.v,
                formula: source.f,
                isArrayFormula: source.F !== undefined,
            };

            if (cell.formula !== undefined) {
                try {
                    if (cell.isArrayFormula && source.F.includes(":"))
                        throw new Error("array formula spanning several cells");
                    cell.tree = parseFormula(cell.formula, SUPPORTED_FUNCTIONS);
                    checkSheetsExist(cell.tree);
                } catch (error) {
                    cell.problem = error.message;
                    unsupported.push({ cell: cell.key, reason: error.message });
                }
            }

            cells.set(cell.key, cell);
        }
    }

    function checkSheetsExist(node) {
        if (node.sheet && !sheetNames.has(node.sheet.toLowerCase()))
            throw new Error(`unknown sheet: ${node.sheet}`);
        [node.operand, node.left, node.right, ...(node.args ?? [])]
            .filter(Boolean)
            .forEach(checkSheetsExist);
    }

    function recalculate(inputs = {}) {
        const values = new Map();
        const inProgress = new Set();

        for (const [address, value] of Object.entries(inputs)) {
            values.set(`${MACHINE_READABLE_SHEET_NAME}!${address}`, value);
        }

        function valueOf(key) {
            if (values.has(key)) return values.get(key);

            const cell = cells.get(key);
            if (!cell) return null;

            const fail = (reason) => {
                throw new CalculationError(`${key}: ${reason}`);
            };
            if (cell.problem) fail(cell.problem);
            if (cell.formula === undefined) {
                if (cell.isError) fail(cell.saved);
                return cell.saved ?? null;
            }
            if (inProgress.has(key)) fail("circular reference");

            inProgress.add(key);
            let value;
            try {
                value = evaluate(cell.tree, {
                    sheet: cell.sheet,
                    allowArrays: cell.isArrayFormula,
                });
                if (typeof value === "number" && !Number.isFinite(value))
                    throw new Error("#NUM! (number too large)");
                if (isRange(value))
                    throw new Error("several values in one cell");
            } catch (error) {
                if (error instanceof CalculationError) throw error;
                fail(error.message);
            } finally {
                inProgress.delete(key);
            }

            // A formula pointing to an empty cell returns 0.
            value ??= 0;
            values.set(key, value);
            return value;
        }

        const sheetOf = (node, context) =>
            node.sheet
                ? sheetNames.get(node.sheet.toLowerCase())
                : context.sheet;

        function readRange(node, context) {
            const sheet = sheetOf(node, context);
            node.bounds ??= rangeBounds(node.address);
            const { start, end } = node.bounds;
            const range = [];
            for (let r = start.r; r <= end.r; r++) {
                const row = [];
                for (let c = start.c; c <= end.c; c++)
                    row.push(
                        valueOf(`${sheet}!${utils.encode_cell({ r, c })}`),
                    );
                range.push(row);
            }
            return { range };
        }

        /** Applies an operation to single values or, where Excel does too, to whole ranges. */
        function broadcast(operands, context, operation) {
            if (!operands.some(isRange)) return operation(...operands);
            if (!context.allowArrays)
                throw new Error("range used where a single value is expected");

            const ranges = operands.map((o) => (isRange(o) ? o.range : [[o]]));
            const rows = Math.max(...ranges.map((r) => r.length));
            const columns = Math.max(...ranges.map((r) => r[0].length));
            const at = (range, r, c) => {
                const row = range[range.length === 1 ? 0 : r];
                const column = range[0].length === 1 ? 0 : c;
                if (!row || column >= row.length)
                    throw new Error("#N/A (ranges differ in size)");
                return row[column];
            };
            return {
                range: Array.from({ length: rows }, (_, r) =>
                    Array.from({ length: columns }, (_, c) =>
                        operation(...ranges.map((range) => at(range, r, c))),
                    ),
                ),
            };
        }

        function evaluateIf(node, context) {
            const condition = evaluate(node.args[0], context);
            if (isRange(condition))
                throw new Error("range used as an IF condition");
            const isTrue = applyOperator("<>", toNumber(condition), 0);
            const branch = node.args[isTrue ? 1 : 2];
            return branch ? evaluate(branch, context) : isTrue;
        }

        function evaluate(node, context) {
            switch (node.type) {
                case "constant":
                    return node.value;
                case "cell":
                    return valueOf(`${sheetOf(node, context)}!${node.address}`);
                case "range":
                    return readRange(node, context);
                case "negate":
                    return broadcast(
                        [evaluate(node.operand, context)],
                        context,
                        (value) => -toNumber(value),
                    );
                case "percent":
                    return broadcast(
                        [evaluate(node.operand, context)],
                        context,
                        (value) => toNumber(value) / 100,
                    );
                case "binary":
                    return broadcast(
                        [
                            evaluate(node.left, context),
                            evaluate(node.right, context),
                        ],
                        context,
                        (a, b) => applyOperator(node.operator, a, b),
                    );
                case "function": {
                    if (node.name === "IF") return evaluateIf(node, context);
                    const argumentContext =
                        node.name === "SUMPRODUCT"
                            ? { ...context, allowArrays: true }
                            : context;
                    return FUNCTIONS[node.name](
                        node.args.map((arg) => {
                            const value = evaluate(arg, argumentContext);
                            return arg.type === "cell"
                                ? { range: [[value]] }
                                : value;
                        }),
                    );
                }
            }
        }

        return (sheet, address) => valueOf(`${sheet}!${address}`);
    }

    function calculate(inputs, fields) {
        const valueAt = recalculate(inputs);
        return Object.fromEntries(
            fields.map((field) => [
                field,
                valueAt(MACHINE_READABLE_SHEET_NAME, field),
            ]),
        );
    }

    return { calculate, recalculate, unsupported, cells: [...cells.values()] };
}
