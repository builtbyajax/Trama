import { useLayoutEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import type { Project } from "../lib/types";
import { Icon } from "./Icon";
import { ProjectMark } from "./ProjectMark";
import { Select } from "./Select";

const maxVisibleProjects = 5;

export function ArchiveProjectFilter({
  projects,
  value,
  onChange,
}: {
  projects: Project[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const filter = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [{ count, showAll }, setFit] = useState({ count: 0, showAll: false });
  const allLabel = t("All projects");
  const moreLabel = t("More projects");
  const candidates = projects.slice(0, maxVisibleProjects);

  useLayoutEffect(() => {
    const row = filter.current;
    const sizes = measure.current;
    if (!row || !sizes) return;

    const fit = () => {
      const [all, ...widths] = Array.from(
        sizes.children,
        (element) => element.getBoundingClientRect().width,
      );
      const gap = parseFloat(getComputedStyle(row).columnGap);
      const menu = widths.pop()! + gap;
      const available = row.getBoundingClientRect().width;
      let used = all;
      let count = 0;
      for (const width of widths) {
        const next = used + gap + width;
        const hasOverflow = count + 1 < projects.length;
        if (next + (hasOverflow ? menu : 0) > available) break;
        used = next;
        count++;
      }
      const showAll = count > 0 || all + menu <= available;
      setFit((previous) =>
        previous.count === count && previous.showAll === showAll
          ? previous
          : { count, showAll },
      );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    observer.observe(sizes);
    return () => observer.disconnect();
  }, [projects]);

  function pill(project: Project | null) {
    const id = project?.id ?? null;
    return (
      <button
        key={id ?? "*"}
        type="button"
        aria-pressed={value === id}
        className={`chip-button${value === id ? " on" : ""}`}
        data-tooltip={project?.name}
        onClick={() => onChange(id)}
      >
        {project && <ProjectMark project={project} plain />}
        <span className="truncate button-label">
          {project?.name ?? allLabel}
        </span>
      </button>
    );
  }

  const hidden = projects.slice(count);
  const selected = hidden.find((project) => project.id === value);
  return (
    <div
      ref={filter}
      className="archive-projects"
      role="group"
      aria-label={t("Project")}
    >
      <div
        ref={measure}
        className="archive-project-measure"
        inert
        aria-hidden="true"
      >
        {pill(null)}
        {candidates.map(pill)}
        <span className="archive-project-overflow" />
      </div>
      {showAll && pill(null)}
      {candidates.slice(0, count).map(pill)}
      {hidden.length > 0 && (
        <Select
          className={`archive-project-overflow${selected ? " on" : ""}`}
          size="sm"
          align="end"
          label={selected ? `${moreLabel} · ${selected.name}` : moreLabel}
          mark={<Icon name="more" size={15} />}
          search={t("Find project…")}
          value={selected?.id ?? ""}
          onChange={(id) => onChange(id || null)}
          options={[
            ...(!showAll ? [{ value: "", label: allLabel }] : []),
            ...hidden.map((project) => ({
              value: project.id,
              label: project.name,
              icon: <ProjectMark project={project} plain />,
            })),
          ]}
        />
      )}
    </div>
  );
}
