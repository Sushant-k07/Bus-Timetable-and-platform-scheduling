// Card.jsx: a white panel with a 1 px border (no shadow). Optional title row
// with actions on the right.
import './Card.css';

// Card: `title` and `actions` render a header; `flush` removes inner padding
// (for tables that should touch the card edges).
export default function Card({ title, subtitle, actions, flush, className = '', children, as: Tag = 'section', ...rest }) {
  return (
    <Tag className={`card ${flush ? 'card-flush' : ''} ${className}`} {...rest}>
      {(title || actions) && (
        <header className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="muted small">{subtitle}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      {children}
    </Tag>
  );
}
