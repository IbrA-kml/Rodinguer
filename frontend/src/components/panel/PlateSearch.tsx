import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { PlateBadge } from '@/components/client/ClientHeader';
import { cx, normalizePlate } from '@/lib/format';

/** Buscador de matrícula con lista desplegable (patrón combobox). */
export function PlateSearch({
  plates,
  current,
  onSelect,
}: {
  plates: { plate: string; label: string }[];
  current: string | null;
  onSelect: (plate: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [notFound, setNotFound] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return plates.filter((p) => !q || p.plate.replace(/\s/g, '').includes(q) || p.label.toUpperCase().includes(query.toUpperCase()));
  }, [plates, query]);
  const visible = matches.slice(0, 4);

  const choose = (plate: string) => {
    onSelect(plate);
    setQuery('');
    setOpen(false);
    setNotFound(null);
    inputRef.current?.blur();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(visible.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = visible[active];
      if (hit) choose(hit.plate);
      else if (query.trim()) setNotFound(normalizePlate(query));
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="plate-search">
      <label htmlFor={`${id}-input`} className="sr-only">
        Cerca una matrícula
      </label>
      {/* Matrícula española: franja azul con la "E" y caracteres condensados. */}
      <div className="plate-field">
        <span className="plate-eu" aria-hidden>
          <span className="plate-stars" />E
        </span>
        <input
          ref={inputRef}
          id={`${id}-input`}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && visible[active] ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          placeholder={current ?? 'Matrícula'}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
            setNotFound(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKey}
        />
        <ChevronDown className="plate-chev" aria-hidden />
      </div>
      {open && (
        <ul className="plate-list" id={`${id}-list`} role="listbox" aria-label="Matrículas">
          {matches.length === 0 ? (
            <li className="plate-empty">Cap matrícula coincideix.</li>
          ) : (
            visible.map((p, i) => (
              <li
                key={p.plate}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={p.plate === current}
                className={cx('plate-option', i === active && 'is-active')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(p.plate)}
                onMouseEnter={() => setActive(i)}
              >
                <PlateBadge plate={p.plate} />
                <span className="plate-label">{p.label}</span>
              </li>
            ))
          )}
          {matches.length > visible.length && (
            <li className="plate-more">
              <Link to={`/matricules?${new URLSearchParams({ q: query })}`}>Veure les {matches.length} matrícules</Link>
            </li>
          )}
        </ul>
      )}
      {notFound && (
        <p className="plate-notfound" role="status">
          No hi ha cap vehicle amb la matrícula {notFound}.
        </p>
      )}
    </div>
  );
}
