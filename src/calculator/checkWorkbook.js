import { utils } from "xlsx";
import { createCalculator, MACHINE_READABLE_SHEET_NAME } from "./calculator.js";

const REQUIRED_COLUMNS = [
    "id",
    "type",
    "label_en",
    "label_fr",
    "group_name_en",
    "group_name_fr",
    "description_en",
    "description_fr",
    "warning_en",
    "warning_fr",
    "unit",
    "is_static",
];
const ROW_TYPES = ["input", "outputs", "backend"];
const UNITS = ["millions", "percents"];
const EXPECTED_YEARS = 5;
const TEST_AMOUNT = 1000;
const TOLERANCE = 1e-9;

const isBlank = (value) =>
    value === undefined || value === null || String(value).trim() === "";

function isClose(a, b) {
    if (typeof a !== "number" || typeof b !== "number")
        return a === b || (isBlank(a) && isBlank(b));
    return Math.abs(a - b) <= TOLERANCE * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * Checks that a workbook read by SheetJS will work in the web tool.
 * Messages are written for the person who maintains the workbook.
 * @returns {{errors: string[], warnings: string[]}} Do not publish a workbook that has errors.
 */
export function checkWorkbook(workbook) {
    const errors = [];
    const warnings = [];
    const sheet = workbook.Sheets[MACHINE_READABLE_SHEET_NAME];

    if (!sheet?.["!ref"]) {
        errors.push(
            `The sheet "${MACHINE_READABLE_SHEET_NAME}" is missing or empty.`,
        );
        return { errors, warnings };
    }

    const { columns, years } = checkHeaders(sheet, errors, warnings);
    const missing = REQUIRED_COLUMNS.filter((name) => !columns[name]);
    if (missing.length) {
        errors.push(`Columns missing from row 1: ${missing.join(", ")}.`);
        return { errors, warnings };
    }

    const { inputs, outputs } = checkRows(sheet, columns, years, errors);
    checkCalculations(workbook, inputs, outputs, errors, warnings);

    return { errors, warnings };
}

function checkHeaders(sheet, errors, warnings) {
    const columns = {};
    const years = {};
    const { e: end } = utils.decode_range(sheet["!ref"]);

    for (let c = 0; c <= end.c; c++) {
        const column = utils.encode_col(c);
        const header = sheet[`${column}1`]?.v;
        if (isBlank(header)) continue;

        if (typeof header !== "string") {
            errors.push(
                `${column}1: the header ${header} must be text (for example 2026-2027), not a number or a date.`,
            );
        } else if (/^\d{4}-\d{4}$/.test(header)) {
            years[column] = header;
        } else if (REQUIRED_COLUMNS.includes(header)) {
            columns[header] = column;
        } else if (/\d{4}/.test(header)) {
            errors.push(
                `${column}1: "${header}" is not a valid fiscal year, so this year would not appear in the tool. Use the format 2026-2027.`,
            );
        } else {
            warnings.push(`${column}1: unknown column "${header}" is ignored.`);
        }
    }

    const starts = Object.values(years).map((year) => {
        const [start, end] = year.split("-").map(Number);
        if (end !== start + 1)
            errors.push(`The fiscal year ${year} does not span one year.`);
        return start;
    });
    if (!starts.length) errors.push("No fiscal year was found in row 1.");
    else if (starts.some((start, i) => i > 0 && start !== starts[i - 1] + 1))
        errors.push(
            `Fiscal years are not consecutive: ${Object.values(years).join(", ")}.`,
        );
    if (starts.length && starts.length !== EXPECTED_YEARS)
        warnings.push(
            `${starts.length} fiscal years found; the tool's introduction says ${EXPECTED_YEARS}.`,
        );

    return { columns, years };
}

function checkRows(sheet, columns, years, errors) {
    const inputs = [];
    const outputs = [];
    const inputFormulas = [];
    const rowsById = new Map();
    const { e: end } = utils.decode_range(sheet["!ref"]);

    for (let row = 2; row <= end.r + 1; row++) {
        const read = (name) => sheet[`${columns[name]}${row}`]?.v;
        if (REQUIRED_COLUMNS.every((name) => isBlank(read(name)))) continue;

        const id = read("id");
        const type = read("type");

        if (isBlank(id))
            errors.push(`Row ${row}: no id, so the row would not appear.`);
        else if (rowsById.has(id))
            errors.push(
                `Row ${row}: the id "${id}" is already used by row ${rowsById.get(id)}.`,
            );
        else rowsById.set(id, row);

        for (const name of ["label_en", "label_fr"])
            if (isBlank(read(name))) errors.push(`Row ${row}: no ${name}.`);

        if (!isBlank(read("unit")) && !UNITS.includes(read("unit")))
            errors.push(
                `Row ${row}: unknown unit "${read("unit")}". Use ${UNITS.join(" or ")}, or leave it blank.`,
            );

        if (!ROW_TYPES.includes(type)) {
            errors.push(
                `Row ${row}: unknown type "${type ?? ""}", so the row would not appear. Use ${ROW_TYPES.join(", ")}.`,
            );
            continue;
        }

        if (type === "backend")
            for (const name of ["group_name_en", "group_name_fr"])
                if (isBlank(read(name)))
                    errors.push(`Row ${row}: no ${name} (needed for backend).`);

        if (type === "input" && !/^\w+$/.test(id ?? ""))
            errors.push(
                `Row ${row}: the id of an input can only contain letters, digits and underscores.`,
            );

        for (const column of Object.keys(years)) {
            const address = `${column}${row}`;
            const cell = sheet[address];

            if (type !== "input") {
                if (cell?.f !== undefined || !isBlank(cell?.v))
                    outputs.push(address);
                continue;
            }

            inputs.push(address);
            if (cell?.f !== undefined) inputFormulas.push(address);
            else if (!isBlank(cell?.v) && typeof cell.v !== "number")
                errors.push(`${address}: an input must be a number.`);
        }
    }

    if (inputFormulas.length)
        errors.push(
            `These inputs must be plain numbers, not formulas: ${inputFormulas.join(", ")}. The other sheets must read their inputs from ${MACHINE_READABLE_SHEET_NAME}, not the reverse.`,
        );
    if (!inputs.length) errors.push("No row has the type input.");
    if (!outputs.length) errors.push("No row has the type outputs or backend.");

    return { inputs, outputs };
}

function checkCalculations(workbook, inputs, outputs, errors, warnings) {
    const calculator = createCalculator(workbook);

    for (const { cell, reason } of calculator.unsupported)
        errors.push(`${cell}: the web tool cannot calculate this (${reason}).`);

    compareWithExcel(calculator, errors);
    if (!inputs.length || !outputs.length) return;

    const scenario = (amount) =>
        Object.fromEntries(inputs.map((address, i) => [address, amount(i)]));
    const problems = new Set();
    const calculate = (values) => {
        try {
            const results = calculator.calculate(values, outputs);
            for (const [address, value] of Object.entries(results))
                if (!Number.isFinite(value))
                    problems.add(
                        `${MACHINE_READABLE_SHEET_NAME}!${address}: the result is not a number`,
                    );
            return results;
        } catch (error) {
            problems.add(error.message);
            return null;
        }
    };

    const baseline = calculate(scenario(() => 0));
    const withoutEffect = [];
    for (const input of inputs) {
        const results = calculate({
            ...scenario(() => 0),
            [input]: TEST_AMOUNT,
        });
        if (
            baseline &&
            results &&
            outputs.every((o) => isClose(results[o], baseline[o]))
        )
            withoutEffect.push(input);
    }
    if (withoutEffect.length)
        errors.push(
            `Changing these inputs has no effect on the results: ${withoutEffect.join(", ")}. The other sheets are probably not reading them from ${MACHINE_READABLE_SHEET_NAME}.`,
        );

    // Alternating surpluses and deficits reach branches that single amounts do not.
    for (const sign of [1, -1])
        calculate(scenario((i) => sign * TEST_AMOUNT * (i % 2 ? -(i + 1) : 1)));

    const unsupported = new Set(calculator.unsupported.map(({ cell }) => cell));
    for (const problem of problems)
        if (!unsupported.has(problem.split(": ")[0]))
            errors.push(`${problem} (during a test calculation).`);

    const sheet = workbook.Sheets[MACHINE_READABLE_SHEET_NAME];
    if (inputs.every((address) => !sheet[address]?.v))
        warnings.push(
            "The workbook was saved with all inputs at 0, so the comparison with Excel proves little. Save it with a few non-zero inputs; users always start from 0 regardless.",
        );
}

/** Recalculates every formula and compares it with the value Excel saved in the file. */
function compareWithExcel(calculator, errors) {
    const valueAt = calculator.recalculate();
    const differences = [];

    for (const cell of calculator.cells) {
        if (cell.formula === undefined || cell.problem) continue;

        let value;
        try {
            value = valueAt(cell.sheet, cell.key.slice(cell.sheet.length + 1));
        } catch (error) {
            // Unsupported formulas are already reported; Excel may also have saved an error.
            if (!cell.isError && !calculator.unsupported.length)
                differences.push(error.message);
            continue;
        }
        if (cell.isError || !isClose(value, cell.saved))
            differences.push(
                `${cell.key} (Excel: ${cell.saved ?? "no saved value"}, web tool: ${value})`,
            );
    }

    if (differences.length) {
        const unique = [...new Set(differences)];
        const others =
            unique.length > 5 ? `; and ${unique.length - 5} more` : "";
        errors.push(
            `Results differ from those saved by Excel: ${unique.slice(0, 5).join("; ")}${others}. Recalculate and save the workbook in Excel; if this persists, ask a developer.`,
        );
    }
}
