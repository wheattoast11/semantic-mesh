import type { Skill } from '../pages/SkillMarketplace';

interface SkillCardProps {
  skill: Skill;
  onInstall: () => void;
  onViewDetails: () => void;
}

export function SkillCard({ skill, onInstall, onViewDetails }: SkillCardProps) {
  const categoryColors: Record<string, string> = {
    agents: 'bg-blue-500',
    skills: 'bg-purple-500',
    system: 'bg-green-500',
    ui: 'bg-pink-500',
    tools: 'bg-yellow-500',
    integration: 'bg-orange-500'
  };

  const categoryColor = categoryColors[skill.category] || 'bg-gray-500';

  return (
    <div
      className="bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-lg p-6 hover:border-purple-500 transition-all cursor-pointer group"
      onClick={onViewDetails}
    >
      {/* Featured badge */}
      {skill.featured && (
        <div className="absolute top-2 right-2 bg-yellow-500 text-yellow-900 text-xs font-bold px-2 py-1 rounded">
          FEATURED
        </div>
      )}

      {/* Icon and category */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          {skill.icon_url ? (
            <img
              src={skill.icon_url}
              alt={skill.name}
              className="w-12 h-12 rounded-lg object-cover"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-purple-500 to-blue-500 flex items-center justify-center">
              <span className="text-white text-xl font-bold">
                {skill.name[0].toUpperCase()}
              </span>
            </div>
          )}
          <div>
            <h3 className="text-lg font-semibold text-white group-hover:text-purple-400 transition">
              {skill.name}
            </h3>
            <p className="text-xs text-slate-400">{skill.version}</p>
          </div>
        </div>
      </div>

      {/* Category badge */}
      <div className="mb-3">
        <span className={`${categoryColor} text-white text-xs px-2 py-1 rounded`}>
          {skill.category}
        </span>
      </div>

      {/* Description */}
      <p className="text-slate-300 text-sm mb-4 line-clamp-3">
        {skill.description}
      </p>

      {/* Author */}
      <p className="text-slate-500 text-xs mb-4">by {skill.author}</p>

      {/* Stats */}
      <div className="flex items-center gap-4 mb-4 text-sm">
        <div className="flex items-center gap-1 text-slate-400">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>{skill.downloads.toLocaleString()}</span>
        </div>

        <div className="flex items-center gap-1 text-slate-400">
          <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20">
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
          <span>
            {skill.avg_rating.toFixed(1)} ({skill.rating_count})
          </span>
        </div>
      </div>

      {/* Install button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onInstall();
        }}
        className="w-full bg-gradient-to-r from-purple-600 to-blue-600 text-white py-2 rounded-lg font-semibold hover:from-purple-500 hover:to-blue-500 transition"
      >
        Install
      </button>
    </div>
  );
}
