export function formatStoryStatusVi(status?: string | null): string {
  switch (status) {
    case 'ongoing':
      return 'Đang ra';
    case 'completed':
      return 'Hoàn thành';
    case 'hiatus':
      return 'Tạm ngưng';
    case 'oneshot':
      return 'Truyện ngắn';
    default:
      return 'Đang ra';
  }
}

export function formatRatingShortVi(rating?: string | null): string {
  switch (rating) {
    case 'G':
      return 'Phổ thông';
    case 'T':
      return '13+';
    case 'M':
      return '16+';
    case 'E':
      return '18+';
    default:
      return 'Phổ thông';
  }
}

export function formatRoleVi(role?: string | null): string {
  switch (role) {
    case 'super_admin':
      return 'Quản trị tối cao';
    case 'admin':
      return 'Quản trị viên';
    case 'moderator':
      return 'Kiểm duyệt viên';
    case 'author':
      return 'Tác giả';
    case 'reader':
      return 'Độc giả';
    default:
      return 'Thành viên';
  }
}

export function formatTagTypeVi(tagType?: string | null): string {
  switch (tagType) {
    case 'fandom':
      return 'Đồng nhân';
    case 'genre':
      return 'Thể loại';
    case 'relationship':
      return 'Tuyến tình cảm';
    case 'character':
      return 'Nhân vật';
    case 'warning':
      return 'Lưu ý';
    case 'freeform':
      return 'Thẻ';
    default:
      return 'Thẻ';
  }
}

export function formatCollectionTypeVi(colType?: string | null): string {
  switch (colType) {
    case 'booklist':
      return 'Danh sách đọc';
    case 'recommendation':
      return 'Đề cử';
    case 'anthology':
      return 'Tuyển tập';
    case 'challenge':
      return 'Thử thách';
    default:
      return 'Danh sách đọc';
  }
}

export function formatMuteTargetVi(targetType?: string | null): string {
  switch (targetType) {
    case 'tag':
      return 'Thẻ';
    case 'story':
      return 'Truyện';
    case 'user':
      return 'Tác giả';
    default:
      return 'Mục ẩn';
  }
}

export function formatReportStatusVi(status?: string | null): string {
  switch (status) {
    case 'open':
      return 'Chờ xử lý';
    case 'resolved':
      return 'Đã xử lý';
    case 'dismissed':
      return 'Đã bỏ qua';
    default:
      return status || 'Chờ xử lý';
  }
}

export function formatReportTargetVi(targetType?: string | null): string {
  switch (targetType) {
    case 'story':
      return 'Truyện';
    case 'chapter':
      return 'Chương';
    case 'comment':
      return 'Bình luận';
    case 'user':
      return 'Tài khoản';
    default:
      return targetType || 'Nội dung';
  }
}

export function formatLogSourceVi(source?: string | null): string {
  switch (source) {
    case 'browser':
      return 'Trình duyệt';
    case 'server':
      return 'Máy chủ';
    case 'cron':
      return 'Định kỳ';
    case 'test':
      return 'Kiểm tra';
    default:
      return source || 'Hệ thống';
  }
}

export function formatLogStatusVi(status?: string | null): string {
  switch (status) {
    case 'sent':
      return '✓ Đã gửi';
    case 'skipped':
      return 'Bỏ qua';
    case 'failed':
      return '✕ Lỗi';
    default:
      return status || '—';
  }
}

export function normalizeWorkType(raw?: string | null): 'original' | 'translated' | 'convert' {
  if (raw === 'translated') return 'translated';
  if (raw === 'convert') return 'convert';
  return 'original';
}

export function formatWorkTypeBadgeVi(wt?: string | null): string {
  switch (wt) {
    case 'translated':
      return '📖 Truyện Dịch';
    case 'convert':
      return '🔄 Convert';
    default:
      return '✍ Sáng Tác';
  }
}

export function formatWorkTypeShortVi(wt?: string | null): string {
  switch (wt) {
    case 'translated':
      return 'Truyện Dịch';
    case 'convert':
      return 'Convert';
    default:
      return 'Sáng Tác';
  }
}

export function formatWorkTypePillClass(wt?: string | null): string {
  switch (wt) {
    case 'translated':
      return 'pill-character';
    case 'convert':
      return 'pill-genre';
    default:
      return 'pill-fandom';
  }
}

export function formatWorkCreatorLabelVi(wt?: string | null): string {
  switch (wt) {
    case 'translated':
    case 'convert':
      return 'Người đăng';
    default:
      return 'Tác giả';
  }
}

export function getStudioHrefByWorkType(wt?: string | null): string {
  switch (wt) {
    case 'translated':
    case 'convert':
      return '/convert-studio';
    default:
      return '/studio';
  }
}

export function getStudioLabelByWorkType(wt?: string | null): string {
  switch (wt) {
    case 'translated':
    case 'convert':
      return 'Phòng Chuyển Ngữ';
    default:
      return 'Phòng Sáng Tác';
  }
}

export function normalizeAudience(raw?: string | null): 'male' | 'female' {
  return raw === 'female' ? 'female' : 'male';
}

export function formatAudienceBadgeVi(aud?: string | null): string {
  return aud === 'female' ? '♀ Truyện Nữ' : '♂ Truyện Nam';
}

export function formatAudiencePillStyle(aud?: string | null): string {
  return aud === 'female'
    ? 'border-color:rgba(244,114,182,0.45);color:#f472b6;background:rgba(244,114,182,0.1);'
    : 'border-color:rgba(56,189,248,0.45);color:#38bdf8;background:rgba(56,189,248,0.1);';
}

export function formatStoryCreatorLineVi(story: {
  work_type?: string | null;
  original_author?: string | null;
  author_name?: string | null;
}): string {
  const uploader = (story.author_name || '').trim() || 'Ẩn danh';
  const originalAuthor = (story.original_author || '').trim();
  if (story.work_type === 'convert' || story.work_type === 'translated') {
    return originalAuthor
      ? `Tác giả gốc: ${originalAuthor} · Người đăng: ${uploader}`
      : `Người đăng: ${uploader}`;
  }
  return `Tác giả: ${originalAuthor || uploader}`;
}
