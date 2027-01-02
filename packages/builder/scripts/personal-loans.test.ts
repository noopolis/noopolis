import { expect,test } from "vitest";
import { loanLabel, requestedItem } from "./personal-loans.ts";

test("a possessive on a visible label does not hide the requested type of item",()=>{
  expect(loanLabel("Kim's sewing needle")).toBe("sewing needle");
  expect(loanLabel("Lee’s coloured pencils")).toBe("pencils");
  expect(loanLabel("hammer case")).not.toBe("hammer");
  expect(requestedItem("Can I borrow the field guide?")).toBe("field guide");
});
