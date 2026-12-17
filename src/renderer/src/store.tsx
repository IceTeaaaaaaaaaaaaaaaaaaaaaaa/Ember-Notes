// App-wide state: vault listing, navigation, dialogs and toasts.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import { api, NoteMeta, VaultState, McpStatus, EmberConfig, Template, BoardPreset } from "./api";
import { fillTemplate } from "../../core/templates";

export type View =
  | { kind: "note"; path: string }
  | { kind: "board"; name: string }
  | { kind: "graph" }
  | { kind: "calendar" }
  | { kind: "tags"; tag?: string }
  | { kind: "trash" }
  | { kind: "empty" };
export type Pane = "main" | "split";
export type TemplateMode = "new" | "insert" | "board";

export const viewTitle = (v: View) =>
  v.kind === "note" ? v.path.replace(/\.md$/, "").split("/").pop()! : v.kind === "board" ? v.name : v.kind === "graph" ? "Graph" : v.kind === "calendar" ? "Calendar" : v.kind === "tags" ? (v.tag ? `#${v.tag}` : "Tags") : v.kind === "trash" ? "Trash" : "New tab";

export interface Toast {
  id: number;
  text: string;
  icon?: "ai" | "ok" | "err" | "info";
}

interface DialogReq {
  kind: "prompt" | "confirm";
  title: string;
  message?: string;
  value?: string;
  placeholder?: string;
  confirmLabel?: string;
  danger?: boolean;
  inputType?: string;
  resolve: (v: string | boolean | null) => void;
}

interface Store {
  notes: NoteMeta[];
  folders: string[];
  vaultState: VaultState;
  boards: { name: string; path: string; columns: string[] }[];
  vaultName: string;
  config: EmberConfig | null;
  mcp: McpStatus | null;
  mcpPulse: number;
  view: View;
  sidebarOpen: boolean;
  focus: boolean;
  setFocus: (v: boolean) => void;
  paletteOpen: boolean;
  settingsOpen: boolean;
  dialog: DialogReq | null;
  toasts: Toast[];
  /** paths changed on disk since last tick (bumps on every external change) */
  changeTick: { n: number; paths: string[] };
  setSidebarOpen: (v: boolean) => void;
  setPaletteOpen: (v: boolean) => void;
  setSettingsOpen: (v: boolean) => void;
  settingsTab: string;
  openSettings: (tab?: string) => void;
  setConfig: (patch: Partial<EmberConfig>) => Promise<void>;
  refresh: () => Promise<void>;
  openNote: (path: string) => void;
  openBoard: (name: string) => void;
  openLink: (target: string) => Promise<void>;
  newNote: (folder?: string, title?: string, content?: string) => Promise<void>;
  newBoard: () => Promise<void>;
  toast: (text: string, icon?: Toast["icon"]) => void;
  prompt: (title: string, opts?: { message?: string; value?: string; placeholder?: string; confirmLabel?: string; inputType?: string }) => Promise<string | null>;
  confirm: (title: string, opts?: { message?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
  closeDialog: (v: string | boolean | null) => void;
  setView: (v: View) => void;
  renameCurrent: (path: string, from?: string) => void;
  navId: number;
  canBack: boolean;
  canForward: boolean;
  goBack: () => void;
  goForward: () => void;
  openDaily: (offsetDays?: number) => Promise<void>;
  // tabs & split view
  tabs: View[];
  activeTab: number;
  selectTab: (i: number) => void;
  closeTab: (i: number) => void;
  openInNewTab: (v?: View) => void;
  moveTab: (from: number, to: number) => void;
  split: View | null;
  openInSplit: (v: View) => void;
  closeSplit: () => void;
  activePane: Pane;
  setActivePane: (p: Pane) => void;
  // templates & history
  templatePicker: { mode: TemplateMode; folder?: string } | null;
  openTemplates: (mode: TemplateMode, folder?: string) => void;
  closeTemplates: () => void;
  newFromTemplate: (t: Template, folder?: string) => Promise<void>;
  newBoardFrom: (p: BoardPreset) => Promise<void>;
  historyFor: string | null;
  setHistoryFor: (p: string | null) => void;
  clip: (url?: string) => Promise<void>;
}

const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);
/** Daily notes live in Daily/YYYY-MM-DD.md, like Obsidian's core plugin. */
export const dailyTitle = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const Ctx = createContext<Store>(null as unknown as Store);

/** Set by newNote; NoteView consumes it after loading that note. */
export const focusTitleFor = { path: "" };
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<NoteMeta[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [vaultState, setVaultState] = useState<VaultState>({ pinned: [], recent: [] });
  const [boards, setBoards] = useState<Store["boards"]>([]);
  const [vaultName, setVaultName] = useState("");
  const [config, setConfigState] = useState<EmberConfig | null>(null);
  const [mcp, setMcp] = useState<McpStatus | null>(null);
  const [mcpPulse, setMcpPulse] = useState(0);
  const [tabs, setTabs] = useState<View[]>([{ kind: "empty" }]);
  const [activeTab, setActiveTab] = useState(0);
  const [split, setSplit] = useState<View | null>(null);
  const [activePane, setActivePaneState] = useState<Pane>("main");
  const activePaneRef = useRef<Pane>("main");
  const setActivePane = useCallback((p: Pane) => {
    activePaneRef.current = p;
    setActivePaneState(p);
  }, []);
  const view = tabs[Math.min(activeTab, tabs.length - 1)] ?? { kind: "empty" };
  const activeTabRef = useRef(0);
  activeTabRef.current = Math.min(activeTab, tabs.length - 1);
  const setViewState = useCallback((v: View) => {
    setTabs((t) => {
      const next = [...t];
      next[activeTabRef.current] = v;
      return next;
    });
  }, []);
  const [templatePicker, setTemplatePicker] = useState<Store["templatePicker"]>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia("(max-width: 760px)").matches);
  const [focus, setFocus] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("Appearance");
  const openSettings = useCallback((tab?: string) => {
    if (tab) setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);
  const [dialog, setDialog] = useState<DialogReq | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [changeTick, setChangeTick] = useState({ n: 0, paths: [] as string[] });
  const toastId = useRef(0);

  const refresh = useCallback(async () => {
    const [n, f, s, b, info] = await Promise.all([api.listNotes(), api.listFolders(), api.getState(), api.listBoards(), api.vaultInfo()]);
    setNotes(n);
    setFolders(f);
    setVaultState(s);
    setBoards(b);
    setVaultName(info.name);
  }, []);

  const toast = useCallback((text: string, icon: Toast["icon"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, text, icon }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const [navId, setNavId] = useState(0);
  // Back/forward history, like a browser.
  const viewRef = useRef<View>(view);
  viewRef.current = view;
  const backStack = useRef<View[]>([]);
  const fwdStack = useRef<View[]>([]);
  const [histTick, setHistTick] = useState(0);
  const show = useCallback((v: View) => {
    setViewState(v);
    setNavId((n) => n + 1);
  }, [setViewState]);
  const setView = useCallback(
    (v: View) => {
      // Phones: the sidebar is a drawer; close it whenever something is opened.
      if (window.matchMedia("(max-width: 760px)").matches) setSidebarOpen(false);
      // The split pane, when it's the one in use, just shows the new view (no history).
      if (activePaneRef.current === "split" && splitRef.current) {
        setSplit(v);
        return;
      }
      const cur = viewRef.current;
      if (!sameView(cur, v) && cur.kind !== "empty") {
        backStack.current = [...backStack.current.slice(-99), cur];
        fwdStack.current = [];
        setHistTick((n) => n + 1);
      }
      show(v);
    },
    [show],
  );
  const goBack = useCallback(() => {
    const prev = backStack.current.pop();
    if (!prev) return;
    fwdStack.current.push(viewRef.current);
    setHistTick((n) => n + 1);
    show(prev);
  }, [show]);
  const goForward = useCallback(() => {
    const next = fwdStack.current.pop();
    if (!next) return;
    backStack.current.push(viewRef.current);
    setHistTick((n) => n + 1);
    show(next);
  }, [show]);
  void histTick;
  const splitRef = useRef<View | null>(null);
  splitRef.current = split;

  const selectTab = useCallback((i: number) => {
    setActiveTab(i);
    setActivePane("main");
    setNavId((n) => n + 1);
  }, [setActivePane]);
  const openInNewTab = useCallback(
    (v: View = { kind: "empty" }) => {
      setTabs((t) => {
        const next = [...t, v];
        setActiveTab(next.length - 1);
        return next;
      });
      setActivePane("main");
      setNavId((n) => n + 1);
    },
    [setActivePane],
  );
  const closeTab = useCallback((i: number) => {
    setTabs((t) => {
      const next = t.filter((_, j) => j !== i);
      if (!next.length) next.push({ kind: "empty" });
      setActiveTab((a) => (i < a || a >= next.length ? Math.max(0, a - 1) : a));
      return next;
    });
    setNavId((n) => n + 1);
  }, []);
  const moveTab = useCallback((from: number, to: number) => {
    setTabs((t) => {
      const next = [...t];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      setActiveTab(to);
      return next;
    });
  }, []);
  const openInSplit = useCallback((v: View) => {
    setSplit(v);
    setActivePane("split");
  }, [setActivePane]);
  const closeSplit = useCallback(() => {
    setSplit(null);
    setActivePane("main");
  }, [setActivePane]);

  // Remember the open tabs and split.
  useEffect(() => {
    if (!booted.current) return;
    localStorage.setItem("ember.tabs", JSON.stringify({ tabs, activeTab, split }));
    localStorage.setItem("ember.view", JSON.stringify(view));
  }, [tabs, activeTab, split, view]);
  const booted = useRef(false);
  /** The open note was renamed: follow it without navigating (no transition, editor stays). */
  const renameCurrent = useCallback((path: string, from?: string) => {
    const v: View = { kind: "note", path };
    // Follow the rename in every tab and the split that show the old path.
    if (from) {
      setTabs((t) => t.map((x) => (x.kind === "note" && x.path === from ? v : x)));
      setSplit((x) => (x && x.kind === "note" && x.path === from ? v : x));
    } else setViewState(v);
  }, [setViewState]);

  const openNote = useCallback(
    (path: string) => {
      setView({ kind: "note", path });
      api.touch(path).then(setVaultState).catch(() => {});
    },
    [setView],
  );

  const openBoard = useCallback((name: string) => setView({ kind: "board", name }), [setView]);

  const prompt = useCallback<Store["prompt"]>(
    (title, opts = {}) => new Promise((resolve) => setDialog({ kind: "prompt", title, ...opts, resolve: resolve as DialogReq["resolve"] })),
    [],
  );
  const confirm = useCallback<Store["confirm"]>(
    (title, opts = {}) => new Promise((resolve) => setDialog({ kind: "confirm", title, ...opts, resolve: (v) => resolve(!!v) })),
    [],
  );
  const closeDialog = useCallback((v: string | boolean | null) => {
    setDialog((d) => {
      d?.resolve(v);
      return null;
    });
  }, []);

  const openLink = useCallback(
    async (target: string) => {
      const p = await api.resolveLink(target);
      if (p) return openNote(p);
      // Obsidian behavior: following a link to a missing note creates it.
      const meta = await api.createNote(target.split("#")[0].split("|")[0], "");
      await refresh();
      openNote(meta.path);
      toast(`Created “${meta.title}”`, "ok");
    },
    [openNote, refresh, toast],
  );

  const newNote = useCallback(
    async (folder = "", title = "Untitled", content = "") => {
      const meta = await api.createNote(title, content, folder);
      await refresh();
      // NoteView focuses and selects the title once this note has loaded, so it can be renamed right away.
      focusTitleFor.path = meta.path;
      openNote(meta.path);
    },
    [refresh, openNote],
  );

  const openDaily = useCallback(
    async (offsetDays = 0) => {
      const path = await api.ensureDaily(offsetDays);
      await refresh();
      openNote(path);
    },
    [openNote, refresh],
  );

  const newBoardFrom = useCallback(async (preset: BoardPreset) => {
    const name = await prompt(preset.id === "blank" ? "New board" : `New ${preset.name.toLowerCase()}`, { placeholder: "Board name", confirmLabel: "Create" });
    if (!name) return;
    try {
      const b = await api.createBoard(name, preset.columns, preset.cards);
      await refresh();
      openBoard(b.name);
    } catch (e) {
      toast(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "err");
    }
  }, [prompt, refresh, openBoard, toast]);
  const newBoard = useCallback(async () => setTemplatePicker({ mode: "board" }), []);
  const openTemplates = useCallback((mode: TemplateMode, folder?: string) => setTemplatePicker({ mode, folder }), []);
  const closeTemplates = useCallback(() => setTemplatePicker(null), []);
  const newFromTemplate = useCallback(
    async (t: Template, folder?: string) => {
      const title = fillTemplate(t.title || t.name);
      const content = fillTemplate(t.body, { title });
      await newNote(folder ?? t.folder ?? "", title, content);
    },
    [newNote],
  );
  const clip = useCallback(
    async (url?: string) => {
      const u = url ?? (await prompt("Clip a web page", { message: "Ember saves the article as a note in Clippings, with its images.", placeholder: "https://…", confirmLabel: "Clip" }));
      if (!u) return;
      toast("Clipping the page…", "info");
      try {
        const p = await api.clipUrl(/^https?:/i.test(u.trim()) ? u.trim() : `https://${u.trim()}`);
        await refresh();
        openNote(p);
        toast("Saved to Clippings", "ok");
      } catch (e) {
        toast(`Couldn't clip that page: ${errText(e)}`, "err");
      }
    },
    [prompt, toast, refresh, openNote],
  );

  const setConfig = useCallback(async (patch: Partial<EmberConfig>) => {
    const c = await api.setConfig(patch);
    setConfigState(c);
  }, []);

  useEffect(() => {
    void (async () => {
      await refresh();
      setConfigState(await api.getConfig());
      setMcp(await api.mcpStatus());
      const saved = localStorage.getItem("ember.view");
      const savedTabs = localStorage.getItem("ember.tabs");
      const s = await api.getState();
      let initial: View = { kind: "empty" };
      try {
        if (saved) initial = JSON.parse(saved);
      } catch {
        /* ignore */
      }
      // The remembered view may point at a note from another vault, or one deleted while Ember was closed.
      const list = await api.listNotes();
      const boardsNow = await api.listBoards();
      const v = initial;
      if (v.kind === "note" && !list.some((n) => n.path === v.path)) initial = { kind: "empty" };
      if (v.kind === "board" && !boardsNow.some((b) => b.name === v.name)) initial = { kind: "empty" };
      const recent = s.recent.find((p) => list.some((n) => n.path === p));
      if (initial.kind === "empty" && recent) initial = { kind: "note", path: recent };
      const valid = (x: View | null | undefined): x is View =>
        !!x && (x.kind === "note" ? list.some((n) => n.path === x.path) : x.kind === "board" ? boardsNow.some((b) => b.name === x.name) : true);
      try {
        const st = savedTabs ? (JSON.parse(savedTabs) as { tabs: View[]; activeTab: number; split: View | null }) : null;
        const restored = (st?.tabs ?? []).filter(valid);
        if (restored.length > 1) {
          setTabs(restored);
          setActiveTab(Math.min(st!.activeTab, restored.length - 1));
        } else setTabs([initial]);
        if (valid(st?.split)) setSplit(st!.split);
      } catch {
        setTabs([initial]);
      }
      booted.current = true;
      setNavId((n) => n + 1);
    })();
    const offs = [
      api.onVaultChanged(({ paths }) => {
        void refresh();
        setChangeTick((t) => ({ n: t.n + 1, paths }));
      }),
      api.onMcpStatus(setMcp),
      api.onMcpActivity(() => setMcpPulse((n) => n + 1)),
      api.onToast((t) => toastRef.current(t.text, t.icon)),
      api.onNavOpen((p) => {
        void refresh().then(() => openNoteRef.current(p));
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [refresh]);

  const toastRef = useRef(toast);
  toastRef.current = toast;
  const openNoteRef = useRef(openNote);
  openNoteRef.current = openNote;

  // If the open note disappears (deleted elsewhere), fall back to the empty view.
  useEffect(() => {
    if (view.kind === "note" && notes.length && !notes.some((n) => n.path === view.path)) {
      const t = setTimeout(() => {
        api
          .readNote(view.path)
          .catch(() => setViewState({ kind: "empty" }));
      }, 400);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [notes, view]);

  const value = useMemo<Store>(
    () => ({
      notes,
      folders,
      vaultState,
      boards,
      vaultName,
      config,
      mcp,
      mcpPulse,
      view,
      sidebarOpen,
      focus,
      setFocus,
      paletteOpen,
      settingsOpen,
      dialog,
      toasts,
      changeTick,
      setSidebarOpen,
      setPaletteOpen,
      setSettingsOpen,
      settingsTab,
      openSettings,
      setConfig,
      refresh,
      openNote,
      openBoard,
      openLink,
      newNote,
      newBoard,
      toast,
      prompt,
      confirm,
      closeDialog,
      setView,
      renameCurrent,
      navId,
      canBack: backStack.current.length > 0,
      canForward: fwdStack.current.length > 0,
      goBack,
      goForward,
      openDaily,
      tabs,
      activeTab: Math.min(activeTab, tabs.length - 1),
      selectTab,
      closeTab,
      openInNewTab,
      moveTab,
      split,
      openInSplit,
      closeSplit,
      activePane,
      setActivePane,
      templatePicker,
      openTemplates,
      closeTemplates,
      newFromTemplate,
      newBoardFrom,
      historyFor,
      setHistoryFor,
      clip,
    }),
    [notes, folders, vaultState, boards, vaultName, config, mcp, mcpPulse, view, sidebarOpen, focus, paletteOpen, settingsOpen, dialog, toasts, changeTick, setConfig, refresh, openNote, openBoard, openLink, newNote, newBoard, toast, prompt, confirm, closeDialog, setView, renameCurrent, navId, histTick, goBack, goForward, openDaily, settingsTab, openSettings, tabs, activeTab, selectTab, closeTab, openInNewTab, moveTab, split, openInSplit, closeSplit, activePane, setActivePane, templatePicker, openTemplates, closeTemplates, newFromTemplate, newBoardFrom, historyFor, clip],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Strips Electron's "Error invoking remote method" prefix. */
export const errText = (e: unknown) =>
  String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
