import { useState, useEffect } from 'react';
import { api } from '../api';
import type { DashboardData } from '../types';

const currentMonth = () => new Date().toISOString().slice(0, 7);

export default function Dashboard() {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get(`/api/dashboard?month=${month}`)
      .then(setData)
      .finally(() => setLoading(false));
  }, [month]);

  const totalDamage = data?.by_damage_type.reduce((s, r) => s + r.count, 0) || 0;

  return (
    <div>
      <div className="page-title">Dashboard</div>
      <div className="page-subtitle">Monthly repair totals — damage types and parts affected.</div>

      <div className="month-picker">
        <label style={{ marginBottom: 0, textTransform: 'none', fontSize: 13 }}>Month</label>
        <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
      </div>

      {loading && <div className="empty-state">Loading…</div>}

      {!loading && data && (
        <>
          <div className="stat-grid">
            <div className="card">
              <div className="card-title">Total Repairs</div>
              <div className="stat-value">{data.total_repairs}</div>
            </div>
            <div className="card">
              <div className="card-title">Items Logged</div>
              <div className="stat-value">{data.total_items}</div>
            </div>
            {data.by_device.map(d => (
              <div className="card" key={d.name}>
                <div className="card-title">{d.name}</div>
                <div className="stat-value">{d.count}</div>
              </div>
            ))}
          </div>

          {data.total_repairs === 0 && (
            <div className="empty-state">No repairs logged for this month.</div>
          )}

          {data.total_repairs > 0 && (
            <>
              <div className="section-header">
                <div className="section-title">Damage Type Breakdown</div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Damage Type</th>
                      <th>Count</th>
                      <th>% of Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_damage_type.map(row => (
                      <tr key={row.name}>
                        <td>{row.name}</td>
                        <td>{row.count}</td>
                        <td>
                          {totalDamage > 0
                            ? `${((row.count / totalDamage) * 100).toFixed(1)}%`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="section-header" style={{ marginTop: 8 }}>
                <div className="section-title">Parts Consumption</div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Part</th>
                      <th>Damage Type</th>
                      <th>Repaired</th>
                      <th>Replaced</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.by_part.map((row, i) => (
                      <tr key={i}>
                        <td>{row.part}</td>
                        <td style={{ color: 'var(--text-secondary)' }}>{row.damage_type}</td>
                        <td>
                          {row.repaired > 0 && (
                            <span className="badge badge-repaired">{row.repaired}</span>
                          )}
                          {row.repaired === 0 && <span style={{ color: 'var(--text-muted)' }}>0</span>}
                        </td>
                        <td>
                          {row.replaced > 0 && (
                            <span className="badge badge-replaced">{row.replaced}</span>
                          )}
                          {row.replaced === 0 && <span style={{ color: 'var(--text-muted)' }}>0</span>}
                        </td>
                        <td style={{ fontWeight: 600 }}>{row.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
