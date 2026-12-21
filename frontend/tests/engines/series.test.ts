import { describe, expect, it } from "vitest";
import {
  closestSample,
  linePath,
  oppositeKey,
  valueRange,
} from "@/engines/domain/series";

const samples = [0, 200, 400].map((timestamp_ms) => ({ timestamp_ms }));

it.each([
  [-50, 0],
  [99, 0],
  [101, 1],
  [9999, 2],
])("amostra mais próxima de %i ms", (time, index) => {
  expect(closestSample(samples, time)).toBe(index);
});

it("lado oposto só existe em medida com lado", () => {
  expect(oppositeKey("left_knee")).toBe("right_knee");
  expect(oppositeKey("right_knee")).toBe("left_knee");
  expect(oppositeKey("pelvis_tilt")).toBeNull();
});

it("faixa de valores ignora lacunas", () => {
  expect(valueRange([null, 5, -2])).toEqual([-2, 5]);
  expect(valueRange([null])).toEqual([0, 1]);
});

describe("linePath", () => {
  const same = (value: number) => value;
  it("interrompe o traço na lacuna, sem interpolar", () => {
    expect(linePath([1, 2, null, 4, 5], same, same)).toBe(
      "M0,1 L1,2 M3,4 L4,5 ",
    );
  });
  it("vazio sem medida", () => {
    expect(linePath([null, null], same, same)).toBe("");
  });
});
