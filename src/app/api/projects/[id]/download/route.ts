import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';

export const runtime = 'nodejs';

function sanitizeFilename(rawTitle: string): string {
  const cleaned = rawTitle
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'voxstudio-audio';
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) {
    return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;

  const { data: project, error } = await supabase
    .from('projects')
    .select('id, title, final_audio_path')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!project || !project.final_audio_path) {
    return NextResponse.json({ error: 'File audio tidak ditemukan.' }, { status: 404 });
  }

  const { data: fileBlob, error: dlErr } = await supabase.storage
    .from('audio-files')
    .download(project.final_audio_path);

  if (dlErr || !fileBlob) {
    return NextResponse.json(
      { error: dlErr?.message || 'Gagal mengunduh file audio dari Storage.' },
      { status: 500 }
    );
  }

  const arrayBuffer = await fileBlob.arrayBuffer();
  const safeBaseName = sanitizeFilename(project.title);
  const asciiFallback = safeBaseName.replace(/[^\x20-\x7E]/g, '').trim() || 'voxstudio-audio';
  const encodedUtf8 = encodeURIComponent(`${safeBaseName}.mp3`);

  return new Response(arrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(arrayBuffer.byteLength),
      'Content-Disposition': `attachment; filename="${asciiFallback}.mp3"; filename*=UTF-8''${encodedUtf8}`,
      'Cache-Control': 'private, no-store',
    },
  });
}
