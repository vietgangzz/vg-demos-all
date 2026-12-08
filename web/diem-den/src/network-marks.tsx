import type {CardNetwork} from "./domain";

// Simplified, original glyphs in each network's familiar colors; not the official logo artwork.
const marks: Record<CardNetwork, React.ReactNode> = {
  Visa: <><rect width="28" height="18" rx="4" fill="#1A1F71" /><text x="14" y="12.6" textAnchor="middle" fontSize="9.5" fontWeight="800" fontStyle="italic" fill="#fff" fontFamily="Be Vietnam Pro, system-ui, sans-serif" letterSpacing="-.3">VISA</text></>,
  Mastercard: <><rect width="28" height="18" rx="4" fill="#fff" stroke="#D6E2DB" /><circle cx="11" cy="9" r="5.6" fill="#EB001B" /><circle cx="17" cy="9" r="5.6" fill="#F79E1B" /><path d="M14 4.2A5.6 5.6 0 0 1 14 13.8A5.6 5.6 0 0 1 14 4.2Z" fill="#FF5F00" /></>,
  JCB: <><rect width="28" height="18" rx="4" fill="#fff" stroke="#D6E2DB" /><rect x="5" y="3" width="5.4" height="12" rx="2.4" fill="#0B4EA2" /><rect x="11.3" y="3" width="5.4" height="12" rx="2.4" fill="#D7182A" /><rect x="17.6" y="3" width="5.4" height="12" rx="2.4" fill="#007940" /></>,
  UnionPay: <><rect width="28" height="18" rx="4" fill="#fff" stroke="#D6E2DB" /><path d="M8.6 3h5.2l-2.4 12H6.2Z" fill="#E21836" /><path d="M12.9 3h5.2l-2.4 12h-5.2Z" fill="#00447C" /><path d="M17.2 3h4.6l-2.4 12h-5.2Z" fill="#007B84" /></>,
  "American Express": <><rect width="28" height="18" rx="4" fill="#2E77BB" /><text x="14" y="11.6" textAnchor="middle" fontSize="6.4" fontWeight="800" fill="#fff" fontFamily="Be Vietnam Pro, system-ui, sans-serif" letterSpacing=".2">AMEX</text></>,
  "QR Code": <><rect width="28" height="18" rx="4" fill="#fff" stroke="#D6E2DB" /><g fill="none" stroke="#066549" strokeWidth="1.3"><rect x="7.6" y="3" width="4.6" height="4.6" rx=".9" /><rect x="15.8" y="3" width="4.6" height="4.6" rx=".9" /><rect x="7.6" y="10.4" width="4.6" height="4.6" rx=".9" /></g><g fill="#066549"><rect x="9" y="4.4" width="1.8" height="1.8" /><rect x="17.2" y="4.4" width="1.8" height="1.8" /><rect x="9" y="11.8" width="1.8" height="1.8" /><rect x="15.8" y="10.4" width="1.9" height="1.9" /><rect x="18.5" y="13.1" width="1.9" height="1.9" /><rect x="15.8" y="13.1" width="1.9" height="1.9" /></g></>,
  NAPAS: <><rect width="28" height="18" rx="4" fill="#fff" stroke="#D6E2DB" /><text x="14" y="10.6" textAnchor="middle" fontSize="6.2" fontWeight="800" fill="#1D4E9E" fontFamily="Be Vietnam Pro, system-ui, sans-serif">NAPAS</text><rect x="6" y="13" width="16" height="1.8" rx=".9" fill="#E3262E" /></>,
};

export function NetworkMark({name}: {name: CardNetwork}) {
  return <svg className="network-mark" viewBox="0 0 28 18" width="28" height="18" aria-hidden="true">{marks[name]}</svg>;
}

export function CardChip({name}: {name: CardNetwork}) {
  return <span className="card-chip"><NetworkMark name={name} />{name}</span>;
}

/** Marks-only row for dense lists; full names live in the tooltip and the detail view. */
export function MethodMarks({methods, max = 6}: {methods: CardNetwork[]; max?: number}) {
  if (!methods.length) return <span className="pc-methods-empty">Chưa rõ phương thức</span>;
  const shown = methods.slice(0, max);
  return <span className="pc-methods" aria-label={`Nhận: ${methods.join(", ")}`} title={methods.join(" · ")}>{shown.map(name => <NetworkMark key={name} name={name} />)}{methods.length > max && <em>+{methods.length - max}</em>}</span>;
}
