import { describe, expect, it } from "vitest";
import { findStreets, streetAt, type Street } from "@/lib/streets";

const streets: Street[] = [["1a Calle", 3, [0, 0, 10, 0]], ["1a Calle", 3, [0, 50, 100, 50]], ["Avenida Circunvalación", 5, [0, 0, 0, 40]]];

describe("findStreets", () => {
  it("ordena las coincidencias por longitud y devuelve el punto medio", () => {
    expect(findStreets(streets, "1a calle")[0]).toMatchObject({ name: "1a Calle", x: 50, y: 50 });
  });
  it("une los tramos conectados y separa los lejanos", () => {
    const parts: Street[] = [["A", 3, [0, 0, 10, 0]], ["A", 3, [12, 0, 30, 0]], ["A", 3, [0, 500, 10, 500]]];
    expect(findStreets(parts, "a").map((m) => m.parts.length)).toEqual([2, 1]);
    expect(streetAt(parts, 5, 3, 6)?.parts).toHaveLength(2);
    expect(streetAt(parts, 5, 100, 6)).toBeNull();
  });
  it("ignora tildes y acepta nombres parciales", () => {
    expect(findStreets(streets, "circunvalacion")).toHaveLength(1);
    expect(findStreets(streets, "")).toHaveLength(0);
  });
});
