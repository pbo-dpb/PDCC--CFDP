/**
 * Checks that a workbook will work in the web tool. Exits with code 1 if it will not.
 * Usage: npm run check-workbook [-- path/to/workbook.xlsx]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { read } from "xlsx";
import { checkWorkbook } from "../src/calculator/checkWorkbook.js";

const path =
    process.argv[2] ??
    fileURLToPath(new URL("../src/assets/payload.xlsx", import.meta.url));

let workbook;
try {
    workbook = read(readFileSync(path));
} catch (error) {
    console.error(`Cannot read ${path}: ${error.message}`);
    process.exit(1);
}

const { errors, warnings } = checkWorkbook(workbook);
errors.forEach((message) => console.error(`ERROR    ${message}`));
warnings.forEach((message) => console.warn(`WARNING  ${message}`));

if (errors.length) {
    console.error(`\n${path} is not ready: ${errors.length} error(s).`);
    process.exit(1);
}
console.log(`${path} is ready for the web tool.`);
