import { describe, expect, it } from "vitest";
import { passwordProblem } from "@/lib/password";
import { usernameProblem } from "@/lib/username";

describe("passwordProblem", () => {
  it("accepts a password that meets every rule", () => {
    expect(passwordProblem("Tomato42soup")).toBeNull();
  });

  it("names the first rule that is missing", () => {
    expect(passwordProblem("Ab1")).toContain("8 characters");
    expect(passwordProblem("TOMATO42")).toContain("lowercase");
    expect(passwordProblem("tomato42")).toContain("uppercase");
    expect(passwordProblem("Tomatoes")).toContain("number");
    expect(passwordProblem(`Aa1${"x".repeat(80)}`)).toContain("72");
  });
});

describe("usernameProblem", () => {
  it("accepts simple names", () => {
    for (const name of ["Sam", "chef_marleo", "a12"]) expect(usernameProblem(name), name).toBeNull();
  });

  it("refuses names that are too short, too long, or could be read as an email", () => {
    for (const name of ["ab", "1chef", "_sam", "sam@example.com", "sam smith", "x".repeat(21), ""]) {
      expect(usernameProblem(name), name).not.toBeNull();
    }
  });
});
