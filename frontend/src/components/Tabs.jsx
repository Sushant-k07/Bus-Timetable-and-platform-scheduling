// Tabs.jsx: segmented control for switching views inside a screen.
// Arrow keys move between tabs (WAI-ARIA tabs pattern).
import './Tabs.css';

// Tabs: tabs = [[key, label, Icon?]]; value = active key.
export default function Tabs({ tabs, value, onChange, label, big }) {
  // onKey: Left / Right arrows select the neighbouring tab.
  const onKey = (e) => {
    const i = tabs.findIndex(([k]) => k === value);
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const [key] = tabs[(next + tabs.length) % tabs.length];
    onChange(key);
    e.currentTarget.querySelector(`[data-key="${key}"]`)?.focus();
  };
  return (
    <div className={`tabs ${big ? 'tabs-big' : ''}`} role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map(([key, text, Icon]) => (
        <button key={key} type="button" role="tab" data-key={key} aria-selected={value === key} tabIndex={value === key ? 0 : -1}
          className={`tab ${value === key ? 'is-active' : ''}`} onClick={() => onChange(key)}>
          {Icon && <Icon size={18} />}{text}
        </button>
      ))}
    </div>
  );
}
