import type { ReactNode } from "react";

interface FormattedMessageProps {
  text: string;
  isAssistant?: boolean;
}

function unescapeArtifacts(raw: string): string {
  return raw
    .replace(/\\---/g, "---")
    .replace(/\\([*_`#[\]|>-])/g, "$1");
}

function renderInlineFormatting(text: string): ReactNode[] {
  const cleaned = unescapeArtifacts(text);
  const parts: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      parts.push(cleaned.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (
      (token.startsWith("**") && token.endsWith("**") && token.length > 4) ||
      (token.startsWith("__") && token.endsWith("__") && token.length > 4)
    ) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-on-surface">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="font-mono-sm text-[0.88em] px-1.5 py-0.5 rounded-md bg-white/[0.07] border border-white/[0.08] text-secondary"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (linkMatch) {
        parts.push(
          <a
            key={`a-${keyIdx++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-secondary underline underline-offset-2 hover:text-primary transition-colors"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else {
      parts.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < cleaned.length) {
    parts.push(cleaned.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [cleaned];
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line: string): Array<"left" | "center" | "right"> {
  return splitTableRow(line).map((cell) => {
    if (cell.startsWith(":") && cell.endsWith(":")) return "center";
    if (cell.endsWith(":")) return "right";
    return "left";
  });
}

function isHorizontalRule(line: string): boolean {
  const cleaned = unescapeArtifacts(line).trim();
  return /^(-{3,}|\*{3,}|_{3,})$/.test(cleaned);
}

interface ParsedListItem {
  indent: number;
  ordered: boolean;
  content: string;
}

function renderListItems(items: ParsedListItem[], keyPrefix: string): ReactNode {
  if (items.length === 0) return null;

  const baseIndent = Math.min(...items.map((i) => i.indent));
  const isOrdered = items[0].ordered;
  const nodes: ReactNode[] = [];
  let idx = 0;

  while (idx < items.length) {
    const current = items[idx];
    const nested: ParsedListItem[] = [];
    let j = idx + 1;
    while (j < items.length && items[j].indent > current.indent) {
      nested.push(items[j]);
      j++;
    }

    nodes.push(
      <li key={`${keyPrefix}-li-${idx}`} className="pl-1 leading-[1.6] text-on-surface/95">
        <span>{renderInlineFormatting(current.content)}</span>
        {nested.length > 0 && (
          <div className="mt-1.5">
            {renderNestedLevel(nested, `${keyPrefix}-sub-${idx}`)}
          </div>
        )}
      </li>
    );

    idx = j;
  }

  if (isOrdered) {
    return (
      <ol
        key={keyPrefix}
        className="list-decimal pl-5 space-y-1.5 my-1.5 marker:text-secondary/85 marker:font-medium"
      >
        {nodes}
      </ol>
    );
  }

  return (
    <ul
      key={keyPrefix}
      className={`list-disc pl-5 space-y-1.5 my-1.5 ${
        baseIndent > 0 ? "marker:text-on-surface-variant" : "marker:text-secondary/80"
      }`}
    >
      {nodes}
    </ul>
  );
}

function renderNestedLevel(items: ParsedListItem[], keyPrefix: string): ReactNode {
  const isOrdered = items[0]?.ordered;
  if (isOrdered) {
    return (
      <ol className="list-decimal pl-5 space-y-1 text-on-surface-variant">
        {items.map((item, idx) => (
          <li key={`${keyPrefix}-${idx}`} className="pl-0.5 leading-[1.55]">
            {renderInlineFormatting(item.content)}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul className="list-disc pl-5 space-y-1 text-on-surface-variant">
      {items.map((item, idx) => (
        <li key={`${keyPrefix}-${idx}`} className="pl-0.5 leading-[1.55]">
          {renderInlineFormatting(item.content)}
        </li>
      ))}
    </ul>
  );
}

export default function FormattedMessage({
  text,
  isAssistant = true,
}: FormattedMessageProps) {
  if (!isAssistant) {
    return (
      <div className="space-y-1.5">
        {text.split("\n").map((line, idx) =>
          line.trim() ? (
            <p key={idx} className="leading-[1.55]">
              {line}
            </p>
          ) : (
            <div key={idx} className="h-1" aria-hidden="true" />
          )
        )}
      </div>
    );
  }

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let blockKey = 0;
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // 1. Blank line -> controlled spacing
    if (!trimmed) {
      i++;
      continue;
    }

    // 2. Suppress raw/escaped horizontal rules; keep subtle spacing instead of noisy lines
    if (isHorizontalRule(trimmed)) {
      i++;
      continue;
    }

    // 3. Fenced code block
    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i++;
      }
      blocks.push(
        <pre
          key={`code-${blockKey++}`}
          className="my-2 overflow-x-auto custom-scrollbar rounded-xl bg-black/35 border border-white/[0.09] px-3.5 py-3 font-mono-sm text-xs text-on-surface leading-relaxed"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // 4. Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      const isActionHeading = /recommended next step|next step|next action/i.test(headingText);

      if (isActionHeading) {
        blocks.push(
          <div
            key={`h-${blockKey++}`}
            className="pt-3 mt-2 border-t border-emerald-400/20 font-headline-lg text-xs uppercase tracking-wider font-semibold text-secondary"
          >
            {renderInlineFormatting(headingText)}
          </div>
        );
      } else if (level <= 2) {
        blocks.push(
          <h4
            key={`h-${blockKey++}`}
            className="font-headline-lg text-sm sm:text-[15px] font-semibold text-on-surface pt-2 first:pt-0"
          >
            {renderInlineFormatting(headingText)}
          </h4>
        );
      } else {
        blocks.push(
          <h5
            key={`h-${blockKey++}`}
            className="font-headline-lg text-[13px] sm:text-sm font-semibold text-secondary pt-1.5 first:pt-0"
          >
            {renderInlineFormatting(headingText)}
          </h5>
        );
      }
      i++;
      continue;
    }

    // 5. Markdown Table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && !isHorizontalRule(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }

      blocks.push(
        <div
          key={`tbl-${blockKey++}`}
          className="my-2 overflow-x-auto custom-scrollbar rounded-xl border border-white/[0.1] bg-white/[0.025]"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-white/[0.045] border-b border-white/[0.09]">
                {headers.map((header, colIdx) => {
                  const align = alignments[colIdx] || "left";
                  return (
                    <th
                      key={colIdx}
                      className={`px-3 py-2 font-semibold text-on-surface whitespace-nowrap ${
                        align === "right"
                          ? "text-right"
                          : align === "center"
                          ? "text-center"
                          : "text-left"
                      }`}
                    >
                      {renderInlineFormatting(header)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-white/[0.025] transition-colors">
                  {headers.map((_, colIdx) => {
                    const align = alignments[colIdx] || "left";
                    const cellText = row[colIdx] || "";
                    return (
                      <td
                        key={colIdx}
                        className={`px-3 py-2 text-on-surface/90 align-top leading-snug ${
                          align === "right"
                            ? "text-right tabular-nums"
                            : align === "center"
                            ? "text-center"
                            : "text-left"
                        }`}
                      >
                        {renderInlineFormatting(cellText)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 6. Blockquote (> ...)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="my-1.5 rounded-xl bg-white/[0.045] border border-white/[0.11] px-3.5 py-2.5 text-xs sm:text-[13px] text-on-surface leading-[1.6] space-y-1"
        >
          {quoteLines.map((ql, qIdx) =>
            ql.trim() ? (
              <p key={qIdx}>{renderInlineFormatting(ql)}</p>
            ) : (
              <div key={qIdx} className="h-1" aria-hidden="true" />
            )
          )}
        </blockquote>
      );
      continue;
    }

    // 7. Unordered or Ordered List (with up to 2 levels of nesting)
    const listMatch = rawLine.match(/^(\s*)(?:([-*•])|(\d+)[.)])\s+(.+)$/);
    if (listMatch) {
      const listItems: ParsedListItem[] = [];
      const firstOrdered = Boolean(listMatch[3]);

      while (i < lines.length) {
        const lineItemMatch = lines[i].match(/^(\s*)(?:([-*•])|(\d+)[.)])\s+(.+)$/);
        if (!lineItemMatch) break;
        const indent = lineItemMatch[1].length;
        const ordered = Boolean(lineItemMatch[3]);
        // Break into separate list block if switching top-level list type
        if (indent === 0 && listItems.length > 0 && ordered !== firstOrdered) {
          break;
        }
        listItems.push({
          indent,
          ordered,
          content: lineItemMatch[4],
        });
        i++;
      }

      blocks.push(renderListItems(listItems, `list-${blockKey++}`));
      continue;
    }

    // 8. Standalone Bold Sub-Label (e.g. **Current style** or **1. Strengthen TypeScript**)
    const boldLabelMatch = trimmed.match(/^\*\*([^*]+)\*\*$/);
    if (boldLabelMatch) {
      const labelText = boldLabelMatch[1].trim();
      const isActionLabel = /recommended next step|next step/i.test(labelText);
      blocks.push(
        <div
          key={`lbl-${blockKey++}`}
          className={`font-semibold text-[13px] sm:text-sm ${
            isActionLabel
              ? "pt-3 mt-2 border-t border-emerald-400/20 text-secondary"
              : "pt-1.5 text-on-surface"
          }`}
        >
          {labelText}
        </div>
      );
      i++;
      continue;
    }

    // 9. Standard Paragraph (merge consecutive plain text lines into clean prose)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const nextRaw = lines[i];
      const nextTrimmed = nextRaw.trim();
      if (
        !nextTrimmed ||
        isHorizontalRule(nextTrimmed) ||
        nextTrimmed.startsWith("```") ||
        nextTrimmed.startsWith(">") ||
        /^(#{1,4})\s+/.test(nextTrimmed) ||
        /^\*\*[^*]+\*\*$/.test(nextTrimmed) ||
        /^(\s*)(?:[-*•]|\d+[.)])\s+/.test(nextRaw) ||
        (nextTrimmed.includes("|") &&
          i + 1 < lines.length &&
          isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(nextTrimmed);
      i++;
    }

    blocks.push(
      <p key={`p-${blockKey++}`} className="leading-[1.64] text-on-surface/95">
        {renderInlineFormatting(paraLines.join(" "))}
      </p>
    );
  }

  return <div className="space-y-2.5 text-[13px] sm:text-sm">{blocks}</div>;
}
