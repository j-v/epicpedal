// The mock's .mtb: a mini title bar in 3.1 style. The single right-hand
// box is the window toggle — it collapses the window to just this bar.
// (The mock's left-hand minimize box is intentionally not carried over.)
interface MiniTitleBarProps {
  title: string;
  collapsed?: boolean;
  /** Omit to render a non-collapsible window (no toggle box). */
  onToggle?: () => void;
  /** navy = child window, gray = MDI parent window */
  variant?: 'navy' | 'gray';
}

export function MiniTitleBar({ title, collapsed = false, onToggle, variant = 'navy' }: MiniTitleBarProps) {
  return (
    <div className={`mtb ${variant === 'gray' ? 'gray' : ''}`.trim()}>
      <span className="mtb-name">{title}</span>
      {onToggle && (
        <button
          type="button"
          className="mtb-box"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={(collapsed ? 'Expand ' : 'Collapse ') + title}
        >
          <svg width="7" height="5" viewBox="0 0 7 5" aria-hidden="true">
            {collapsed ? (
              <path d="M0 5h7L3.5 0z" />
            ) : (
              <path d="M0 0h7L3.5 5z" />
            )}
          </svg>
        </button>
      )}
    </div>
  );
}
