import {useEffect, useId, useMemo, useRef, useState, type ReactNode} from "react";
import {normalizeSearch} from "./domain";

export type DropdownOption = {value: string; label: string; hint?: string; leading?: ReactNode; keywords?: string};

// Custom listbox so options can carry artwork (native <select> cannot) and long lists can be searched.
export function Dropdown({label, value, options, onChange, searchable = false, searchPlaceholder = "Tìm…", className = ""}: {
  label: string; value: string; options: DropdownOption[]; onChange: (value: string) => void;
  searchable?: boolean; searchPlaceholder?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find(option => option.value === value) ?? options[0];
  const shown = useMemo(() => {
    const needle = normalizeSearch(query.trim());
    return needle ? options.filter(option => normalizeSearch(`${option.label} ${option.keywords ?? ""}`).includes(needle)) : options;
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  useEffect(() => { document.getElementById(`${listId}-${active}`)?.scrollIntoView({block: "nearest"}); }, [active, listId]);

  function choose(option: DropdownOption) { onChange(option.value); setOpen(false); setQuery(""); trigger.current?.focus(); }
  function key(event: React.KeyboardEvent) {
    if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive(index => Math.min(index + 1, shown.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
    else if (event.key === "Enter" && shown[active]) { event.preventDefault(); choose(shown[active]); }
  }
  return <div className={`dd ${className}`} ref={root} onKeyDown={open ? key : undefined}>
    <button type="button" className="dd-trigger" ref={trigger} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${selected?.label}`} onClick={() => { setActive(0); setOpen(value => !value); }}>
      {selected?.leading}<span className="dd-value">{selected?.label}</span>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
    </button>
    {open && <div className="dd-pop">
      {searchable && <input className="dd-search" autoFocus value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} placeholder={searchPlaceholder} aria-label={searchPlaceholder} />}
      <ul role="listbox" aria-label={label}>
        {shown.map((option, index) => <li key={option.value} id={`${listId}-${index}`} role="option" aria-selected={option.value === value} className={`${index === active ? "is-active" : ""}${option.value === value ? " is-selected" : ""}`}
          onPointerEnter={() => setActive(index)} onClick={() => choose(option)}>
          {option.leading}<span className="dd-label">{option.label}{option.hint && <small>{option.hint}</small>}</span>
          {option.value === value && <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
        </li>)}
        {!shown.length && <li className="dd-empty" role="presentation">Không tìm thấy</li>}
      </ul>
    </div>}
  </div>;
}
