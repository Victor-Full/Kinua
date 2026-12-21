import { expect, it } from "vitest";
import { formNumber, formText } from "@/engines/domain/form";

it("lê textos e números de um formulário", () => {
  const form = new FormData();
  form.set("name", "Ana");
  form.set("height", " 170.5 ");
  form.set("weight", "");
  form.set("photo", new Blob(["x"]));
  expect(formText(form, "name")).toBe("Ana");
  expect(formText(form, "missing")).toBe("");
  expect(formText(form, "photo")).toBe("");
  expect(formNumber(form, "height")).toBe(170.5);
  expect(formNumber(form, "weight")).toBeNull();
});
