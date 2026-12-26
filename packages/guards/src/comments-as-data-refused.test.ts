/** The lint refuses a comment that a program would have to read: `no-token:`, which excused a test from a check, and `command:`, which described a program. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const RULE = "no-warning-comments";
/** The repository's own configuration, with every other rule left out, so a sample is judged by this one alone. */
const eslint = new ESLint({ cwd: ROOT, ruleFilter: ({ ruleId }) => ruleId === RULE });

/**
 * How many comments of `text` the rule refuses, in a file at a path the lint covers.
 * @param text the file's text
 */
async function refusals(text: string): Promise<number> {
  const [result] = await eslint.lintText(text, { filePath: `${ROOT}packages/guards/src/sample.ts` });
  return result.messages.filter((message) => message.ruleId === RULE && message.severity === 2).length;
}

test("a `no-token:` or `command:` comment is refused, as a line and in a block", async () => {
  for (const word of ["no-token", "command"]) {
    for (const comment of [`// ${word}: gh -- why`, `/** ${word}: gh -- why */`, `/**\n * ${word}: gh -- why\n */`]) {
      assert.equal(await refusals(`${comment}\nexport const one = 1;\n`), 1, comment);
    }
  }
});

test("a comment that only mentions one of the words is not", async () => {
  assert.equal(await refusals("// The command: see PROGRAMS. It once read `no-token:`.\nexport const one = 1;\n"), 0);
});
