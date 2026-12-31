export type UserRole = 'reader' | 'author' | 'moderator' | 'admin' | 'super_admin';
export type WorkType = 'original' | 'translated' | 'convert';
export type StoryAudience = 'male' | 'female';

export interface CategoryItem {
  id: string;
  slug: string;
  name: string;
  audience_group?: StoryAudience;
}

export interface Env {
  DB: D1Database;
  SHARD_1?: D1Database;
  SHARD_2?: D1Database;
  SHARD_3?: D1Database;
  SHARD_4?: D1Database;
  SHARD_5?: D1Database;
  SHARD_6?: D1Database;
  SHARD_7?: D1Database;
  SHARD_8?: D1Database;
  SHARD_9?: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  // Private bucket with NO public domain/CDN: private-chapters/,
  // private-tts/, private-attachments/ and epubs/ live here so a guessed
  // key can never be fetched from the public media CDN.
  PRIVATE_BUCKET?: R2Bucket;
  TROLL_BOX_DO?: DurableObjectNamespace;
  VIEW_CACHE?: KVNamespace;
  APP_NAME?: string;
  APP_URL?: string;
  APP_ENV?: string;
  NOINDEX_SITE?: string;
  R2_CDN_URL?: string;
  ADMIN_EMAILS?: string;
  SESSION_SECRET?: string;
  ALLOW_DEV_AUTH?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_SECRET_KEY?: string;
  POSTHOG_API_KEY?: string;
  POSTHOG_HOST?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  PINECONE_API_KEY?: string;
  PINECONE_INDEX_HOST?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  IMAGE_RESIZING_ENABLED?: string;
  // VIP/support payment configuration (owner-provided; env wins over the
  // vip_settings row edited in /admin). Leave unset until the owner supplies
  // real bank/MoMo details — /vip then shows a "sắp mở" state.
  VIP_ENABLED?: string;
  VIP_BANK_NAME?: string;
  VIP_BANK_ACCOUNT?: string;
  VIP_BANK_HOLDER?: string;
  VIP_MOMO_NUMBER?: string;
  VIP_MOMO_HOLDER?: string;
  VIP_TRANSFER_NOTE?: string;
  VIP_CONTACT_NOTE?: string;
  // SePay webhook HMAC secret; if unset, a generated secret in sepay_settings
  // is used and only a super_admin can view/rotate it in /admin.
  SEPAY_WEBHOOK_SECRET?: string;
  // payOS payment channel keys (env wins over payos_settings entered in /admin
  // by the supreme admin). Never expose these to the client.
  PAYOS_CLIENT_ID?: string;
  PAYOS_API_KEY?: string;
  PAYOS_CHECKSUM_KEY?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  username: string;
  display_name: string;
  role: UserRole;
  avatar_url: string | null;
  session_version?: number;
}

export interface AppVariables {
  user: SessionUser | null;
}

export interface StoryRow {
  id: string;
  slug: string;
  title: string;
  summary: string;
  cover_r2_key: string | null;
  cover_url: string | null;
  author_id: string;
  pseud_id: string | null;
  category_id: string | null;
  rating: 'G' | 'T' | 'M' | 'E';
  status: 'ongoing' | 'completed' | 'hiatus' | 'oneshot';
  work_type?: WorkType;
  audience?: StoryAudience;
  original_author?: string;
  source_url?: string;
  language: string;
  is_published: number;
  is_featured: number;
  /** Admin-marked original-exclusive flag; only meaningful when work_type='original'. */
  is_exclusive_original?: number;
  word_count: number;
  chapter_count: number;
  views: number;
  total_read_seconds?: number;
  total_words_read?: number;
  kudos_count: number;
  nominations_count?: number;
  bookmarks_count: number;
  follows_count: number;
  comments_count: number;
  rating_avg: number;
  review_count?: number;
  moderation_status?: string;
  deleted_at?: string | null;
  main_characters?: string;
  seo_title?: string;
  seo_description?: string;
  scheduled_publish_at?: string | null;
  cover_crop_json?: string;
  category_ids?: string[];
  category_names?: string[];
  last_chapter_at: string;
  created_at: string;
  updated_at: string;
  author_name?: string;
  author_username?: string;
  category_name?: string;
  category_slug?: string;
  /** Secondary categories as `slug:name|slug:name` (browse listings only). */
  secondary_categories?: string;
}

export interface ChapterRow {
  id: string;
  story_id: string;
  chapter_number: number;
  title: string;
  slug: string;
  content_md: string;
  content_r2_key: string | null;
  content_shard?: number;
  pack_shard?: number;
  author_note_top: string;
  author_note_bottom: string;
  word_count: number;
  is_published: number;
  is_vip: number;
  password_hash?: string | null;
  views: number;
  total_read_seconds?: number;
  total_words_read?: number;
  published_at: string;
  moderation_status?: string;
  deleted_at?: string | null;
  scheduled_publish_at?: string | null;
  content_hash?: string;
  updated_at?: string;
}

export interface TagRow {
  id: string;
  slug: string;
  name: string;
  tag_type: 'fandom' | 'genre' | 'relationship' | 'character' | 'warning' | 'freeform';
  canonical_tag_id?: string | null;
  usage_count: number;
}

export interface CommentRow {
  id: string;
  story_id: string;
  chapter_id: string | null;
  paragraph_index: number | null;
  parent_id: string | null;
  user_id: string;
  author_name: string;
  author_role: UserRole;
  body: string;
  is_private: number;
  is_deleted?: number;
  moderation_status?: string;
  paragraph_id?: string | null;
  paragraph_excerpt?: string;
  is_spoiler?: number;
  likes_count?: number;
  viewer_liked?: number;
  edited_at?: string | null;
  updated_at?: string | null;
  author_username?: string;
  author_vip_plan?: string | null;
  reply_count?: number;
  created_at: string;
}

export interface ReviewRow {
  id: string;
  story_id: string;
  user_id: string;
  author_name: string;
  rating_score: number;
  title: string;
  body: string;
  upvotes_count?: number;
  downvotes_count?: number;
  viewer_vote?: number;
  is_spoiler?: number;
  chapters_read_at_review?: number;
  progress_percent?: number;
  updated_at?: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link_url: string;
  is_read: number;
  created_at: string;
  story_id?: string | null;
  group_key?: string | null;
  group_count?: number;
}

export interface SeriesRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  author_id: string;
  author_name?: string;
  is_complete: number;
  story_count?: number;
  created_at: string;
}

export interface CollectionPreviewStory {
  id: string;
  slug: string;
  title: string;
  cover_url: string | null;
  author_name: string;
  category_name: string | null;
  curator_note?: string;
}

export interface CollectionRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  owner_id: string;
  owner_name?: string;
  collection_type: 'booklist' | 'recommendation' | 'challenge' | 'anthology';
  is_public: number;
  is_featured?: number;
  likes_count?: number;
  taste_tags?: string;
  viewer_liked?: number;
  item_count?: number;
  preview_stories?: CollectionPreviewStory[];
  derived_tastes?: string[];
  created_at: string;
  updated_at?: string;
}

export interface PseudRow {
  id: string;
  user_id: string;
  name: string;
  bio: string;
  is_default: number;
}

export interface MuteRow {
  id: string;
  target_type: 'user' | 'tag' | 'story';
  target_value: string;
  created_at: string;
}

