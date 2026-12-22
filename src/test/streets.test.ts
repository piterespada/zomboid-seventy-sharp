import { describe, expect, it } from "vitest";
import { findStreets, type Street } from "@/lib/streets";

const streets: Street[] = [["1a Calle", 3, [0, 0, 10, 0]], ["1a Calle", 3, [0, 50, 100, 50]], ["Avenida Circunvalación", 5, [0, 0, 0, 40]]];

describe("findStreets", () => {
  it("ordena las coincidencias por longitud y devuelve el punto medio", () => {
    expect(findStreets(streets, "1a calle")[0]).toEqual({ name: "1a Calle", x: 50, y: 50 });
  });
  it("ignora tildes y acepta nombres parciales", () => {
    expect(findStreets(streets, "circunvalacion")).toHaveLength(1);
    expect(findStreets(streets, "")).toHaveLength(0);
  });
});
