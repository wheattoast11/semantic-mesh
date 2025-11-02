import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ReviewList } from '../components/ReviewList';
import { ReviewForm } from '../components/ReviewForm';
import type { Skill } from './SkillMarketplace';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3001';

interface SkillDetail extends Skill {
  long_description?: string;
  permissions?: string[];
  dependencies?: { name: string; version: string }[];
  changelog?: string;
  github_url?: string;
  homepage_url?: string;
  license?: string;
  author_url?: string;
}

export function SkillDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [skill, setSkill] = useState<SkillDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);

  useEffect(() => {
    fetchSkill();
  }, [id]);

  const fetchSkill = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE}/api/skills/${id}`);
      if (!response.ok) throw new Error('Failed to fetch skill');

      const data = await response.json();
      setSkill(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const handleInstall = async () => {
    if (!skill) return;

    const installUrl = `zero://install?url=${encodeURIComponent(skill.manifest_url || '')}`;
    window.location.href = installUrl;

    // Track install
    try {
      await fetch(`${API_BASE}/api/skills/${id}/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: navigator.platform,
          version: skill.version
        })
      });
      fetchSkill();
    } catch (err) {
      console.error('Failed to track install:', err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  if (error || !skill) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="bg-red-900/20 border border-red-500 rounded-lg p-8 max-w-md">
          <p className="text-red-400 text-center">
            {error || 'Skill not found'}
          </p>
          <button
            onClick={() => navigate('/skills')}
            className="mt-4 w-full bg-red-500 text-white py-2 rounded-lg hover:bg-red-600 transition"
          >
            Back to Marketplace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      <div className="container mx-auto px-4 py-8">
        {/* Back button */}
        <button
          onClick={() => navigate('/skills')}
          className="flex items-center gap-2 text-slate-400 hover:text-white mb-6 transition"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to Marketplace
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Header */}
            <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-8">
              <div className="flex items-start gap-4 mb-6">
                {skill.icon_url ? (
                  <img
                    src={skill.icon_url}
                    alt={skill.name}
                    className="w-16 h-16 rounded-lg object-cover"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
                    <span className="text-white text-2xl font-bold">
                      {skill.name[0].toUpperCase()}
                    </span>
                  </div>
                )}
                <div className="flex-1">
                  <h1 className="text-3xl font-bold text-white mb-2">{skill.name}</h1>
                  <p className="text-slate-400">Version {skill.version}</p>
                  <p className="text-slate-400 mt-1">
                    by {skill.author_url ? (
                      <a href={skill.author_url} target="_blank" rel="noopener noreferrer" className="text-purple-400 hover:underline">
                        {skill.author}
                      </a>
                    ) : (
                      skill.author
                    )}
                  </p>
                </div>
              </div>

              <p className="text-slate-300 text-lg mb-6">{skill.description}</p>

              {skill.long_description && (
                <div className="prose prose-invert max-w-none">
                  <p className="text-slate-300">{skill.long_description}</p>
                </div>
              )}

              {/* Links */}
              <div className="flex gap-3 mt-6">
                {skill.github_url && (
                  <a
                    href={skill.github_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-400 hover:text-white transition"
                  >
                    GitHub
                  </a>
                )}
                {skill.homepage_url && (
                  <a
                    href={skill.homepage_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-400 hover:text-white transition"
                  >
                    Homepage
                  </a>
                )}
              </div>
            </div>

            {/* Permissions */}
            {skill.permissions && skill.permissions.length > 0 && (
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
                <h2 className="text-xl font-semibold text-white mb-4">Permissions Required</h2>
                <ul className="space-y-2">
                  {skill.permissions.map((permission, i) => (
                    <li key={i} className="flex items-start gap-2 text-slate-300">
                      <svg className="w-5 h-5 text-yellow-500 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                      </svg>
                      <span>{permission}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Dependencies */}
            {skill.dependencies && skill.dependencies.length > 0 && (
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
                <h2 className="text-xl font-semibold text-white mb-4">Dependencies</h2>
                <ul className="space-y-2">
                  {skill.dependencies.map((dep, i) => (
                    <li key={i} className="text-slate-300">
                      {dep.name} <span className="text-slate-500">({dep.version})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Changelog */}
            {skill.changelog && (
              <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
                <h2 className="text-xl font-semibold text-white mb-4">Changelog</h2>
                <pre className="text-slate-300 whitespace-pre-wrap font-mono text-sm">
                  {skill.changelog}
                </pre>
              </div>
            )}

            {/* Reviews */}
            <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-white">Reviews</h2>
                <button
                  onClick={() => setShowReviewForm(!showReviewForm)}
                  className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-500 transition"
                >
                  Write a Review
                </button>
              </div>

              {showReviewForm && (
                <ReviewForm
                  skillId={skill.id}
                  onSuccess={() => {
                    setShowReviewForm(false);
                    fetchSkill();
                  }}
                />
              )}

              <ReviewList skillId={skill.id} />
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {/* Install card */}
            <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6">
              <button
                onClick={handleInstall}
                className="w-full bg-gradient-to-r from-purple-600 to-blue-600 text-white py-3 rounded-lg font-semibold hover:from-purple-500 hover:to-blue-500 transition mb-4"
              >
                Install Skill
              </button>

              {/* Stats */}
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between text-slate-300">
                  <span>Downloads</span>
                  <span className="font-semibold">{skill.downloads.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Rating</span>
                  <div className="flex items-center gap-1">
                    <span className="font-semibold">{skill.avg_rating.toFixed(1)}</span>
                    <svg className="w-4 h-4 text-yellow-400 fill-current" viewBox="0 0 20 20">
                      <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                    </svg>
                    <span className="text-slate-500">({skill.rating_count})</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>License</span>
                  <span className="font-semibold">{skill.license || 'MIT'}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Category</span>
                  <span className="font-semibold capitalize">{skill.category}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
