// Button.jsx: the one button used everywhere.
//   variant  primary | secondary | danger | ghost
//   size     md (40 px) | lg (48 px+, touch targets on the conductor screen)
//   icon     optional icon component shown before the text
//   label    for icon-only buttons: becomes the aria-label (required then)
import './Button.css';

// Button: renders a <button>; extra props (onClick, type, disabled) pass through.
export default function Button({ variant = 'secondary', size = 'md', block, icon: Icon, label, children, className = '', ...rest }) {
  const iconOnly = !children;
  return (
    <button
      type="button"
      className={`btn btn-${variant} btn-${size} ${block ? 'btn-block' : ''} ${iconOnly ? 'btn-icon' : ''} ${className}`}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      {...rest}
    >
      {Icon && <Icon size={size === 'lg' ? 20 : 18} />}
      {children}
    </button>
  );
}
