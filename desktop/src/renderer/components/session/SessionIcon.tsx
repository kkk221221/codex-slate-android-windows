import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bold,
  Brain,
  Check,
  Hammer,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CheckCircle,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock3,
  Code,
  Compass,
  CornerDownLeft,
  Cpu,
  Download,
  EllipsisVertical,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  GitCommit,
  Cloud,
  FileText,
  Folder,
  FolderPlus,
  FolderTree,
  Gamepad2,
  GitBranch,
  GitBranchPlus,
  GitPullRequest,
  Github,
  Hand,
  Italic,
  Layers,
  Lightbulb,
  Link,
  List,
  ListFilter,
  Loader,
  Minus,
  Lock,
  Mic,
  Network,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Pencil,
  Pin,
  Plug,
  Plus,
  Redo,
  RefreshCw,
  RotateCw,
  Scan,
  Search,
  Settings,
  ShieldAlert,
  SquarePlus,
  Square,
  Sparkles,
  Terminal,
  Type,
  Undo,
  User,
  Wrench,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type SessionIconName =
  // Material Symbols Rounded (see base.css import)
  | "edit"
  | "schedule"
  // lucide
  | "archive"
  | "arrow-left"
  | "arrow-right"
  | "panel-left"
  | "layers"
  | "folder-plus"
  | "folder"
  | "pin"
  | "hammer"
  | "git-commit"
  | "chevron-down"
  | "chevron-left"
  | "chevron-right"
  | "chevron-up"
  | "check"
  | "check-circle"
  | "circle"
  | "circle-check"
  | "circle-help"
  | "circle-x"
  | "clock-3"
  | "terminal"
  | "square-plus"
  | "square"
  | "sparkles"
  | "panel-right"
  | "plus"
  | "code"
  | "lock"
  | "mic"
  | "arrow-up"
  | "shield-alert"
  | "git-branch"
  | "git-branch-plus"
  | "git-pull-request"
  | "cloud"
  | "gamepad-2"
  | "search"
  | "file-text"
  | "bold"
  | "brain"
  | "compass"
  | "corner-down-left"
  | "cpu"
  | "download"
  | "ellipsis-vertical"
  | "external-link"
  | "eye"
  | "eye-off"
  | "file"
  | "folder-tree"
  | "github"
  | "hand"
  | "italic"
  | "lightbulb"
  | "link"
  | "list"
  | "list-filter"
  | "loader"
  | "minus"
  | "network"
  | "plug"
  | "notebook-pen"
  | "pencil"
  | "redo"
  | "refresh-cw"
  | "rotate-cw"
  | "scan"
  | "settings"
  | "type"
  | "undo"
  | "user"
  | "wrench"
  | "x";

interface SessionIconProps {
  name: SessionIconName;
  size?: number;
  className?: string;
}

const LUCIDE_MAP: Record<Exclude<SessionIconName, "edit" | "schedule">, LucideIcon> = {
  archive: Archive,
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "panel-left": PanelLeft,
  layers: Layers,
  "folder-plus": FolderPlus,
  folder: Folder,
  pin: Pin,
  hammer: Hammer,
  "git-commit": GitCommit,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  "chevron-up": ChevronUp,
  check: Check,
  "check-circle": CheckCircle,
  circle: Circle,
  "circle-check": CircleCheck,
  "circle-help": CircleHelp,
  "circle-x": CircleX,
  "clock-3": Clock3,
  terminal: Terminal,
  "square-plus": SquarePlus,
  square: Square,
  sparkles: Sparkles,
  "panel-right": PanelRight,
  plus: Plus,
  code: Code,
  lock: Lock,
  mic: Mic,
  "arrow-up": ArrowUp,
  "shield-alert": ShieldAlert,
  "git-branch": GitBranch,
  "git-branch-plus": GitBranchPlus,
  "git-pull-request": GitPullRequest,
  cloud: Cloud,
  "gamepad-2": Gamepad2,
  search: Search,
  "file-text": FileText,
  bold: Bold,
  brain: Brain,
  compass: Compass,
  "corner-down-left": CornerDownLeft,
  cpu: Cpu,
  download: Download,
  "ellipsis-vertical": EllipsisVertical,
  "external-link": ExternalLink,
  eye: Eye,
  "eye-off": EyeOff,
  file: File,
  "folder-tree": FolderTree,
  github: Github,
  hand: Hand,
  italic: Italic,
  lightbulb: Lightbulb,
  link: Link,
  list: List,
  "list-filter": ListFilter,
  loader: Loader,
  minus: Minus,
  network: Network,
  plug: Plug,
  "notebook-pen": NotebookPen,
  pencil: Pencil,
  redo: Redo,
  "refresh-cw": RefreshCw,
  "rotate-cw": RotateCw,
  scan: Scan,
  settings: Settings,
  type: Type,
  undo: Undo,
  user: User,
  wrench: Wrench,
  x: X,
};

export function SessionIcon({ name, size = 14, className }: SessionIconProps) {
  if (name === "edit" || name === "schedule") {
    return (
      <span
        className={`session-icon session-icon--material${className ? ` ${className}` : ""}`}
        style={{ fontSize: `${size}px` }}
        aria-hidden="true"
      >
        {name}
      </span>
    );
  }

  const Icon = LUCIDE_MAP[name];
  if (!Icon) {
    return null;
  }

  const strokeWidth =
    name === "pin"
      ? size <= 12
        ? 1.9
        : size <= 14
          ? 2
          : 2.1
      : size <= 12
        ? 1.5
        : size <= 14
          ? 1.6
          : 1.75;

  return <Icon className={`session-icon${className ? ` ${className}` : ""}`} size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}
