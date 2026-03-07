import { Fragment, useMemo, type ReactNode } from "react";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

interface MarkdownNode {
  type: string;
  value?: string;
  depth?: number;
  url?: string;
  alt?: string;
  lang?: string | null;
  ordered?: boolean;
  start?: number | null;
  checked?: boolean | null;
  children?: MarkdownNode[];
}

interface MarkdownRendererProps {
  markdown: string;
  className?: string;
  linkBasePath?: string | null;
}

const processor = unified().use(remarkParse).use(remarkGfm);

type LinkMeta =
  | {
      kind: "external";
      href: string;
    }
  | {
      kind: "local";
      href: string;
    };

function isWindowsAbsolutePath(value: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(value) || /^\\\\/.test(value);
}

function isSlashPrefixedWindowsAbsolutePath(value: string): boolean {
  return /^\/[A-Za-z]:[\\/]/.test(value);
}

function isExternalLink(value: string): boolean {
  return /^(https?|mailto):/i.test(value);
}

function isFileUrl(value: string): boolean {
  return /^file:\/\//i.test(value);
}

function preferredSeparator(value: string | null | undefined): "\\" | "/" {
  return value?.includes("\\") ? "\\" : "/";
}

function normalizeAbsolutePath(value: string, separator: "\\" | "/"): string {
  const normalized = separator === "\\" ? value.replace(/\//g, "\\") : value.replace(/\\/g, "/");
  if (separator === "\\") {
    return normalized.replace(/\\{2,}/g, "\\");
  }
  return normalized.replace(/\/{2,}/g, "/");
}

function fileUrlFromPath(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  if (isWindowsAbsolutePath(path)) {
    return `file:///${normalized.replace(/^\/+/, "")}${normalized.endsWith("/") ? "" : "/"}`;
  }
  if (normalized.startsWith("/")) {
    return `file://${normalized}${normalized.endsWith("/") ? "" : "/"}`;
  }
  return `file:///${normalized}${normalized.endsWith("/") ? "" : "/"}`;
}

function fileUrlToPath(url: string, separator: "\\" | "/"): string | null {
  try {
    const parsed = new URL(url);
    let pathname = decodeURIComponent(parsed.pathname);
    if (/^\/[A-Za-z]:/.test(pathname)) {
      pathname = pathname.slice(1);
    } else if (parsed.host) {
      pathname = `//${parsed.host}${pathname}`;
    }
    return normalizeAbsolutePath(pathname, separator);
  } catch {
    return null;
  }
}

function resolveLocalPath(rawHref: string, basePath: string | null | undefined): string | null {
  const href = rawHref.trim();
  if (!href || href.startsWith("#") || isExternalLink(href)) {
    return null;
  }

  const separator = preferredSeparator(basePath);
  if (isFileUrl(href)) {
    return fileUrlToPath(href, separator);
  }
  if (isWindowsAbsolutePath(href)) {
    return normalizeAbsolutePath(href, separator);
  }
  if (isSlashPrefixedWindowsAbsolutePath(href)) {
    return normalizeAbsolutePath(href.slice(1), separator);
  }
  if (href.startsWith("/")) {
    if (basePath && /^[A-Za-z]:/.test(basePath)) {
      return normalizeAbsolutePath(`${basePath.slice(0, 2)}${href}`, separator);
    }
    return normalizeAbsolutePath(href, separator);
  }
  if (!basePath) {
    return null;
  }

  try {
    const baseUrl = fileUrlFromPath(basePath);
    const resolvedUrl = new URL(href.replace(/\\/g, "/"), baseUrl).toString();
    return fileUrlToPath(resolvedUrl, separator);
  } catch {
    return null;
  }
}

function linkMetaFor(url: string | undefined, basePath: string | null | undefined): LinkMeta {
  const href = url ?? "#";
  const resolvedPath = resolveLocalPath(href, basePath);
  if (resolvedPath) {
    return {
      kind: "local",
      href,
    };
  }
  return {
    kind: "external",
    href,
  };
}

function renderTableRow(
  node: MarkdownNode,
  key: string,
  header: boolean,
  linkBasePath?: string | null,
): ReactNode {
  const cells = node.children ?? [];
  return (
    <tr key={key}>
      {cells.map((cell, index) => {
        const CellTag = header ? "th" : "td";
        return (
          <CellTag key={`${key}-cell-${index}`} className="markdown-content__table-cell">
            {renderChildren(cell.children, `${key}-cell-${index}`, linkBasePath)}
          </CellTag>
        );
      })}
    </tr>
  );
}

function renderNode(node: MarkdownNode, key: string, linkBasePath?: string | null): ReactNode {
  switch (node.type) {
    case "text":
      return <Fragment key={key}>{node.value ?? ""}</Fragment>;
    case "paragraph":
      return <p key={key} className="markdown-content__p">{renderChildren(node.children, key, linkBasePath)}</p>;
    case "strong":
      return <strong key={key}>{renderChildren(node.children, key, linkBasePath)}</strong>;
    case "emphasis":
      return <em key={key}>{renderChildren(node.children, key, linkBasePath)}</em>;
    case "delete":
      return <del key={key}>{renderChildren(node.children, key, linkBasePath)}</del>;
    case "inlineCode":
      return <code key={key} className="markdown-content__inline-code">{node.value ?? ""}</code>;
    case "code":
      return (
        <pre key={key} className="markdown-content__pre">
          <code className="markdown-content__code">{node.value ?? ""}</code>
        </pre>
      );
    case "heading": {
      const depth = Math.min(Math.max(node.depth ?? 1, 1), 4);
      const tagName = (`h${depth}`) as "h1" | "h2" | "h3" | "h4";
      const HeadingTag = tagName;
      return (
        <HeadingTag key={key} className={`markdown-content__heading markdown-content__heading--${depth}`}>
          {renderChildren(node.children, key, linkBasePath)}
        </HeadingTag>
      );
    }
    case "blockquote":
      return <blockquote key={key} className="markdown-content__blockquote">{renderChildren(node.children, key, linkBasePath)}</blockquote>;
    case "list": {
      const ListTag = node.ordered ? "ol" : "ul";
      return (
        <ListTag
          key={key}
          className={`markdown-content__list${node.ordered ? " markdown-content__list--ordered" : ""}`}
          start={node.ordered ? node.start ?? 1 : undefined}
        >
          {renderChildren(node.children, key, linkBasePath)}
        </ListTag>
      );
    }
    case "listItem": {
      const checked = typeof node.checked === "boolean" ? node.checked : null;
      return (
        <li key={key} className={`markdown-content__list-item${checked !== null ? " markdown-content__list-item--task" : ""}`}>
          {checked !== null ? (
            <span className={`markdown-content__task-indicator${checked ? " is-checked" : ""}`} aria-hidden="true" />
          ) : null}
          <div className="markdown-content__list-item-body">{renderChildren(node.children, key, linkBasePath)}</div>
        </li>
      );
    }
    case "link": {
      const linkMeta = linkMetaFor(node.url, linkBasePath);
      if (linkMeta.kind === "local") {
        return <Fragment key={key}>{renderChildren(node.children, key, linkBasePath)}</Fragment>;
      }
      return (
        <a
          key={key}
          className="markdown-content__link"
          href={linkMeta.href}
          target={linkMeta.kind === "external" ? "_blank" : undefined}
          rel={linkMeta.kind === "external" ? "noreferrer" : undefined}
        >
          {renderChildren(node.children, key, linkBasePath)}
        </a>
      );
    }
    case "image":
      return (
        <img
          key={key}
          className="markdown-content__image"
          src={node.url ?? ""}
          alt={node.alt ?? ""}
        />
      );
    case "thematicBreak":
      return <hr key={key} className="markdown-content__rule" />;
    case "break":
      return <br key={key} />;
    case "table": {
      const rows = node.children ?? [];
      const [headRow, ...bodyRows] = rows;
      return (
        <div key={key} className="markdown-content__table-wrap">
          <table className="markdown-content__table">
            {headRow ? <thead>{renderTableRow(headRow, `${key}-head`, true, linkBasePath)}</thead> : null}
            {bodyRows.length > 0 ? (
              <tbody>
                {bodyRows.map((row, index) => renderTableRow(row, `${key}-row-${index}`, false, linkBasePath))}
              </tbody>
            ) : null}
          </table>
        </div>
      );
    }
    default:
      if (node.children && node.children.length > 0) {
        return <Fragment key={key}>{renderChildren(node.children, key, linkBasePath)}</Fragment>;
      }
      return <Fragment key={key}>{node.value ?? ""}</Fragment>;
  }
}

function renderChildren(
  children: MarkdownNode[] | undefined,
  keyPrefix: string,
  linkBasePath?: string | null,
): ReactNode[] {
  if (!children || children.length === 0) {
    return [];
  }
  return children.map((child, index) => renderNode(child, `${keyPrefix}-${index}`, linkBasePath));
}

export function MarkdownRenderer({ markdown, className, linkBasePath = null }: MarkdownRendererProps) {
  const tree = useMemo(() => {
    const parsed = processor.parse(markdown);
    return processor.runSync(parsed) as MarkdownNode;
  }, [markdown]);

  return (
    <div className={className}>
      {renderChildren(tree.children, "root", linkBasePath)}
    </div>
  );
}
