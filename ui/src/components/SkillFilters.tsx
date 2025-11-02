interface SkillFiltersProps {
  category: string;
  setCategory: (category: string) => void;
  search: string;
  setSearch: (search: string) => void;
  sort: 'downloads' | 'rating' | 'recent';
  setSort: (sort: 'downloads' | 'rating' | 'recent') => void;
  showFeatured: boolean;
  setShowFeatured: (show: boolean) => void;
}

export function SkillFilters({
  category,
  setCategory,
  search,
  setSearch,
  sort,
  setSort,
  showFeatured,
  setShowFeatured
}: SkillFiltersProps) {
  const categories = [
    { value: '', label: 'All Categories' },
    { value: 'agents', label: 'Agents' },
    { value: 'skills', label: 'Skills' },
    { value: 'system', label: 'System' },
    { value: 'ui', label: 'UI' },
    { value: 'tools', label: 'Tools' },
    { value: 'integration', label: 'Integration' }
  ];

  const sortOptions = [
    { value: 'recent', label: 'Most Recent' },
    { value: 'downloads', label: 'Most Downloads' },
    { value: 'rating', label: 'Highest Rated' }
  ];

  return (
    <div className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6 mb-8">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Search */}
        <div className="md:col-span-2">
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Search
          </label>
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skills..."
              className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-2 pl-10 text-white placeholder-slate-500 focus:border-purple-500 focus:outline-none"
            />
            <svg
              className="absolute left-3 top-2.5 w-5 h-5 text-slate-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </div>
        </div>

        {/* Category */}
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Category
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-purple-500 focus:outline-none"
          >
            {categories.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        {/* Sort */}
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2">
            Sort By
          </label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as any)}
            className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-2 text-white focus:border-purple-500 focus:outline-none"
          >
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Featured toggle */}
      <div className="mt-4 flex items-center">
        <input
          type="checkbox"
          id="featured"
          checked={showFeatured}
          onChange={(e) => setShowFeatured(e.target.checked)}
          className="w-4 h-4 text-purple-600 bg-slate-900 border-slate-600 rounded focus:ring-purple-500"
        />
        <label htmlFor="featured" className="ml-2 text-sm text-slate-300">
          Show only featured skills
        </label>
      </div>
    </div>
  );
}
