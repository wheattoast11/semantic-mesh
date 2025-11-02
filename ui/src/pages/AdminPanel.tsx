import { useState, useEffect } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3001';

interface Submission {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  author_email?: string;
  manifest_url: string;
  category: string;
  github_url?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  submitted_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
}

export function AdminPanel() {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSubmissions();
  }, [filter]);

  const fetchSubmissions = async () => {
    try {
      setLoading(true);
      const url = filter === 'all'
        ? `${API_BASE}/api/admin/submissions`
        : `${API_BASE}/api/admin/submissions?status=${filter}`;

      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch submissions');

      const data = await response.json();
      setSubmissions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id: string) => {
    if (!confirm('Approve this submission?')) return;

    try {
      const response = await fetch(`${API_BASE}/api/admin/submissions/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewer: 'admin' })
      });

      if (!response.ok) throw new Error('Failed to approve submission');

      fetchSubmissions();
    } catch (err) {
      alert('Failed to approve: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  const handleReject = async (id: string) => {
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;

    try {
      const response = await fetch(`${API_BASE}/api/admin/submissions/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewer: 'admin', reason })
      });

      if (!response.ok) throw new Error('Failed to reject submission');

      fetchSubmissions();
    } catch (err) {
      alert('Failed to reject: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">Admin Panel</h1>
          <p className="text-slate-300">Review and manage skill submissions</p>
        </div>

        {/* Filter tabs */}
        <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-2 mb-8 flex gap-2">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilter(status)}
              className={`flex-1 py-2 px-4 rounded-lg font-semibold transition ${
                filter === status
                  ? 'bg-purple-600 text-white'
                  : 'bg-transparent text-slate-400 hover:text-white'
              }`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="bg-red-900/20 border border-red-500 rounded-lg p-4 mb-8">
            <p className="text-red-400">Error: {error}</p>
          </div>
        )}

        {/* Submissions */}
        {!loading && !error && (
          <>
            {submissions.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-slate-400 text-lg">No submissions found</p>
              </div>
            ) : (
              <div className="space-y-4">
                {submissions.map((submission) => (
                  <div
                    key={submission.id}
                    className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6"
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <h3 className="text-xl font-semibold text-white mb-1">
                          {submission.name}
                        </h3>
                        <p className="text-slate-400 text-sm mb-2">
                          v{submission.version} • {submission.category} • by {submission.author}
                        </p>
                        <p className="text-slate-300">{submission.description}</p>
                      </div>

                      {/* Status badge */}
                      <div>
                        <span
                          className={`px-3 py-1 rounded text-sm font-semibold ${
                            submission.status === 'pending'
                              ? 'bg-yellow-500/20 text-yellow-400'
                              : submission.status === 'approved'
                              ? 'bg-green-500/20 text-green-400'
                              : 'bg-red-500/20 text-red-400'
                          }`}
                        >
                          {submission.status.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    {/* Links */}
                    <div className="flex gap-4 mb-4 text-sm">
                      <a
                        href={submission.manifest_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-400 hover:underline"
                      >
                        Manifest
                      </a>
                      {submission.github_url && (
                        <a
                          href={submission.github_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-purple-400 hover:underline"
                        >
                          GitHub
                        </a>
                      )}
                      {submission.author_email && (
                        <a
                          href={`mailto:${submission.author_email}`}
                          className="text-purple-400 hover:underline"
                        >
                          Email
                        </a>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="flex gap-4 text-xs text-slate-500 mb-4">
                      <span>Submitted: {new Date(submission.submitted_at).toLocaleString()}</span>
                      {submission.reviewed_at && (
                        <span>Reviewed: {new Date(submission.reviewed_at).toLocaleString()}</span>
                      )}
                      {submission.reviewed_by && (
                        <span>By: {submission.reviewed_by}</span>
                      )}
                    </div>

                    {/* Rejection reason */}
                    {submission.rejection_reason && (
                      <div className="bg-red-900/20 border border-red-500 rounded-lg p-3 mb-4">
                        <p className="text-red-400 text-sm">
                          <strong>Rejection reason:</strong> {submission.rejection_reason}
                        </p>
                      </div>
                    )}

                    {/* Actions */}
                    {submission.status === 'pending' && (
                      <div className="flex gap-3">
                        <button
                          onClick={() => handleApprove(submission.id)}
                          className="flex-1 bg-green-600 text-white py-2 rounded-lg font-semibold hover:bg-green-500 transition"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleReject(submission.id)}
                          className="flex-1 bg-red-600 text-white py-2 rounded-lg font-semibold hover:bg-red-500 transition"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
