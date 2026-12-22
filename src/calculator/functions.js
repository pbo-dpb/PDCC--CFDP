/**
 * The Excel functions and operators available to the workbook.
 *
 * Function arguments are either single values or { range: [[…], …] } for anything read from cells.
 * The distinction matters: Excel's SUM ignores text found in a cell, but not text passed directly.
 * To support a new function, add it here with a test in tests/excelBehaviour.test.mjs.
 */

export function toNumber(value) {
    if (value === null || value === undefined) return 0;
    if (typeof value === "number") return value;
    if (typeof value === "boolean") return value ? 1 : 0;
    throw new Error(`#VALUE! (text used as a number: "${value}")`);
}

function toBoolean(value) {
    if (typeof value === "string")
        throw new Error(`#VALUE! (text used as a condition: "${value}")`);
    return toNumber(value) !== 0;
}

function numbersIn(args) {
    return args.flatMap((arg) =>
        arg?.range
            ? arg.range.flat().filter((value) => typeof value === "number")
            : [toNumber(arg)],
    );
}

// MAX and MIN of nothing are 0 in Excel, not an error.
const pick = (choose, numbers) =>
    numbers.length ? numbers.reduce((a, b) => choose(a, b)) : 0;

const sum = (numbers) => numbers.reduce((total, value) => total + value, 0);

function conditionsIn(args) {
    const conditions = args.flatMap((arg) =>
        arg?.range
            ? arg.range
                  .flat()
                  .filter((value) =>
                      ["number", "boolean"].includes(typeof value),
                  )
            : [arg],
    );
    if (!conditions.length) throw new Error("#VALUE! (no condition)");
    return conditions.map(toBoolean);
}

const sizeOf = (range) => `${range.length}x${range[0].length}`;

function sumProduct(args) {
    const ranges = args.map((arg) => arg?.range ?? [[arg]]);
    if (!ranges.length || ranges.some((r) => sizeOf(r) !== sizeOf(ranges[0])))
        throw new Error("#VALUE! (SUMPRODUCT ranges differ in size)");

    const [first, ...others] = ranges.map((range) => range.flat());
    const numeric = (value) => (typeof value === "number" ? value : 0);
    return sum(
        first.map((value, i) =>
            others.reduce(
                (product, other) => product * numeric(other[i]),
                numeric(value),
            ),
        ),
    );
}

function sumIf([tested, criterion, summed = tested]) {
    if (!tested?.range || !summed?.range)
        throw new Error("#VALUE! (SUMIF needs ranges)");
    if (sizeOf(tested.range) !== sizeOf(summed.range))
        throw new Error("unsupported SUMIF: ranges differ in size");

    const value = criterion?.range ? criterion.range[0][0] : criterion;
    const [, operator, operand] = /^(<>|<=|>=|<|>|=)?(.*)$/s.exec(value ?? "");
    if (operand.trim() === "" || !Number.isFinite(Number(operand)))
        throw new Error(`unsupported SUMIF criterion: "${value}"`);

    const target = Number(operand);
    const amounts = summed.range.flat();
    return sum(
        tested.range.flat().map((cell, i) => {
            const matches =
                typeof cell === "number"
                    ? compare(operator ?? "=", cell, target)
                    : operator === "<>";
            return matches && typeof amounts[i] === "number" ? amounts[i] : 0;
        }),
    );
}

// IF is not listed here because it must evaluate only one of its branches.
export const FUNCTIONS = {
    SUM: (args) => sum(numbersIn(args)),
    MAX: (args) => pick(Math.max, numbersIn(args)),
    MIN: (args) => pick(Math.min, numbersIn(args)),
    AVERAGE: (args) => {
        const numbers = numbersIn(args);
        if (!numbers.length) throw new Error("#DIV/0! (nothing to average)");
        return sum(numbers) / numbers.length;
    },
    AND: (args) => conditionsIn(args).every(Boolean),
    OR: (args) => conditionsIn(args).some(Boolean),
    SUMPRODUCT: sumProduct,
    SUMIF: sumIf,
};

const TYPE_ORDER = { number: 0, string: 1, boolean: 2 };
const EMPTY = { number: 0, string: "", boolean: false };

function compare(operator, a, b) {
    a ??= EMPTY[typeof (b ?? 0)];
    b ??= EMPTY[typeof a];
    if (typeof a === "string") a = a.toLowerCase();
    if (typeof b === "string") b = b.toLowerCase();

    let order = TYPE_ORDER[typeof a] - TYPE_ORDER[typeof b];
    if (order === 0) order = a < b ? -1 : a > b ? 1 : 0;

    switch (operator) {
        case "=":
            return order === 0;
        case "<>":
            return order !== 0;
        case "<":
            return order < 0;
        case ">":
            return order > 0;
        case "<=":
            return order <= 0;
        case ">=":
            return order >= 0;
    }
}

export function applyOperator(operator, a, b) {
    switch (operator) {
        case "+":
            return toNumber(a) + toNumber(b);
        case "-":
            return toNumber(a) - toNumber(b);
        case "*":
            return toNumber(a) * toNumber(b);
        case "/":
            if (toNumber(b) === 0) throw new Error("#DIV/0!");
            return toNumber(a) / toNumber(b);
        case "^": {
            const result = toNumber(a) ** toNumber(b);
            if (!Number.isFinite(result)) throw new Error("#NUM!");
            return result;
        }
        case "&":
            if ([a, b].some((value) => typeof value === "boolean"))
                throw new Error("unsupported: TRUE/FALSE joined to text");
            return `${a ?? ""}${b ?? ""}`;
        default:
            return compare(operator, a, b);
    }
}
