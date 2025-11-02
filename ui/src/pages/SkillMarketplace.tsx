import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SkillCard } from '../components/SkillCard';
import { SkillFilters } from '../components/SkillFilters';
import { MarketplaceStats } from '../components/MarketplaceStats';
import { useMarketplace } from '../hooks/useMarketplace';

export interface Skill {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  category: string;
  icon_url?: string;
  manifest_url?: string;
  downloads: number;
  avg_rating: number;
  rating_count: number;
  featured: boolean;
}

export function SkillMarketplace() {
  const navigate = useNavigate();
  const [category, setCategory] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [sort, setSort] = useState<'downloads' | 'rating' | 'recent'>('recent');
  const [showFeatured, setShowFeatured] = useState(false);

  const { skills, stats, loading, error, refetch } = useMarketplace({
    category: category || undefined,
    search: search || undefined,
    sort,
    featured: showFeatured || undefined
  });

  const handleInstall = async (skillId: string) => {
    // Generate deep link for Zero app
    const skill = skills.find(s => s.id === skillId);
    if (!skill) return;

    const installUrl = `zero://install?url=${encodeURIComponent(skill.manifest_url || '')}`;

    // Try to open the URL (will work if Zero app is installed)
    window.location.href = installUrl;

    // Track install
    try {
      await fetch(`/api/skills/${skillId}/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: navigator.platform,
          version: skill.version
        })
      });
      refetch();
    } catch (err) {
      console.error('Failed to track install:', err);
    }
  };

  const handleViewDetails = (skillId: string) => {
    navigate(`/skills/${skillId}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      <div className="container mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">Skill Marketplace</h1>
          <p className="text-slate-300">
            Browse, install, and rate community skills for Zero
          </p>
        </div>

        {/* Stats */}
        {stats && <MarketplaceStats stats={stats} />}

        {/* Filters */}
        <SkillFilters
          category={category}
          setCategory={setCategory}
          search={search}
          setSearch={setSearch}
          sort={sort}
          setSort={setSort}
          showFeatured={showFeatured}
          setShowFeatured={setShowFeatured}
        />

        {/* Loading state */}
        {loading && (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
          </div>
        )}

        {/* Error state */}
        {error && (
          <div className="bg-red-900/20 border border-red-500 rounded-lg p-4 mb-8">
            <p className="text-red-400">Error loading skills: {error}</p>
          </div>
        )}

        {/* Skills grid */}
        {!loading && !error && (
          <>
            {skills.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-slate-400 text-lg">No skills found</p>
                <p className="text-slate-500 mt-2">Try adjusting your filters</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {skills.map((skill) => (
                  <SkillCard
                    key={skill.id}
                    skill={skill}
                    onInstall={() => handleInstall(skill.id)}
                    onViewDetails={() => handleViewDetails(skill.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* Submit skill CTA */}
        <div className="mt-12 bg-gradient-to-r from-purple-600 to-blue-600 rounded-lg p-6 text-center">
          <h2 className="text-2xl font-bold text-white mb-2">
            Built something amazing?
          </h2>
          <p className="text-purple-100 mb-4">
            Share your skill with the community
          </p>
          <button
            onClick={() => navigate('/skills/submit')}
            className="bg-white text-purple-600 px-6 py-3 rounded-lg font-semibold hover:bg-purple-50 transition"
          >
            Submit Your Skill
          </button>
        </div>
      </div>
    </div>
  );
}
