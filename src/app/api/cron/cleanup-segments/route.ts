import { NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { getAuthenticatedContext } from '@/lib/supabase/server';

export const runtime = 'nodejs';

async function cleanupExpiredSegments(options: { userId?: string }) {
  const admin = createAdminSupabaseClient();
  const nowIso = new Date().toISOString();

  // Cari semua segmen yang cache-nya sudah kedaluwarsa dan memiliki path di folder /segments/
  let query = admin
    .from('project_segments')
    .select('id, segment_audio_path, content_hash, user_id')
    .not('segment_audio_path', 'is', null)
    .lt('cache_expires_at', nowIso)
    .limit(500);

  if (options.userId) {
    query = query.eq('user_id', options.userId);
  }

  const { data: expiredRows, error } = await query;
  if (error) {
    throw new Error(error.message);
  }

  const rows = expiredRows ?? [];
  if (rows.length === 0) {
    return { removedFiles: 0, clearedRows: 0 };
  }

  // Pastikan path yang dihapus HANYA berada di subfolder /segments/ (DILARANG menyentuh /finals/)
  const candidatePaths = Array.from(
    new Set(
      rows
        .map((r) => r.segment_audio_path)
        .filter((p): p is string => Boolean(p && p.includes('/segments/')))
    )
  );

  // Cek jangan sampai menghapus file cache yang masih aktif dipakai segmen lain yang belum expired
  let pathsToDelete = candidatePaths;
  if (candidatePaths.length > 0) {
    const { data: stillActive } = await admin
      .from('project_segments')
      .select('segment_audio_path')
      .in('segment_audio_path', candidatePaths)
      .gte('cache_expires_at', nowIso);

    const activeSet = new Set(
      (stillActive ?? []).map((r) => r.segment_audio_path).filter(Boolean)
    );
    pathsToDelete = candidatePaths.filter((p) => !activeSet.has(p));
  }

  let removedFiles = 0;
  if (pathsToDelete.length > 0) {
    const { error: removeErr } = await admin.storage
      .from('audio-files')
      .remove(pathsToDelete);
    if (!removeErr) {
      removedFiles = pathsToDelete.length;
    }
  }

  const rowIds = rows.map((r) => r.id);
  const { error: updateErr } = await admin
    .from('project_segments')
    .update({ segment_audio_path: null, cache_expires_at: null })
    .in('id', rowIds);

  if (updateErr) {
    throw new Error(updateErr.message);
  }

  return {
    removedFiles,
    clearedRows: rowIds.length,
  };
}

/**
 * GET /api/cron/cleanup-segments — Dipanggil otomatis oleh Vercel Cron harian (Authorization: Bearer CRON_SECRET)
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized Cron Request' }, { status: 401 });
  }

  try {
    const result = await cleanupExpiredSegments({});
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membersihkan cache segmen.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/cron/cleanup-segments — Dipanggil manual oleh pengguna login di halaman Pengaturan
 */
export async function POST() {
  const { user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const result = await cleanupExpiredSegments({ userId: user.id });
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membersihkan cache segmen.' },
      { status: 500 }
    );
  }
}
