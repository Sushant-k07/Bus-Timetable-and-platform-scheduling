// Table.jsx: data table. With `board` it becomes the departure-board style
// (dark navy header, monospaced times) used for search results and the
// operator's trip list. Shows skeleton rows while loading and an empty
// state when there are no rows, so the area is never blank.
//   columns  [{ key, label, render?(row), mono?, align?, width?, hideSm? }]
//   rows     data; rowKey(row) gives the React key
//   stack    on phones, rows become stacked blocks instead of a wide table
//            (each cell gets class col-<key> so a screen can place it)
import { EmptyState, Skeleton } from './Feedback.jsx';
import './Table.css';

// Table: renders the columns for each row; onRowClick makes rows selectable
// by mouse and keyboard (Enter / Space).
export default function Table({ columns, rows, rowKey, board, stack, className = '', loading, empty, onRowClick, selectedKey, caption }) {
  if (loading) return <div className="table-pad"><Skeleton rows={4} height={22} /></div>;
  if (!rows?.length) return <EmptyState>{empty ?? 'Nothing to show yet.'}</EmptyState>;

  // activate: row click or keyboard activation.
  const activate = (row) => (e) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    onRowClick(row);
  };

  return (
    <div className="table-wrap">
      <table className={`table ${board ? 'table-board' : ''} ${stack ? 'table-stack' : ''} ${className}`}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`${c.align === 'right' ? 'right' : ''} ${c.hideSm ? 'hide-sm' : ''}`} style={c.width ? { width: c.width } : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row);
            const clickable = Boolean(onRowClick);
            return (
              <tr
                key={key}
                className={`${clickable ? 'clickable' : ''} ${selectedKey === key ? 'selected' : ''}`}
                onClick={clickable ? activate(row) : undefined}
                onKeyDown={clickable ? activate(row) : undefined}
                tabIndex={clickable ? 0 : undefined}
                aria-selected={clickable ? selectedKey === key : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`col-${c.key} ${c.mono ? 'mono' : ''} ${c.align === 'right' ? 'right' : ''} ${c.hideSm ? 'hide-sm' : ''}`}>
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
