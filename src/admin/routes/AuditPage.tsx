import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { AuditAction, AuditLogEntry } from '@/admin/types/admin';
import { formatDateTime } from '@/admin/utils/format';
import {
  Drawer,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
  type BadgeTone,
} from '@/admin/components/ui';
import { Search, ShieldCheck, Eye } from 'lucide-react';

const ACTION_TONE: Record<AuditAction, BadgeTone> = {
  INSERT: 'success',
  UPDATE: 'info',
  DELETE: 'danger',
  STATUS_CHANGE: 'warning',
  BILL_CREATED: 'primary',
  SETTINGS_UPDATE: 'neutral',
};

export const AuditPage = () => {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const list = await mockAdminService.getAuditLogs();
        setLogs(list);
      } else {
        const res = await adminApi.getAuditLogs();
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to load audit logs'));
          return;
        }
        setLogs(res.data?.logs ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const entities = useMemo(() => Array.from(new Set(logs.map((l) => l.entity))), [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter && log.action !== actionFilter) return false;
      if (entityFilter && log.entity !== entityFilter) return false;
      if (
        q &&
        !log.actorName.toLowerCase().includes(q) &&
        !log.actorEmail.toLowerCase().includes(q) &&
        !log.entity.toLowerCase().includes(q) &&
        !log.summary.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, search, actionFilter, entityFilter]);

  return (
    <div className="ui-page">
      <PageHeader
        title="Audit Logs"
        subtitle="Immutable record of staff mutations, order status transitions, and billing events"
      />

      <div className="ui-toolbar">
        <div className="ui-search-box">
          <Search className="ui-search-icon" size={16} />
          <input
            type="search"
            className="ui-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by actor, entity, or summary..."
            aria-label="Search audit logs"
          />
        </div>
        <div className="ui-filter-row">
          <select className="ui-select ui-select-auto" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} aria-label="Filter by action">
            <option value="">All Actions</option>
            <option value="INSERT">INSERT</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
            <option value="STATUS_CHANGE">STATUS_CHANGE</option>
            <option value="BILL_CREATED">BILL_CREATED</option>
            <option value="SETTINGS_UPDATE">SETTINGS_UPDATE</option>
          </select>
          <select className="ui-select ui-select-auto" value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)} aria-label="Filter by entity">
            <option value="">All Entities</option>
            {entities.map((ent) => (
              <option key={ent} value={ent}>{ent}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadLogs} />}
      {loading && !error && <LoadingState label="Loading audit trail..." />}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState icon={ShieldCheck} title="No audit events match" message="Try broadening your search or clearing filters." />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Summary</th>
                <th>Inspect</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.id} className="ui-row-clickable" onClick={() => setSelected(entry)}>
                  <td className="tabular-nums">{formatDateTime(entry.createdAt)}</td>
                  <td>
                    <strong>{entry.actorName}</strong>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                      {entry.actorEmail} ({entry.actorRole})
                    </div>
                  </td>
                  <td><StatusBadge tone={ACTION_TONE[entry.action]}>{entry.action}</StatusBadge></td>
                  <td>
                    <code>{entry.entity}</code>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{entry.entityId}</div>
                  </td>
                  <td style={{ maxWidth: 320 }}>{entry.summary}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setSelected(entry)}>
                      <Eye size={13} /> Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        isOpen={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Audit Event Details"
      >
        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <StatusBadge tone={ACTION_TONE[selected.action]}>{selected.action}</StatusBadge>
              <span className="tabular-nums" style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                {formatDateTime(selected.createdAt)}
              </span>
            </div>

            <div className="ui-card">
              <div className="ui-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 'var(--font-size-sm)' }}>
                <div><strong>Actor:</strong> {selected.actorName} ({selected.actorEmail})</div>
                <div><strong>Role:</strong> {selected.actorRole}</div>
                <div><strong>Entity:</strong> <code>{selected.entity}</code> ({selected.entityId})</div>
                <div><strong>Summary:</strong> {selected.summary}</div>
              </div>
            </div>

            <div>
              <div className="ui-label" style={{ marginBottom: 6 }}>Previous Data (old_data)</div>
              <pre style={{ margin: 0, padding: 12, borderRadius: 8, background: 'var(--bg-tertiary)', fontSize: 12, overflowX: 'auto' }}>
                {selected.oldData ? JSON.stringify(selected.oldData, null, 2) : 'null'}
              </pre>
            </div>

            <div>
              <div className="ui-label" style={{ marginBottom: 6 }}>New Data (new_data)</div>
              <pre style={{ margin: 0, padding: 12, borderRadius: 8, background: 'var(--bg-tertiary)', fontSize: 12, overflowX: 'auto' }}>
                {selected.newData ? JSON.stringify(selected.newData, null, 2) : 'null'}
              </pre>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
