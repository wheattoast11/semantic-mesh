import { useState, useEffect } from 'react';
import type { Skill } from '../pages/SkillMarketplace';

interface MarketplaceOptions {
  category?: string;
  search?: string;
  sort?: 'downloads' | 'rating' | 'recent';
  featured?: boolean;
  limit?: number;
  offset?: number;
}

interface MarketplaceStats {
  total_skills: number;
  total_downloads: number;
  total_reviews: number;
  avg_rating: number;
  pending_submissions: number;
}

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3001';

export function useMarketplace(options: MarketplaceOptions = {}) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [stats, setStats] = useState<MarketplaceStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSkills = async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (options.category) params.append('category', options.category);
      if (options.search) params.append('search', options.search);
      if (options.sort) params.append('sort', options.sort);
      if (options.featured) params.append('featured', 'true');
      if (options.limit) params.append('limit', options.limit.toString());
      if (options.offset) params.append('offset', options.offset.toString());

      const response = await fetch(`${API_BASE}/api/skills?${params}`);
      if (!response.ok) throw new Error('Failed to fetch skills');

      const data = await response.json();
      setSkills(data.skills || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/skills/stats`);
      if (!response.ok) throw new Error('Failed to fetch stats');

      const data = await response.json();
      setStats(data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  useEffect(() => {
    fetchSkills();
    fetchStats();
  }, [
    options.category,
    options.search,
    options.sort,
    options.featured,
    options.limit,
    options.offset
  ]);

  return {
    skills,
    stats,
    loading,
    error,
    refetch: fetchSkills
  };
}
