import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { projectPatchSchema } from '@/lib/validation/schemas';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;

  const { data: project, error } = await supabase
    .from('projects')
    .select('*, series:series_id(id, name)')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!project) return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });

  const { data: segments } = await supabase
    .from('project_segments')
    .select('*')
    .eq('project_id', id)
    .eq('user_id', user.id)
    .order('order_index', { ascending: true });

  let signedAudioUrl: string | null = null;
  if (project.final_audio_path) {
    const { data: signed } = await supabase.storage
      .from('audio-files')
      .createSignedUrl(project.final_audio_path, 3600);
    signedAudioUrl = signed?.signedUrl ?? null;
  }

  return NextResponse.json({
    project: {
      ...project,
      signed_audio_url: signedAudioUrl,
      segments: segments ?? [],
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const parsed = projectPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Pembaruan proyek tidak valid.' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('projects')
    .update(parsed.data)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*, series:series_id(id, name)')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ project: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;

  const { data: project } = await supabase
    .from('projects')
    .select('id, is_pinned, final_audio_path')
    .eq('id', id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!project) {
    return NextResponse.json({ error: 'Proyek tidak ditemukan.' }, { status: 404 });
  }

  if (project.is_pinned) {
    return NextResponse.json(
      { error: 'Proyek ini sedang di-Pin (dikunci). Lepas Pin terlebih dahulu sebelum menghapus.' },
      { status: 400 }
    );
  }

  if (project.final_audio_path) {
    await supabase.storage.from('audio-files').remove([project.final_audio_path]);
  }

  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
