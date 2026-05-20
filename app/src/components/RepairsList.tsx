import { useState, useEffect } from 'react';
import { api } from '../api';
import type { RepairLog } from '../types';

function fmt(date: string | null) {
  if (!date) return '—';
  return new Date(date).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' });
}

interface EditState {
  loop_care: boolean;
  notes: string;
  customer_name: string;
  customer_contact: string;
  repair_completed_date: string;
}

export default function RepairsList() {
  const [logs, setLogs] = useState<RepairLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [editLog, setEditLog] = useState<RepairLog | null>(null);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  async function load() {
    setLoading(true);
    const data = await api.get('/api/repair-logs');
    setLogs(data);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  function openEdit(log: RepairLog) {
    setEditLog(log);
    setEditState({
      loop_care: Boolean(log.loop_care),
      notes: log.notes || '',
      customer_name: log.customer_name || '',
      customer_contact: log.customer_contact || '',
      repair_completed_date: log.repair_completed_date
        ? log.repair_completed_date.slice(0, 10)
        : '',
    });
  }

  async function saveEdit() {
    if (!editLog || !editState) return;
    setSaving(true);
    await api.put(`/api/repair-logs/${editLog.id}`, editState);
    setSaving(false);
    setEditLog(null);
    load();
  }

  async function deleteLog(id: number) {
    if (!confirm('Delete this repair log? This cannot be undone.')) return;
    await api.delete(`/api/repair-logs/${id}`);
    load();
  }

  const filtered = logs.filter(l => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      l.serial_number.toLowerCase().includes(q) ||
      l.device_type_name.toLowerCase().includes(q) ||
      (l.customer_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div className="page-title">Repairs</div>
      <div className="page-subtitle">All logged repairs — click a row to expand, or edit to update details.</div>

      <div style={{ marginBottom: 20 }}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by serial, device or customer…"
          style={{ maxWidth: 360 }}
        />
      </div>

      {loading && <div className="empty-state">Loading…</div>}

      {!loading && filtered.length === 0 && (
        <div className="empty-state">No repairs found.</div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>Review Date</th>
                <th>Device</th>
                <th>Serial</th>
                <th>Customer</th>
                <th>Loop Care</th>
                <th>Completed</th>
                <th style={{ width: 120 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(log => (
                <>
                  <tr key={log.id} style={{ cursor: 'pointer' }} onClick={() => setExpanded(expanded === log.id ? null : log.id)}>
                    <td style={{ color: 'var(--text-muted)', fontSize: 11 }}>{expanded === log.id ? '▲' : '▼'}</td>
                    <td>{fmt(log.review_date)}</td>
                    <td>{log.device_type_name}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{log.serial_number}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{log.customer_name || '—'}</td>
                    <td>
                      {log.loop_care
                        ? <span className="badge badge-replaced">Yes</span>
                        : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>No</span>}
                    </td>
                    <td>
                      {log.repair_completed_date
                        ? <span className="badge badge-repaired">{fmt(log.repair_completed_date)}</span>
                        : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Pending</span>}
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => openEdit(log)}>Edit</button>
                        <button className="btn btn-danger btn-sm" onClick={() => deleteLog(log.id)}>Del</button>
                      </div>
                    </td>
                  </tr>

                  {expanded === log.id && (
                    <tr key={`${log.id}-exp`} className="expand-row">
                      <td colSpan={8}>
                        <div className="expand-inner">
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 12 }}>
                            {log.customer_contact && (
                              <div><span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Contact: </span>{log.customer_contact}</div>
                            )}
                            {log.notes && (
                              <div style={{ gridColumn: '1 / -1' }}><span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Notes: </span>{log.notes}</div>
                            )}
                          </div>
                          {log.items.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>No damage items recorded.</div>}
                          {log.items.length > 0 && (
                            <table style={{ fontSize: 12 }}>
                              <thead>
                                <tr>
                                  <th>Damage Type</th>
                                  <th>Part</th>
                                  <th>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {log.items.map(item => (
                                  <tr key={item.id}>
                                    <td>{item.damage_type_name}</td>
                                    <td>{item.part_name || '—'}</td>
                                    <td>
                                      <span className={`badge badge-${item.action}`}>{item.action}</span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Modal */}
      {editLog && editState && (
        <div className="modal-overlay" onClick={() => setEditLog(null)}>
          <div className="modal" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
            <div className="modal-title">Edit Repair — {editLog.serial_number}</div>

            <div className="form-group">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, textTransform: 'none', fontSize: 13, fontWeight: 500, color: 'var(--text-primary)', letterSpacing: 0, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editState.loop_care}
                  onChange={e => setEditState(s => s && { ...s, loop_care: e.target.checked })}
                  style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                />
                Loop Care
              </label>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Customer Name</label>
                <input
                  type="text"
                  value={editState.customer_name}
                  onChange={e => setEditState(s => s && { ...s, customer_name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Customer Contact</label>
                <input
                  type="text"
                  value={editState.customer_contact}
                  onChange={e => setEditState(s => s && { ...s, customer_contact: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Repair Completed Date</label>
              <input
                type="date"
                value={editState.repair_completed_date}
                onChange={e => setEditState(s => s && { ...s, repair_completed_date: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Notes</label>
              <textarea
                value={editState.notes}
                onChange={e => setEditState(s => s && { ...s, notes: e.target.value })}
                rows={3}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setEditLog(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={saving} onClick={saveEdit}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
