// MasterTable.jsx: one master-data table: list with status chips, Add and
// Edit (in a modal). Uses GET / POST /api/operator/{table} and
// PATCH /api/operator/{table}/{id}.

import { useCallback, useEffect, useState } from 'react';
import { get, patch, post } from '../../api/client.js';
import Button from '../../components/Button.jsx';
import Card from '../../components/Card.jsx';
import Chip from '../../components/Chip.jsx';
import Table from '../../components/Table.jsx';
import { Notice } from '../../components/Feedback.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Edit, Plus } from '../../components/icons/index.jsx';
import { errorText } from '../../lib/errors.js';
import RowEditor from './RowEditor.jsx';

// MasterTable: table = API name; cfg = its entry in TABLES.
export default function MasterTable({ table, cfg }) {
  const notify = useToast();
  const [rows, setRows] = useState(null);
  const [editing, setEditing] = useState(null); // a row, 'new' or null
  const [error, setError] = useState(null);

  const load = useCallback(() => get(`/api/operator/${table}`).then(setRows).catch(setError), [table]);
  useEffect(() => { load(); }, [load]);

  // save: create or update; the editor shows any error itself.
  async function save(values) {
    if (editing === 'new') await post(`/api/operator/${table}`, values);
    else await patch(`/api/operator/${table}/${editing[cfg.id]}`, values);
    notify(`${cfg.title}: ${editing === 'new' ? 'added' : 'saved'}`, 'ok');
    setEditing(null);
    load();
  }

  const columns = [
    { key: 'id', label: '#', render: (r) => <span className="num muted">{r[cfg.id]}</span>, width: 56 },
    ...cfg.columns.map(([k, label]) => ({ key: k, label, render: (r) => (k === 'capacity' ? <span className="num">{r[k]}</span> : r[k] ?? <span className="muted">–</span>) })),
    ...(cfg.statuses ? [{ key: 'status', label: 'Status', render: (r) => <Chip status={r.status} tone={r.status === 'ACTIVE' ? 'ok' : r.status === 'BREAKDOWN' ? 'danger' : 'neutral'} /> }] : []),
    { key: 'edit', label: <span className="sr-only">Edit</span>, align: 'right', render: (r) => <Button variant="ghost" icon={Edit} label={`Edit ${cfg.noun} ${r[cfg.id]}`} onClick={() => setEditing(r)} /> },
  ];

  return (
    <>
      <Notice kind="error">{errorText(error)}</Notice>
      <Card flush title={cfg.title} subtitle={rows ? `${rows.length} ${rows.length === 1 ? cfg.noun : cfg.title.toLowerCase()}` : undefined}
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add {cfg.noun}</Button>}>
        <Table columns={columns} rows={rows ?? []} loading={!rows && !error} rowKey={(r) => r[cfg.id]} caption={cfg.title}
          empty={`No ${cfg.title.toLowerCase()} yet.`} />
      </Card>
      <RowEditor key={editing === 'new' ? 'new' : editing?.[cfg.id] ?? 'none'} cfg={cfg} row={editing} onClose={() => setEditing(null)} onSave={save} />
    </>
  );
}
