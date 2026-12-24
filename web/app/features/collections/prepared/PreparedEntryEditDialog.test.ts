import { describe, expect, it } from "vitest";
import { getPreparedEntryChanges } from "./PreparedEntryEditDialog";

describe("prepared entry edits", () => {
  const empower = { key: "empower", levelAdj: 2 };

  it("keeps a later note and metamagic when only the level changed", () => {
    const opened = { metamagic: [empower] };
    const live = { notes: "other tab", metamagic: [], levelOverride: 5 };
    const patch = getPreparedEntryChanges(opened, {
      notes: "",
      displayNameOverride: "",
      metamagic: [{ ...empower }],
      levelOverride: 4,
    });

    expect(patch).toStrictEqual({ levelOverride: 4 });
    expect({ ...live, ...patch }).toEqual({ ...live, levelOverride: 4 });
  });

  it("omits untouched overrides and reverted tags when saving a note", () => {
    const opened = { levelOverride: 0, displayNameOverride: "Spark" };
    expect(getPreparedEntryChanges(opened, {
      ...opened,
      displayNameOverride: " Spark ",
      notes: " new note ",
      metamagic: [],
    })).toStrictEqual({ notes: "new note" });
    expect(getPreparedEntryChanges(opened, opened)).toStrictEqual({});
  });

  it("distinguishes clearing fields from leaving them untouched", () => {
    const opened = {
      displayNameOverride: "Spark",
      notes: "note",
      levelOverride: 12,
      metamagic: [empower],
    };
    expect(getPreparedEntryChanges(opened, {
      displayNameOverride: "",
      notes: " ",
      levelOverride: undefined,
      metamagic: [],
    })).toStrictEqual({
      displayNameOverride: undefined,
      notes: undefined,
      levelOverride: undefined,
      metamagic: undefined,
    });
    const metamagic = [{ ...empower, levelAdj: 1 }];
    expect(getPreparedEntryChanges(opened, { ...opened, metamagic }))
      .toStrictEqual({ metamagic });
  });
});
