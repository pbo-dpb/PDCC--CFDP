/**
 * Turns the text of an Excel formula into a syntax tree.
 * Anything that is not explicitly supported throws: a wrong number is worse than no number.
 */

const TOKEN = new RegExp(
    [
        /(?<number>\d+\.?\d*(?:E[+-]?\d+)?|\.\d+(?:E[+-]?\d+)?)/,
        /"(?<text>(?:[^"]|"")*)"/,
        /(?:(?<sheet>'(?:[^']|'')+'|[\p{L}_][\p{L}\d_.]*)!)?(?<from>\$?[A-Z]{1,3}\$?\d+)(?::(?<to>\$?[A-Z]{1,3}\$?\d+))?(?![\p{L}\d_.(!:])/,
        /(?<name>[\p{L}_][\p{L}\d_.]*)\(/,
        /(?<boolean>TRUE|FALSE)(?![\p{L}\d_.(!])/,
        /(?<operator><>|<=|>=|[-+*/^&=<>(),%])/,
    ]
        .map((part) => part.source)
        .join("|"),
    "uy",
);

const PRECEDENCE = {
    "=": 1,
    "<>": 1,
    "<": 1,
    ">": 1,
    "<=": 1,
    ">=": 1,
    "&": 2,
    "+": 3,
    "-": 3,
    "*": 4,
    "/": 4,
    "^": 5,
};

// In Excel, a leading minus binds tighter than ^ (-2^2 is 4).
const PREFIX_PRECEDENCE = 6;

function tokenize(formula) {
    const tokens = [];
    let position = 0;

    while (position < formula.length) {
        if (/\s/.test(formula[position])) {
            position++;
            continue;
        }

        TOKEN.lastIndex = position;
        const match = TOKEN.exec(formula);
        if (!match) {
            const excerpt = formula.slice(position, position + 25);
            throw new Error(
                /^'?[^'!]*\[/.test(excerpt)
                    ? `reference to another workbook or to a table: ${excerpt}`
                    : `unsupported syntax: ${excerpt}`,
            );
        }
        tokens.push(match.groups);
        position = TOKEN.lastIndex;
    }

    return tokens;
}

export function parseFormula(formula, supportedFunctions) {
    const tokens = tokenize(formula);
    let index = 0;

    const nextIs = (operator) => tokens[index]?.operator === operator;
    const expect = (operator) => {
        if (!nextIs(operator)) throw new Error(`expected "${operator}"`);
        index++;
    };

    function parseArguments() {
        const args = [];
        if (nextIs(")")) {
            index++;
            return args;
        }
        for (;;) {
            args.push(
                nextIs(",") || nextIs(")")
                    ? { type: "constant", value: null }
                    : parseExpression(0),
            );
            if (!nextIs(",")) break;
            index++;
        }
        expect(")");
        return args;
    }

    function parseOperand() {
        const token = tokens[index++];
        if (!token) throw new Error("incomplete formula");

        if (token.number !== undefined)
            return { type: "constant", value: Number(token.number) };
        if (token.text !== undefined)
            return { type: "constant", value: token.text.replace(/""/g, '"') };
        if (token.boolean !== undefined)
            return { type: "constant", value: token.boolean === "TRUE" };

        if (token.from !== undefined) {
            const sheet = token.sheet
                ? token.sheet.replace(/^'|'$/g, "").replace(/''/g, "'")
                : null;
            if (sheet?.includes("["))
                throw new Error(`reference to another workbook: ${sheet}`);
            const from = token.from.replace(/\$/g, "");
            return token.to === undefined
                ? { type: "cell", sheet, address: from }
                : {
                      type: "range",
                      sheet,
                      address: `${from}:${token.to.replace(/\$/g, "")}`,
                  };
        }

        if (token.name !== undefined) {
            const name = token.name.replace(/^(_xlfn\.|_xlws\.)+/, "");
            if (!supportedFunctions.includes(name))
                throw new Error(`unsupported function: ${name}`);
            return { type: "function", name, args: parseArguments() };
        }

        switch (token.operator) {
            case "(": {
                const expression = parseExpression(0);
                expect(")");
                return expression;
            }
            case "-":
                return {
                    type: "negate",
                    operand: parseExpression(PREFIX_PRECEDENCE),
                };
            case "+":
                return parseExpression(PREFIX_PRECEDENCE);
        }
        throw new Error(`unexpected "${token.operator}"`);
    }

    function parseExpression(minimumPrecedence) {
        let left = parseOperand();

        while (index < tokens.length) {
            const operator = tokens[index].operator;
            if (operator === "%") {
                index++;
                left = { type: "percent", operand: left };
                continue;
            }
            const precedence = PRECEDENCE[operator];
            if (!precedence || precedence <= minimumPrecedence) break;
            index++;
            left = {
                type: "binary",
                operator,
                left,
                right: parseExpression(precedence),
            };
        }

        return left;
    }

    const tree = parseExpression(0);
    if (index < tokens.length) throw new Error("unexpected text after formula");
    return tree;
}
