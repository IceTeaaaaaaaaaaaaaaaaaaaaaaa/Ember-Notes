import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Link as LinkIcon, Loader2 } from "lucide-react";
import { useStore, errText, focusTitleFor } from "../store";
import { api, Note } from "../api";
import { Editor, getConverter } from "../editor/Editor";
import { blocksToMarkdown, markdownToBlocks, splitFrontmatter } from "../editor/markdown";
import type { EmberEditor, EmberBlock, EmberPartialBlock } from "../editor/schema";
import { ImageEditor } from "./ImageEditor";

function timeAgo(ms: number) {
  const s = (Date.now() - ms) / 1000;
  if (s < 50) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

async function makeResolver() {
  const atts = await api.listAttachments();
  const byName = new Map<string, string>();
  for (const a of atts) if (!byName.has(a.name.toLowerCase())) byName.set(a.name.toLowerCase(), a.path);
  return (name: string) => (name.includes("/") ? name : (byName.get(name.toLowerCase()) ?? `attachments/${name}`));
}

/** Words in a note's Markdown, ignoring Ember block markers, links' targets and syntax. */
export function countWords(md: string): number {
  const text = md
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*/g, " "))
    .replace(/[#>*_`~|=-]+/g, " ")
    .replace(/\[[ xX]\]/g, " ");
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

export function NoteView({ path, pane = "main" }: { path: string; pane?: "main" | "split" }) {
  const s = useStore();
  const paneRef = useRef(pane);
  paneRef.current = pane;
  const activePaneRef = useRef(s.activePane);
  activePaneRef.current = s.activePane;
  const [note, setNote] = useState<Note | null>(null);
  const [initial, setInitial] = useState<EmberPartialBlock[] | undefined>(undefined);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [external, setExternal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [backlinks, setBacklinks] = useState<{ path: string; title: string; context: string }[]>([]);
  const [editorKey, setEditorKey] = useState(0);
  const [words, setWords] = useState(0);

  const editorRef = useRef<EmberEditor | null>(null);
  const fmRef = useRef("");
  const lastSaved = useRef<string>(""); // full file content we last wrote or loaded
  const baseline = useRef<string | null>(null); // serialized blocks right after load
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathRef = useRef(path);
  pathRef.current = path;

  const load = useCallback(
    async (opts: { keepEditor?: boolean } = {}) => {
      try {
        const n = await api.readNote(path);
        const { frontmatter, body } = splitFrontmatter(n.content);
        const blocks = markdownToBlocks(getConverter(), body, await makeResolver());
        fmRef.current = frontmatter;
        setWords(countWords(body));
        lastSaved.current = n.content;
        baseline.current = null;
        setNote(n);
        setTitle(n.title);
        if (opts.keepEditor && editorRef.current) {
          const ed = editorRef.current;
          ed.replaceBlocks(ed.document, blocks.length ? (blocks as never) : ([{ type: "paragraph" }] as never));
          baseline.current = blocksToMarkdown(ed, ed.document as EmberBlock[]);
        } else {
          setInitial(blocks);
          setEditorKey((k) => k + 1);
        }
        setError("");
      } catch (e) {
        setError(errText(e));
      }
    },
    [path],
  );

  const renamedTo = useRef<string | null>(null);
  useEffect(() => {
    if (renamedTo.current === path) {
      // Renamed in place: keep the editor, just pick up the new file details.
      renamedTo.current = null;
      api.readNote(path).then((n) => {
        setNote(n);
        setTitle(n.title);
        lastSaved.current = n.content;
      });
      return;
    }
    setNote(null);
    setExternal(false);
    void load();
    api.backlinks(path).then(setBacklinks).catch(() => setBacklinks([]));
    return () => {
      // Flush a pending save when switching notes.
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void flushSave();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const flushSave = useCallback(async () => {
    const ed = editorRef.current;
    if (!ed) return;
    const md = blocksToMarkdown(ed, ed.document as EmberBlock[]);
    setWords(countWords(md));
    if (baseline.current === null) baseline.current = md;
    if (md === baseline.current && lastSaved.current) return; // nothing really changed
    const content = fmRef.current + md;
    if (content === lastSaved.current) return;
    setSaving(true);
    try {
      lastSaved.current = content;
      baseline.current = md;
      await api.writeNote(pathRef.current, content);
    } catch (e) {
      s.toast(`Couldn't save: ${errText(e)}`, "err");
    } finally {
      setSaving(false);
    }
  }, [s]);

  const onChange = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void flushSave();
    }, 450);
  }, [flushSave]);

  // Pick up edits made outside the app (Obsidian, Claude Code, Codex…).
  // Only changes that happen after this note was opened count.
  const tickAtOpen = useRef(s.changeTick.n);
  useEffect(() => {
    tickAtOpen.current = s.changeTick.n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  useEffect(() => {
    if (s.changeTick.n <= tickAtOpen.current || !s.changeTick.paths.includes(path) || !lastSaved.current) return;
    void (async () => {
      try {
        const n = await api.readNote(path);
        if (n.content === lastSaved.current) return;
        if (timer.current) return; // user is mid-edit; their save wins
        await load({ keepEditor: true });
        setExternal(true);
        s.toast(`“${n.title}” was updated outside Ember`, "ai");
        api.backlinks(path).then(setBacklinks).catch(() => {});
      } catch {
        /* deleted: the store handles it */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.changeTick]);

  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (note && focusTitleFor.path === note.path) {
      focusTitleFor.path = "";
      setTimeout(() => {
        titleRef.current?.focus();
        titleRef.current?.select();
      }, 60);
    }
  }, [note]);

  // Templates inserted from the / menu land in the note that's in use.
  useEffect(() => {
    const onInsert = async (e: Event) => {
      const ed = editorRef.current;
      if (!ed || activePaneRef.current !== paneRef.current) return;
      const blocks = markdownToBlocks(getConverter(), (e as CustomEvent).detail as string, await makeResolver());
      if (!blocks.length) return;
      const cur = ed.getTextCursorPosition().block;
      const empty = Array.isArray(cur.content) && cur.content.length === 0;
      if (empty) ed.replaceBlocks([cur], blocks as never);
      else ed.insertBlocks(blocks as never, cur, "after");
      onChange();
    };
    // A version was restored: show it without the "changed outside Ember" notice.
    const onReload = (e: Event) => {
      if ((e as CustomEvent).detail !== pathRef.current) return;
      if (timer.current) (clearTimeout(timer.current), (timer.current = null));
      void load({ keepEditor: true });
    };
    window.addEventListener("ember:insert-template", onInsert);
    window.addEventListener("ember:reload-note", onReload);
    return () => {
      window.removeEventListener("ember:insert-template", onInsert);
      window.removeEventListener("ember:reload-note", onReload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const rename = async () => {
    if (!note) return;
    const clean = title.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim();
    if (!clean || clean === note.title) {
      setTitle(note.title);
      return;
    }
    try {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        await flushSave();
      }
      const meta = await api.moveNote(note.path, (note.folder ? note.folder + "/" : "") + clean + ".md");
      renamedTo.current = meta.path;
      s.renameCurrent(meta.path, note.path);
      await s.refresh();
    } catch (e) {
      s.toast(errText(e), "err");
      setTitle(note.title);
    }
  };

  if (error)
    return (
      <div className="empty">
        <div>
          <h2>Couldn't open this note</h2>
          <p>{error}</p>
        </div>
      </div>
    );

  return (
    <div className="stage-scroll" onClick={(e) => e.target === e.currentTarget && editorRef.current?.focus()}>
      <div className="note-wrap">
        <div className="note-meta">
          {note && (
            <>
              <span>{note.folder || s.vaultName}</span>
              <span>·</span>
              <span>edited {timeAgo(note.mtime)}</span>
              <span>·</span>
              <span className="word-count" title={`About ${Math.max(1, Math.round(words / 230))} min read`}>
                {words.toLocaleString()} {words === 1 ? "word" : "words"}
              </span>
              {external && (
                <span className="ext">
                  <Bot size={13} /> updated outside Ember
                </span>
              )}
              {saving && <Loader2 size={12} className="spin" />}
            </>
          )}
        </div>
        <input
          ref={titleRef}
          className="title-input"
          value={title}
          placeholder="Untitled"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.target as HTMLInputElement).blur();
              editorRef.current?.focus();
            }
            if (e.key === "Escape") {
              setTitle(note?.title ?? "");
              (e.target as HTMLInputElement).blur();
            }
          }}
          spellCheck={false}
        />
        {note && (
          <Editor
            key={editorKey}
            initialContent={initial}
            notes={s.notes}
            onReady={(ed) => {
              editorRef.current = ed;
              baseline.current = blocksToMarkdown(ed, ed.document as EmberBlock[]);
            }}
            onChange={onChange}
          />
        )}
        {backlinks.length > 0 && (
          <div className="backlinks">
            <h4>
              <LinkIcon size={11} style={{ verticalAlign: -1 }} /> {backlinks.length} linked mention{backlinks.length > 1 ? "s" : ""}
            </h4>
            {backlinks.map((b) => (
              <div key={b.path} className="backlink" onClick={() => s.openNote(b.path)}>
                <b>{b.title}</b>
                <p>{b.context}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      {pane === "main" && <ImageEditor />}
    </div>
  );
}
