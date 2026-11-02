import type { IconName } from "../components/Icon";

export const defaultCategories = [
  "Bug",
  "Documentation",
  "Feature",
  "Infrastructure",
  "Interface",
  "Investigation",
  "Migration",
  "Performance",
  "Refactoring",
  "Security",
  "Tests",
  "Validation",
] as const;

export const isDefaultCategory = (name: string) =>
  defaultCategories.some(
    (category) => category.toLowerCase() === name.trim().toLowerCase(),
  );

const icons: Record<string, IconName> = {
  feature: "rocket",
  funcionalidade: "rocket",
  bug: "bug",
  fix: "bug",
  correcao: "bug",
  investigation: "search",
  investigacao: "search",
  refactoring: "blocks",
  refatoracao: "blocks",
  interface: "palette",
  documentation: "navNotes",
  documentacao: "navNotes",
  infrastructure: "server",
  infraestrutura: "server",
  migration: "arrowsSwap",
  migracao: "arrowsSwap",
  performance: "gauge",
  desempenho: "gauge",
  security: "shield",
  seguranca: "shield",
  tests: "flask",
  testes: "flask",
  validation: "circleCheck",
  validacao: "circleCheck",
};

export function categoryIcon(name: string): IconName {
  const key = name
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return icons[key] ?? "categoryTag";
}
