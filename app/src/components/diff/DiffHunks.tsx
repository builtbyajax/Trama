import { memo, useId, useState, type CSSProperties } from "react";
import { gitDiffContext } from "../../lib/api";
import { changedRange, pairLines } from "../../lib/diff";
import type { DiffLine, FileDiff } from "../../lib/types";
import { Icon } from "../Icon";
import { LoadingMark } from "../Loading";
import { t } from "../../lib/i18n";

const sign = (line: DiffLine | null) =>
  line?.kind === "addition" ? "+" : line?.kind === "deletion" ? "−" : " ";

function Text({
  line,
  counterpart,
}: {
  line: DiffLine | null;
  counterpart?: DiffLine | null;
}) {
  if (!line) return <code />;
  const paired =
    counterpart && line.kind !== "context" && counterpart.kind !== "context"
      ? changedRange(line.text, counterpart.text)
      : null;
  // Marks only a part of a line that was edited; a line rewritten from scratch stays plain.
  const range =
    paired &&
    (paired.before || paired.after) &&
    paired.changed.length <= line.text.length * 0.8
      ? paired
      : null;
  return (
    <code>
      {range ? (
        <>
          {range.before}
          <mark>{range.changed}</mark>
          {range.after}
        </>
      ) : (
        line.text
      )}
      {line.missingNewline && (
        <span
          className="newline-note"
          data-tooltip={t("No newline at end of file")}
        >
          {" "}
          ↵
        </span>
      )}
    </code>
  );
}

function Cell({
  line,
  side,
  counterpart,
}: {
  line: DiffLine | null;
  side: "old" | "new";
  counterpart: DiffLine | null;
}) {
  return (
    <div className={`diff-cell ${line?.kind ?? "blank"}`}>
      <span className="line-number">
        {side === "old" ? line?.oldNumber : line?.newNumber}
      </span>
      <span className="line-sign">{sign(line)}</span>
      <Text line={line} counterpart={counterpart} />
    </div>
  );
}

type Layout = "side" | "inline";

function DiffRows({ lines, layout }: { lines: DiffLine[]; layout: Layout }) {
  const pairs = pairLines(lines);
  const counterpart = new Map<DiffLine, DiffLine | null>();
  if (layout === "inline") {
    for (const { left, right } of pairs) {
      if (left === right) continue;
      if (left) counterpart.set(left, right);
      if (right) counterpart.set(right, left);
    }
  }
  return (
    <div className="diff-row-group">
      <div className="diff-rows">
        {layout === "side"
          ? pairs.map(({ left, right }, index) => (
              <div className="diff-pair" key={index}>
                <Cell
                  line={left}
                  side="old"
                  counterpart={left === right ? null : right}
                />
                <Cell
                  line={right}
                  side="new"
                  counterpart={left === right ? null : left}
                />
              </div>
            ))
          : lines.map((line, index) => (
              <div key={index} className={`diff-inline ${line.kind}`}>
                <span className="gutter">
                  <span className="line-number">{line.oldNumber}</span>
                  <span className="line-number">{line.newNumber}</span>
                  <span className="line-sign">{sign(line)}</span>
                </span>
                <Text line={line} counterpart={counterpart.get(line) ?? null} />
              </div>
            ))}
      </div>
    </div>
  );
}

function ContextGap({
  projectId,
  blob,
  oldStart,
  newStart,
  count,
  label,
  section,
  layout,
}: {
  projectId: string;
  blob: string;
  oldStart: number;
  newStart: number;
  count: number;
  label: string;
  section: string;
  layout: Layout;
}) {
  const id = useId();
  const [lines, setLines] = useState<DiffLine[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function toggle() {
    if (loading) return;
    if (lines) {
      setExpanded(!expanded);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const text = await gitDiffContext(projectId, blob, oldStart, count);
      setLines(
        text.map((line, index) => ({
          kind: "context",
          oldNumber: oldStart + index,
          newNumber: newStart + index,
          text: line,
          missingNewline: false,
        })),
      );
      setExpanded(true);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="hunk-gap">
        <button
          type="button"
          className="hunk-gap-toggle"
          aria-expanded={expanded}
          aria-controls={id}
          aria-disabled={loading || undefined}
          onClick={() => void toggle()}
        >
          <Icon name={expanded ? "collapse" : "expand"} size={11} />
          <span className="truncate">{label}</span>
        </button>
        {section && <code>{section}</code>}
        {loading && <LoadingMark label={t("Loading unchanged lines…")} />}
      </div>
      {failed && (
        <p className="hunk-context-error" role="alert">
          {t("Couldn't load unchanged lines. Try again.")}
        </p>
      )}
      <div
        id={id}
        className="hunk-context"
        data-expanded={expanded}
        inert={!expanded}
      >
        <div className="hunk-context-rows">
          {lines && <DiffRows lines={lines} layout={layout} />}
        </div>
      </div>
    </>
  );
}

/** Hunks of one file; the gutter width follows the largest line number. */
export const DiffHunks = memo(function DiffHunks({
  projectId,
  file,
  layout,
}: {
  projectId: string;
  file: FileDiff;
  layout: Layout;
}) {
  const largest = Math.max(
    1,
    ...file.hunks.map((h) =>
      Math.max(h.oldStart + h.oldCount, h.newStart + h.newCount),
    ),
  );
  const style = {
    "--num-w": `${String(largest).length + 2}ch`,
  } as CSSProperties;
  return (
    <div className="diff-hunks" style={style}>
      {file.hunks.map((hunk, hi) => {
        const previous = file.hunks[hi - 1];
        const oldStart = previous
          ? previous.oldStart + Math.max(1, previous.oldCount)
          : 1;
        const newStart = previous
          ? previous.newStart + Math.max(1, previous.newCount)
          : 1;
        const skipped = hunk.oldStart + Number(hunk.oldCount === 0) - oldStart;
        const label =
          skipped <= 0
            ? ""
            : previous
              ? skipped === 1
                ? t("1 unchanged line")
                : t("{0} unchanged lines", [skipped])
              : skipped === 1
                ? t("1 unchanged line above")
                : t("{0} unchanged lines above", [skipped]);
        return (
          <section key={hi} className="diff-hunk">
            {label && file.oldBlob ? (
              <ContextGap
                projectId={projectId}
                blob={file.oldBlob}
                oldStart={oldStart}
                newStart={newStart}
                count={skipped}
                label={label}
                section={hunk.section}
                layout={layout}
              />
            ) : (
              (label || hunk.section) && (
                <div className="hunk-gap">
                  {label && <span>{label}</span>}
                  {hunk.section && <code>{hunk.section}</code>}
                </div>
              )
            )}
            <DiffRows lines={hunk.lines} layout={layout} />
          </section>
        );
      })}
    </div>
  );
});
