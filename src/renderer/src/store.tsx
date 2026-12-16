// App-wide state: vault listing, navigation, dialogs and toasts.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import { api, NoteMeta, VaultState, McpStatus, EmberConfig } from "./api";

export type View = { kind: "note"; path: string } | { kind: "board"; name: string } | { kind: "empty" };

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
  newNote: (folder?: string, title?: string) => Promise<void>;
  newBoard: () => Promise<void>;
  toast: (text: string, icon?: Toast["icon"]) => void;
  prompt: (title: string, opts?: { message?: string; value?: string; placeholder?: string; confirmLabel?: string }) => Promise<string | null>;
  confirm: (title: string, opts?: { message?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
  closeDialog: (v: string | boolean | null) => void;
  setView: (v: View) => void;
  renameCurrent: (path: string) => void;
  navId: number;
  canBack: boolean;
  canForward: boolean;
  goBack: () => void;
  goForward: () => void;
  openDaily: (offsetDays?: number) => Promise<void>;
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
  const [view, setViewState] = useState<View>({ kind: "empty" });
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
    localStorage.setItem("ember.view", JSON.stringify(v));
  }, []);
  const setView = useCallback(
    (v: View) => {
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
  /** The open note was renamed: follow it without navigating (no transition, editor stays). */
  const renameCurrent = useCallback((path: string) => {
    const v: View = { kind: "note", path };
    setViewState(v);
    localStorage.setItem("ember.view", JSON.stringify(v));
  }, []);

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
    async (folder = "", title = "Untitled") => {
      const meta = await api.createNote(title, "", folder);
      await refresh();
      // NoteView focuses and selects the title once this note has loaded, so it can be renamed right away.
      focusTitleFor.path = meta.path;
      openNote(meta.path);
    },
    [refresh, openNote],
  );

  const openDaily = useCallback(
    async (offsetDays = 0) => {
      const d = new Date();
      d.setDate(d.getDate() + offsetDays);
      const title = dailyTitle(d);
      const path = `Daily/${title}.md`;
      const existing = await api.resolveLink(path).catch(() => null);
      if (existing) return openNote(existing);
      const heading = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const meta = await api.createNote(title, `*${heading}*\n\n## Today\n\n- [ ] \n\n## Notes\n\n`, "Daily");
      await refresh();
      openNote(meta.path);
    },
    [openNote, refresh],
  );

  const newBoard = useCallback(async () => {
    const name = await prompt("New board", { placeholder: "Board name", confirmLabel: "Create" });
    if (!name) return;
    try {
      const b = await api.createBoard(name);
      await refresh();
      openBoard(b.name);
    } catch (e) {
      toast(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "err");
    }
  }, [prompt, refresh, openBoard, toast]);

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
      setViewState(initial);
      setNavId((n) => n + 1);
    })();
    const offs = [
      api.onVaultChanged(({ paths }) => {
        void refresh();
        setChangeTick((t) => ({ n: t.n + 1, paths }));
      }),
      api.onMcpStatus(setMcp),
      api.onMcpActivity(() => setMcpPulse((n) => n + 1)),
    ];
    return () => offs.forEach((o) => o());
  }, [refresh]);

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
    }),
    [notes, folders, vaultState, boards, vaultName, config, mcp, mcpPulse, view, sidebarOpen, paletteOpen, settingsOpen, dialog, toasts, changeTick, setConfig, refresh, openNote, openBoard, openLink, newNote, newBoard, toast, prompt, confirm, closeDialog, setView, renameCurrent, navId, histTick, goBack, goForward, openDaily, settingsTab, openSettings],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Strips Electron's "Error invoking remote method" prefix. */
export const errText = (e: unknown) =>
  String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
