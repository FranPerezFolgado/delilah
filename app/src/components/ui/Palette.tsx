import { useEffect, useId, useRef, useState } from "react";
import { t, tn } from "../../i18n";
import { Dialog } from "./Dialog";
import "./Palette.css";

export interface PaletteEntry {
  id: string;
  label: string;
  hint?: string;
}

export interface PaletteProps {
  title: string;
  placeholder: string;
  /** Already filtered and ordered by the caller; the first one is preselected. */
  entries: PaletteEntry[];
  onQueryChange?: (query: string) => void;
  onRun: (entry: PaletteEntry) => void;
  onClose: () => void;
}

/** Command palette: a search box over a list of entries (combobox + listbox), on a Dialog. */
export function Palette({ title, placeholder, entries, onQueryChange, onRun, onClose }: PaletteProps) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const last = entries.length - 1;
  const current = Math.min(at, Math.max(last, 0));
  const optionId = (i: number) => `${id}-o${i}`;

  useEffect(() => {
    list.current?.children[current]?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (last < 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setAt((current + step + entries.length) % entries.length);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setAt(e.key === "Home" ? 0 : Math.max(last, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (entries[current]) onRun(entries[current]);
    }
  };

  return (
    <Dialog title={title} onClose={onClose} size={{ w: 560, h: 420 }}>
      <input
        className="input pal-input"
        role="combobox"
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-activedescendant={entries.length > 0 ? optionId(current) : undefined}
        aria-autocomplete="list"
        aria-label={title}
        autoComplete="off"
        autoFocus
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
          onQueryChange?.(e.target.value);
        }}
        onKeyDown={onKeyDown}
      />
      <div className="pal-list" id={`${id}-list`} ref={list} role="listbox" aria-label={title}>
        {entries.map((entry, i) => (
          <div
            key={entry.id}
            id={optionId(i)}
            role="option"
            aria-selected={i === current}
            className={`pal-row ${i === current ? "on" : ""}`}
            onMouseMove={() => setAt(i)}
            onClick={() => onRun(entry)}
          >
            <span className="pal-label">{entry.label}</span>
            {entry.hint && <span className="pal-hint">{entry.hint}</span>}
          </div>
        ))}
      </div>
      <div className="pal-live" role="status" aria-live="polite">
        {entries.length === 0 ? t("Sin resultados") : tn(entries.length, "{n} resultado", "{n} resultados")}
      </div>
    </Dialog>
  );
}
