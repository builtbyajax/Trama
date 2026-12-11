import { describe, expect, it } from "vitest";
import {
  categoryIcon,
  defaultCategories,
  isDefaultCategory,
} from "./categories";
import { emptyInput } from "./types";

describe("category presentation", () => {
  it("protects all twelve default categories but allows custom categories", () => {
    expect(defaultCategories).toHaveLength(12);
    for (const name of defaultCategories)
      expect(isDefaultCategory(` ${name.toUpperCase()} `)).toBe(true);
    expect(isDefaultCategory("Custom")).toBe(false);
  });
  it("keeps the chosen symbols across English and Portuguese names", () => {
    expect(categoryIcon("Feature")).toBe("rocket");
    expect(categoryIcon("Bug")).toBe("bug");
    expect(categoryIcon("Fix")).toBe("bug");
    expect(categoryIcon(" Investigação ")).toBe("search");
    expect(categoryIcon("REFACTORING")).toBe("blocks");
    expect(categoryIcon("Interface")).toBe("palette");
    expect(categoryIcon("Documentação")).toBe("navNotes");
    expect(categoryIcon("Infrastructure")).toBe("server");
    expect(categoryIcon("Migration")).toBe("arrowsSwap");
    expect(categoryIcon("Performance")).toBe("gauge");
    expect(categoryIcon("Security")).toBe("shield");
    expect(categoryIcon("Tests")).toBe("flask");
    expect(categoryIcon("Validation")).toBe("circleCheck");
    expect(categoryIcon("Segurança")).toBe("shield");
    expect(categoryIcon("Migração")).toBe("arrowsSwap");
    expect(categoryIcon("Custom category")).toBe("categoryTag");
  });
  it("starts new tasks as Bug while preserving an explicitly supplied category", () => {
    expect(emptyInput("project").category).toBe("Bug");
    expect(emptyInput("project", "todo", "Feature").category).toBe("Feature");
  });
});
