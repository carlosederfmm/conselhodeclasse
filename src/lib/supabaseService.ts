import { supabase } from './supabase';
import { Turma, Aluno } from './data';

export type ReuniaoPayload = {
  turma_id: string;
  turma_nome: string;
  professores_presentes: string[];
  itens_aprovados_turma: number[];
  resultados_individuais: Record<string, number[]>;
};

const chunkArray = <T>(arr: T[], size: number): T[][] => 
  Array.from({ length: Math.ceil(arr.length / size) }, (v, i) => arr.slice(i * size, i * size + size));

async function fetchAllPages(queryBuilder: any) {
  let results: any[] = [];
  let from = 0;
  const step = 1000;
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await queryBuilder.range(from, from + step - 1);
    if (error) {
      console.error(error);
      break;
    }
    if (data && data.length > 0) {
      results = [...results, ...data];
      from += step;
      if (data.length < step) hasMore = false;
    } else {
      hasMore = false;
    }
  }
  return results;
}

export async function fetchTurmasEAlunos(): Promise<Turma[]> {
  const { data: turmasData, error: errTurmas } = await supabase
    .from('turmas')
    .select('*')
    .ilike('nivel', '%EMT%')
    .order('nome');

  if (errTurmas || !turmasData || turmasData.length === 0) {
    console.error("Erro ao buscar turmas EF:", errTurmas);
    return [];
  }

  const efTurmasIds = turmasData.map(t => t.id);

  // 2. Trazer matrículas usando chunks
  let allMat: any[] = [];
  const tChunks = chunkArray(efTurmasIds, 40);
  for (const c of tChunks) {
    const query = supabase
      .from('matriculas')
      .select('id, ra_aluno, id_turma, alunos!inner(*, notas_alunos(*), sancoes_disciplinares(*))')
      .in('id_turma', c)
      .eq('alunos.status', 'Cursando');
    
    const mats = await fetchAllPages(query);
    allMat = [...allMat, ...mats];
  }

  // 3. Trazer notas (notas_fundamental)
  let allNotas: any[] = [];
  const mIds = allMat.map(m => m.id);
  const mChunks = chunkArray(mIds, 100);
  for (const c of mChunks) {
    const query = supabase.from('notas_fundamental').select('*').in('id_matricula', c);
    const nts = await fetchAllPages(query);
    allNotas = [...allNotas, ...nts];
  }

  // Map of notes per ra_aluno
  const notasPorRa: Record<string, any[]> = {};
  for (const n of allNotas) {
    const mat = allMat.find(m => String(m.id) === String(n.id_matricula));
    if (mat) {
      const ra = mat.ra_aluno;
      if (ra) {
        if (!notasPorRa[ra]) notasPorRa[ra] = [];
        notasPorRa[ra].push(n);
      }
    }
  }

  const turmasList: Turma[] = turmasData.map((t: any) => {
    // Find matriculas of this turma
    const matriculasTurma = allMat.filter((m: any) => m.id_turma === t.id);

    const parsedAlunos: Aluno[] = matriculasTurma.map((m: any) => {
      const a = m.alunos || {};
      const ra = m.ra_aluno || a.ra;
      // Possible fields for photo:
      let photoUrl = a.foto || a.url_foto || a.link_foto || a.foto_url || a.imagem || a.image;
      
      if (photoUrl) {
        const idMatch = photoUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || photoUrl.match(/id=([a-zA-Z0-9_-]+)/);
        if (idMatch) {
          photoUrl = `https://lh3.googleusercontent.com/d/${idMatch[1] || idMatch[2]}`;
        }
      }

      if (!photoUrl) {
        photoUrl = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(a.nome_completo || ra || 'Sem Nome')}`;
      }

      let notasFormatadas: typeof parsedAlunos[0]['notas'] = [];
      
      // Fallback para a.notas_alunos:
      if (a.notas_alunos && Array.isArray(a.notas_alunos)) {
        notasFormatadas = a.notas_alunos.map((n: any) => {
          let val = n.nota_final || n.nota || n.media || 0;
          if (typeof val === 'string') {
            val = parseFloat(val.replace(',', '.')) || 0;
          }
          return {
            disciplina: n.disciplina || n.materia || n.componente_curricular || 'Desconhecida',
            nota: val
          };
        });
      }

      // Adiciona as notas vindas das tabelas novas (notas_basica, etc)
      const studentNotes = notasPorRa[ra] || [];
      const novasNotas = studentNotes
        .map((n: any) => {
          let media = 0;
          let outP1: number | null = null;
          let outP2: number | null = null;
          
          const parseNota = (val: any) => {
            if (val === undefined || val === null) return null;
            const str = String(val).trim().replace(',', '.');
            if (str === "") return null;
            return parseFloat(str);
          };

          const p1Val = parseNota(n.p1);
          const p2Val = parseNota(n.p2);
          outP1 = p1Val;
          outP2 = p2Val;

          if (n.nt !== undefined && n.nt !== null && String(n.nt).trim() !== "") {
            media = parseNota(n.nt) || 0;
          } else if (n.nb !== undefined && n.nb !== null && String(n.nb).trim() !== "") {
            media = parseNota(n.nb) || 0;
          } else if (n.ns !== undefined && n.ns !== null && String(n.ns).trim() !== "") {
            media = parseNota(n.ns) || 0;
          } else {
            const rawMedia = ((p1Val ?? 0) + (p2Val ?? 0)) / 2;
            const stabilizedMedia = parseFloat(rawMedia.toFixed(2));
            media = Math.round(stabilizedMedia * 10) / 10;
          }
          
          if (isNaN(media)) media = 0;
          if (media >= 5.95 && media < 6.0) media = 6.0;

          const nNome = n.sigla_disciplina || n.disciplina || n.materia || 'Outra';
          return {
            disciplina: nNome,
            nota: media.toFixed(1),
            p1: outP1,
            p2: outP2
          };
        });

      // Merge and remove duplicates prioritizing the ones with valid notes
      novasNotas.forEach((nn: any) => {
        const existIdx = notasFormatadas.findIndex((nf: any) => nf.disciplina === nn.disciplina);
        if (existIdx === -1) {
          notasFormatadas.push(nn);
        } else {
          // Sobrescreve
          notasFormatadas[existIdx].nota = nn.nota;
        }
      });

      let sancoesFormatadas: typeof parsedAlunos[0]['sancoes'] = [];
      if (a.sancoes_disciplinares && Array.isArray(a.sancoes_disciplinares)) {
        sancoesFormatadas = a.sancoes_disciplinares.map((s: any) => ({
          data_sancao: s.data_sancao || '',
          nivel: s.nivel || 1,
          infracao: s.infracao || '',
          observacao: s.observacao || ''
        }));
      }

      return {
        id: ra,
        nome: a.nome_completo || 'Sem Nome',
        img: photoUrl,
        notas: notasFormatadas,
        sancoes: sancoesFormatadas,
        laudo: a.laudo || null
      };
    });

    parsedAlunos.sort((a, b) => a.nome.localeCompare(b.nome));

    const alunosEmRecuperacao = parsedAlunos.filter((a) => {
      if (!a.notas || a.notas.length === 0) return false; // Nao passou/Nao tem nota = Nao exibe no conselho
      return a.notas.some((n: any) => Number(n.nota) < 6.0);
    });

    return {
      id: t.id,
      nome: t.nome,
      curso: t.area_tecnica || 'Formação Geral',
      alunos: alunosEmRecuperacao
    };
  });

  return turmasList;
}

/**
 * Saves the council meeting results into the database.
 * This function is documented for easy integration with a real Backend like Supabase.
 */
export async function salvarReuniaoDb(payload: ReuniaoPayload): Promise<boolean> {
  console.log("Saving payload to DB...", payload);

  try {
    const { data: reuniao, error: reuniaoError } = await supabase
      .from('conselho_reunioes')
      .insert({
        id_turma: payload.turma_id,
        professores_presentes: payload.professores_presentes,
        itens_aprovados_turma: payload.itens_aprovados_turma
      })
      .select('id')
      .single();

    if (reuniaoError || !reuniao) {
      console.error(reuniaoError);
      throw reuniaoError || new Error("Não foi possível criar a reunião.");
    }
    
    // Insert per-student results
    const alunosIds = Object.keys(payload.resultados_individuais);
    if (alunosIds.length > 0) {
      const alunosResultados = alunosIds.map((ra) => ({
        id_reuniao: reuniao.id,
        ra_aluno: ra,
        itens_aprovados_aluno: payload.resultados_individuais[ra]
      }));

      const { error: alunosError } = await supabase
        .from('conselho_resultados_alunos')
        .insert(alunosResultados);

      if (alunosError) {
        console.error(alunosError);
        throw alunosError;
      }
    }

    return true;
  } catch (err) {
    console.error("Erro ao salvar no banco:", err);
    return false;
  }
}
