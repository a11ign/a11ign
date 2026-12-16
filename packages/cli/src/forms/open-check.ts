/**
 * DID THE WORKER READ `open:`? (A11-639)
 *
 * A worker that predates the key ignores it, fills what it can reach and reports the rest unbound, which reads the same
 * as a page whose field names drifted or whose fields have no name. A worker that knows the key records what became of
 * it on every path (`interaction.formFill.open`), so the record's absence is the only sign of an old one.
 *
 * PURE: it returns the line, and `cli.ts` writes it.
 */
export function openNotHonoured(
  formState: { state: string; open?: string } | undefined, capture: { interaction?: object },
): string | null {
  if (formState?.open === undefined) return null;
  const { formFill } = (capture.interaction ?? {}) as { formFill?: { open?: unknown } };
  if (formFill?.open !== undefined) return null;
  return `form state "${formState.state}": the worker did not report pressing "${formState.open}". It predates open:, `
    + "so a field behind that control could not be reached. Update the worker.";
}
