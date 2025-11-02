import { useState, useEffect } from 'react';

interface Review {
  id: string;
  username: string;
  rating: number;
  comment?: string;
  created_at: string;
}

const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3001';

interface ReviewListProps {
  skillId: string;
}

export function ReviewList({ skillId }: ReviewListProps) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchReviews();
  }, [skillId]);

  const fetchReviews = async () => {
    try {
      const response = await fetch(`${API_BASE}/api/skills/${skillId}/reviews`);
      if (!response.ok) throw new Error('Failed to fetch reviews');

      const data = await response.json();
      setReviews(data.reviews || []);
    } catch (err) {
      console.error('Failed to fetch reviews:', err);
    } finally {
      setLoading(false);
    }
  };

  const renderStars = (rating: number) => {
    return (
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <svg
            key={star}
            className={`w-4 h-4 ${
              star <= rating ? 'text-yellow-400 fill-current' : 'text-slate-600'
            }`}
            viewBox="0 0 20 20"
          >
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        ))}
      </div>
    );
  };

  if (loading) {
    return <div className="text-slate-400">Loading reviews...</div>;
  }

  if (reviews.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-slate-400">No reviews yet</p>
        <p className="text-slate-500 text-sm mt-1">Be the first to review this skill!</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 mt-4">
      {reviews.map((review) => (
        <div
          key={review.id}
          className="bg-slate-900/50 border border-slate-700 rounded-lg p-4"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-white font-semibold">{review.username}</p>
              {renderStars(review.rating)}
            </div>
            <p className="text-slate-500 text-sm">
              {new Date(review.created_at).toLocaleDateString()}
            </p>
          </div>
          {review.comment && (
            <p className="text-slate-300 mt-2">{review.comment}</p>
          )}
        </div>
      ))}
    </div>
  );
}
