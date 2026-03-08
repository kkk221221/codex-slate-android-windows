import { useMemo, useRef, useState } from "react";
import type { WorkspaceProject } from "../../../shared/appserver";
import { AnchoredMenu, type AnchorRect } from "../shared/AnchoredMenu";
import { SessionIcon } from "./SessionIcon";

interface SessionNewThreadViewProps {
  projects: WorkspaceProject[];
  selectedProjectId: string | null;
  onSelectProject: (projectId: string) => void;
  onAddProject: () => void;
  onUsePromptSuggestion?: (prompt: string) => void;
}

const NEW_THREAD_SUGGESTIONS = [
  {
    id: "snake",
    icon: "gamepad-2" as const,
    iconClassName: "suggestion-card__icon",
    label: "Create a classic snake game",
    prompt: "Create a classic snake game.",
  },
  {
    id: "bugs",
    icon: "search" as const,
    iconClassName: "suggestion-card__icon suggestion-card__icon--blue",
    label: "Find and fix a bugs in my code",
    prompt: "Find and fix bugs in my code.",
  },
  {
    id: "pdf",
    icon: "file-text" as const,
    iconClassName: "suggestion-card__icon",
    label: "Summarize this app in a $pdf",
    prompt: "Summarize this app in a PDF.",
  },
] as const;

function basenameFromPath(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalized.split("/").filter(Boolean).at(-1) ?? path;
}

function toAnchorRect(element: HTMLElement): AnchorRect {
  const rect = element.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  };
}

export function SessionNewThreadView({
  projects,
  selectedProjectId,
  onSelectProject,
  onAddProject,
  onUsePromptSuggestion,
}: SessionNewThreadViewProps) {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [projectMenuAnchor, setProjectMenuAnchor] = useState<AnchorRect | null>(null);
  const projectTriggerRef = useRef<HTMLButtonElement | null>(null);
  const selectedProject =
    projects.find((project) => project.id === selectedProjectId) ??
    projects[0] ??
    null;

  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const project of projects) {
      const title = project.name?.trim() || basenameFromPath(project.primaryRoot || project.roots[0] || "");
      counts.set(title, (counts.get(title) ?? 0) + 1);
    }
    return counts;
  }, [projects]);

  const selectedTitle =
    selectedProject?.name?.trim() ||
    (selectedProject
      ? basenameFromPath(selectedProject.primaryRoot || selectedProject.roots[0] || "")
      : "Select project");

  const openProjectMenu = () => {
    if (!projectTriggerRef.current) {
      return;
    }
    setProjectMenuAnchor(toAnchorRect(projectTriggerRef.current));
    setProjectMenuOpen(true);
  };

  return (
    <section className="session-new-thread" aria-labelledby="new-thread-selector-title">
      <div className="welcome session-new-thread__welcome">
        <SessionIcon name="cloud" size={48} className="session-new-thread__hero-icon" />
        <div className="session-new-thread__title-stack">
          <div className="session-new-thread__title">Let's build</div>
          <button
            ref={projectTriggerRef}
            type="button"
            id="new-thread-selector-title"
            className="session-new-thread__project-trigger"
            aria-haspopup="menu"
            aria-expanded={projectMenuOpen ? "true" : "false"}
            onClick={() => (projectMenuOpen ? setProjectMenuOpen(false) : openProjectMenu())}
          >
            <span className="session-new-thread__project-pill-label">
              {selectedTitle}
            </span>
            <SessionIcon name="chevron-down" size={18} className="session-new-thread__project-pill-caret" />
          </button>
        </div>
      </div>

      <div className="suggestions session-new-thread__suggestions">
        <div className="session-new-thread__projects-header">Explore more</div>
        <div className="suggestions__cards session-new-thread__suggestions-cards">
          {NEW_THREAD_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion.id}
              type="button"
              className="suggestion-card suggestion-card--button"
              onClick={() => onUsePromptSuggestion?.(suggestion.prompt)}
            >
              <SessionIcon
                name={suggestion.icon}
                size={24}
                className={suggestion.iconClassName}
              />
              <span className="suggestion-card__label">{suggestion.label}</span>
            </button>
          ))}
        </div>
      </div>

      <AnchoredMenu
        open={projectMenuOpen}
        anchorRect={projectMenuAnchor}
        onClose={() => setProjectMenuOpen(false)}
        width={320}
        align="center"
      >
        <div className="session-new-thread__menu" role="menu" aria-label="Choose project">
          <div className="session-new-thread__menu-title">Choose your project</div>
          <div className="session-new-thread__menu-list" role="listbox" aria-label="Projects">
            {projects.map((project) => {
              const rootPath = project.primaryRoot || project.roots[0] || "";
              const title = project.name?.trim() || basenameFromPath(rootPath);
              const showMeta = (duplicateNames.get(title) ?? 0) > 1 && rootPath.length > 0;
              const selected = project.id === selectedProject?.id;

              return (
              <button
                key={project.id}
                type="button"
                role="option"
                aria-selected={selected}
                className={`session-new-thread__menu-row${selected ? " is-selected" : ""}`}
                onClick={() => {
                  onSelectProject(project.id);
                  setProjectMenuOpen(false);
                }}
              >
                <span className="session-new-thread__menu-row-icon">
                  <SessionIcon name="folder" size={18} />
                </span>
                <span className="session-new-thread__menu-row-copy">
                  <span className="session-new-thread__menu-row-title">{title}</span>
                  {showMeta ? <span className="session-new-thread__menu-row-meta">{rootPath}</span> : null}
                </span>
                <span className="session-new-thread__menu-row-check" aria-hidden={!selected}>
                  {selected ? <SessionIcon name="check" size={16} /> : null}
                </span>
              </button>
              );
            })}
          </div>
          <div className="session-new-thread__menu-divider" />
          <button
            type="button"
            className="session-new-thread__menu-add"
            onClick={() => {
              setProjectMenuOpen(false);
              onAddProject();
            }}
          >
            <SessionIcon name="folder-plus" size={18} />
            <span>Add new project</span>
          </button>
        </div>
      </AnchoredMenu>
    </section>
  );
}
