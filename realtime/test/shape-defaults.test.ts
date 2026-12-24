import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { OBJECT_TYPES, defaultFields } from "../src/schema.js";

const contract = JSON.parse(readFileSync(new URL("../../contracts/shape-defaults.json", import.meta.url), "utf8"));

it("uses the shape defaults from the contract, like the web client", () => {
  const ours = Object.fromEntries(
    OBJECT_TYPES.map((type) => {
      const { w, h, fill, stroke, fontSize } = defaultFields(type);
      return [type, { w, h, fill, stroke, fontSize }];
    }),
  );
  expect(ours).toEqual(contract);
});
