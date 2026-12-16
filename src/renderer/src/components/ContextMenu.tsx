// Tiny global context-menu system: openMenu(event, items) from anywhere.
import { ReactNode, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

export type MenuItem = { label: string; icon?: ReactNode; onClick: () => void | Promise<void>; danger?: boolean } | "sep";

let setter: ((m: { x: number; y: number; items: MenuItem[] } | null) => void) | null = null;

export function openMenu(e: React.MouseEvent | MouseEvent, items: MenuItem[]) {
  e.preventDefault();
  e.stopPropagation();
  const x = Math.min(e.clientX, window.innerWidth - 210);
  const y = Math.min(e.clientY, window.innerHeight - items.length * 34 - 16);
  setter?.({ x, y, items });
}

export function MenuHost() {
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  useEffect(() => {
    setter = setMenu;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", (e) => e.key === "Escape" && close());
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("blur", close);
    };
  }, []);
  return (
    <AnimatePresence>
      {menu && (
        <motion.div
          className="menu glass glass-strong"
          style={{ left: menu.x, top: menu.y }}
          initial={{ opacity: 0, scale: 0.92, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 500, damping: 30 }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {menu.items.map((it, i) =>
            it === "sep" ? (
              <div key={i} className="menu-sep" />
            ) : (
              <div
                key={i}
                className={`menu-item ${it.danger ? "danger" : ""}`}
                onClick={() => {
                  setMenu(null);
                  void it.onClick();
                }}
              >
                {it.icon}
                {it.label}
              </div>
            ),
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
