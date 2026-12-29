/** @jsxImportSource hono/jsx */
import type { FC } from 'hono/jsx';
import type { CategoryItem } from '../types';

/**
 * Multi-select categories as toggle chips. Each chip is a real checkbox
 * named `category_ids`, so the submitted form values are identical to the
 * old native <select multiple> (one value per checked category).
 */
export const CategoryChips: FC<{
  categories: CategoryItem[];
  selectedIds?: string[];
}> = ({ categories, selectedIds = [] }) => (
  <div class="cat-chip-grid" role="group" aria-label="Chọn thể loại bổ sung">
    {categories.map((c) => (
      <label class="cat-chip">
        <input
          type="checkbox"
          name="category_ids"
          value={c.id}
          checked={selectedIds.includes(c.id)}
        />
        <span>{c.name}</span>
      </label>
    ))}
  </div>
);
