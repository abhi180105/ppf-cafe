import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminApi, extractApiErrorMessage } from '@/admin/services/adminApi';
import { ADMIN_UI_MOCK_MODE } from '@/admin/services/dataMode';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { CustomerReview, ReviewStatus } from '@/admin/types/admin';
import { formatDateTime } from '@/admin/utils/format';
import {
  Drawer,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatCard,
  StatusBadge,
  type BadgeTone,
} from '@/admin/components/ui';
import { Search, Star, MessageSquare, Flag, Eye } from 'lucide-react';

const STATUS_TONE: Record<ReviewStatus, BadgeTone> = {
  published: 'success',
  flagged: 'warning',
  hidden: 'neutral',
};

export const ReviewsPage = () => {
  const [reviews, setReviews] = useState<CustomerReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<CustomerReview | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const list = await mockAdminService.getReviews();
        setReviews(list);
      } else {
        const res = await adminApi.getReviews();
        if (!res.success) {
          setError(extractApiErrorMessage(res, 'Failed to load reviews'));
          return;
        }
        setReviews(res.data?.reviews ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reviews');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (ratingFilter && String(r.rating) !== ratingFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (q && !r.customerName.toLowerCase().includes(q) && !r.comment.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [reviews, search, ratingFilter, statusFilter]);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return '0.0';
    return (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1);
  }, [reviews]);

  const openDetail = (review: CustomerReview) => {
    setSelected(review);
    setReplyDraft(review.reply || '');
  };

  const handleModeration = async (status: ReviewStatus) => {
    if (!selected) return;
    try {
      if (ADMIN_UI_MOCK_MODE) {
        const updated = await mockAdminService.updateReviewModeration(selected.id, status, replyDraft.trim() || null);
        setSelected(updated);
        setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setNotice(`Review by ${updated.customerName} updated.`);
      } else {
        const res = await adminApi.updateReview(selected.id, {
          status,
          reply: replyDraft.trim(),
        });
        if (!res.success || !res.data?.review) {
          setError(extractApiErrorMessage(res, 'Failed to update review'));
          return;
        }
        const updated = res.data.review;
        setSelected(updated);
        setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        setNotice(`Review by ${updated.customerName} updated.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update review');
    }
  };

  const renderStars = (rating: number) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: 'var(--warning-color)' }} aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={14} fill={n <= rating ? 'currentColor' : 'none'} />
      ))}
    </span>
  );

  return (
    <div className="ui-page">
      <PageHeader
        title="Customer Reviews"
        subtitle="Monitor customer ratings, feedback sentiment, and moderation state"
      />

      {notice && (
        <div className="ui-notice-banner success" role="status">
          <span>{notice}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      )}

      <section className="ui-stat-grid">
        <StatCard label="Average Rating" value={`${avgRating} / 5`} meta="Across all reviews" icon={Star} tone="warning" />
        <StatCard label="Total Reviews" value={reviews.length} meta="Website, dine-in & WhatsApp" icon={MessageSquare} tone="info" />
        <StatCard label="5-Star Reviews" value={reviews.filter((r) => r.rating === 5).length} meta="Highest satisfaction" icon={Star} tone="success" />
        <StatCard label="Flagged" value={reviews.filter((r) => r.status === 'flagged').length} meta="Needs follow-up" icon={Flag} tone="primary" />
      </section>

      <div className="ui-toolbar">
        <div className="ui-search-box">
          <Search className="ui-search-icon" size={16} />
          <input
            type="search"
            className="ui-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reviews by customer or comment..."
            aria-label="Search reviews"
          />
        </div>
        <div className="ui-filter-row">
          <select className="ui-select ui-select-auto" value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)} aria-label="Filter by rating">
            <option value="">All Ratings</option>
            <option value="5">5 Stars</option>
            <option value="4">4 Stars</option>
            <option value="3">3 Stars</option>
            <option value="2">2 Stars</option>
            <option value="1">1 Star</option>
          </select>
          <select className="ui-select ui-select-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
            <option value="">All Status</option>
            <option value="published">Published</option>
            <option value="flagged">Flagged</option>
            <option value="hidden">Hidden</option>
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadReviews} />}
      {loading && !error && <LoadingState label="Loading customer reviews..." />}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState icon={MessageSquare} title="No reviews found" message="Try adjusting your rating or status filter." />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Rating</th>
                <th>Comment</th>
                <th>Source</th>
                <th>Status</th>
                <th>Date</th>
                <th>View</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((rev) => (
                <tr key={rev.id} className="ui-row-clickable" onClick={() => openDetail(rev)}>
                  <td>
                    <strong>{rev.customerName}</strong>
                    {rev.orderNumber && (
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>{rev.orderNumber}</div>
                    )}
                  </td>
                  <td>{renderStars(rev.rating)}</td>
                  <td style={{ maxWidth: 340 }}>{rev.comment}</td>
                  <td><StatusBadge tone="neutral">{rev.source.replace('_', ' ')}</StatusBadge></td>
                  <td><StatusBadge tone={STATUS_TONE[rev.status]}>{rev.status}</StatusBadge></td>
                  <td className="tabular-nums">{formatDateTime(rev.createdAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => openDetail(rev)}>
                      <Eye size={13} /> Detail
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
        title={selected ? `Review by ${selected.customerName}` : 'Review Details'}
      >
        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-md)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {renderStars(selected.rating)}
              <StatusBadge tone={STATUS_TONE[selected.status]}>{selected.status.toUpperCase()}</StatusBadge>
            </div>
            <div className="ui-card">
              <div className="ui-card-body">
                <p style={{ margin: '0 0 8px', fontSize: 'var(--font-size-sm)' }}>{selected.comment}</p>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                  Source: {selected.source} • {formatDateTime(selected.createdAt)}
                </div>
              </div>
            </div>

            <div className="ui-field">
              <label className="ui-label" htmlFor="review-reply">Staff Response (Local Preview)</label>
              <textarea
                id="review-reply"
                className="ui-textarea"
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                placeholder="Write a polite cafe reply..."
              />
            </div>

            <div className="ui-actions-row">
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => handleModeration('published')}>
                Save &amp; Publish
              </button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => handleModeration('flagged')}>
                Flag
              </button>
              <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleModeration('hidden')}>
                Hide
              </button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
