import { useState, useMemo, useEffect } from 'react';
import { useSync, SyncMessage } from '../lib/useSync';
import { mockTurmas, listaItens, Item, Turma } from '../lib/data';
import { Users, AlertCircle, CheckCircle2, ChevronRight, XCircle, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { Link } from 'react-router-dom';
import { salvarReuniaoDb, fetchTurmasEAlunos } from '../lib/supabaseService';

type Phase = 
  | 'SELECAO' 
  | 'LOBBY' 
  | 'DIF_TURMA' 
  | 'VALID_DIF' 
  | 'INT_TURMA' 
  | 'VALID_INT' 
  | 'INDIVIDUAL'
  | 'VALID_INDIVIDUAL';

export default function Coordinator() {
  const { emit, lastMessage } = useSync();
  const [phase, setPhase] = useState<Phase>('SELECAO');
  const [activeTurmaId, setActiveTurmaId] = useState<string | null>(null);
  const [professors, setProfessors] = useState<string[]>([]);
  const [votes, setVotes] = useState<Record<string, number[]>>({});
  const [finishedProfessors, setFinishedProfessors] = useState<Set<string>>(new Set());
  const [vetoedLocally, setVetoedLocally] = useState<Set<number>>(new Set());
  const [studentIndex, setStudentIndex] = useState(0);

  const [classApprovedItems, setClassApprovedItems] = useState<number[]>([]);
  const [studentResults, setStudentResults] = useState<Record<string, number[]>>({});
  const [isSaving, setIsSaving] = useState(false);
  
  const [realTurmas, setRealTurmas] = useState<Turma[]>([]);
  const [isLoadingTurmas, setIsLoadingTurmas] = useState(true);

  useEffect(() => {
    async function loadData() {
      setIsLoadingTurmas(true);
      const data = await fetchTurmasEAlunos();
      if (data && data.length > 0) {
        const efTurmas = data.filter(t => t.nome && t.nome.includes('EF'));
        setRealTurmas(efTurmas);
      } else {
        // Fallback para mock se o supabase não retornar nada
        setRealTurmas(mockTurmas);
      }
      setIsLoadingTurmas(false);
    }
    loadData();
  }, []);

  const [enlargedPhoto, setEnlargedPhoto] = useState<string | null>(null);

  const activeTurma = realTurmas.find(t => t.id === activeTurmaId);

  // Sync Handling
  useEffect(() => {
    if (!lastMessage) return;
    const msg = lastMessage;

    if (msg.type === 'PROF_JOIN') {
      setProfessors(prev => {
        if (!prev.includes(msg.nome)) return [...prev, msg.nome];
        return prev;
      });
    } else if (msg.type === 'PROF_VOTES_UPDATE') {
      setVotes(prev => ({ ...prev, [msg.nome]: msg.votos }));
    } else if (msg.type === 'PROF_FINISHED') {
      setFinishedProfessors(prev => {
        const next = new Set(prev);
        next.add(msg.nome);
        return next;
      });
    }
  }, [lastMessage]);

  // Derived state
  const totalVotesPerItem = useMemo(() => {
    const counts: Record<number, number> = {};
    Object.values(votes).forEach((arr: number[]) => {
      arr.forEach(id => {
        counts[id] = (counts[id] || 0) + 1;
      });
    });
    return counts;
  }, [votes]);

  const numProfs = Math.max(professors.length, 1);

  // Auto-advance if everyone finishes
  useEffect(() => {
    if (professors.length > 0 && finishedProfessors.size >= professors.length) {
      if (phase === 'DIF_TURMA') handleLockPhase();
      else if (phase === 'INT_TURMA') handleLockPhase();
      else if (phase === 'INDIVIDUAL') handleLockPhase();
    }
  }, [finishedProfessors.size, professors.length, phase]);

  const handleStartTurma = (id: string) => {
    setActiveTurmaId(id);
    const t = realTurmas.find(x => x.id === id);
    if (t) emit({ type: 'SALA_ABERTA', turma: t.nome });
    setPhase('LOBBY');
  };

  const resetRound = () => {
    setVotes({});
    setFinishedProfessors(new Set());
    setVetoedLocally(new Set());
  };

  const currentItems = useMemo(() => {
    if (phase === 'DIF_TURMA' || phase === 'VALID_DIF') return listaItens.filter(i => i.tipo === 'Dificuldades');
    if (phase === 'INT_TURMA' || phase === 'VALID_INT') return listaItens.filter(i => i.tipo === 'Intervenções');
    return listaItens; // Individual shows all
  }, [phase]);

  const computeNextClassApproved = () => {
    const newlyApproved = getComputedApprovedIds(currentItems);
    // Merge with previous class items (DIF + INT)
    const merged = new Set([...classApprovedItems, ...newlyApproved]);
    // Remove any that were currently shown but vetoed/not approved
    currentItems.forEach(i => {
      if (!newlyApproved.includes(i.idGlob)) {
        merged.delete(i.idGlob);
      }
    });
    return Array.from(merged);
  };

  const handleNextPhase = () => {
    if (phase === 'LOBBY') {
      setClassApprovedItems([]);
      setStudentResults({});
      setPhase('DIF_TURMA');
      resetRound();
      const itens = listaItens.filter(i => i.tipo === 'Dificuldades');
      emit({ type: 'ABRIR_FASE', titulo: 'Dificuldades da Turma', itens });
    } else if (phase === 'VALID_DIF') {
      const nextApproved = computeNextClassApproved();
      setClassApprovedItems(nextApproved);
      setPhase('INT_TURMA');
      resetRound();
      const itens = listaItens.filter(i => i.tipo === 'Intervenções');
      emit({ type: 'ABRIR_FASE', titulo: 'Intervenções da Turma', itens });
    } else if (phase === 'VALID_INT') {
      const nextApproved = computeNextClassApproved();
      setClassApprovedItems(nextApproved);
      if (activeTurma && activeTurma.alunos.length > 0) {
        setPhase('INDIVIDUAL');
        setStudentIndex(0);
        startStudent(0, nextApproved);
      } else {
        salvarReuniao(); // Finalizar reuniao, pois não há alunos
      }
    } else if (phase === 'VALID_INDIVIDUAL') {
      const finalStudentId = activeTurma!.alunos[studentIndex]?.id || '';
      const finalStudentApproved = getComputedApprovedIds(currentItems);

      if (finalStudentId) {
        setStudentResults(prev => ({
          ...prev,
          [finalStudentId]: finalStudentApproved
        }));
      }

      if (activeTurma && studentIndex < activeTurma.alunos.length - 1) {
        const nextIdx = studentIndex + 1;
        setStudentIndex(nextIdx);
        setPhase('INDIVIDUAL');
        startStudent(nextIdx, classApprovedItems);
      } else {
        salvarReuniao(finalStudentId || undefined, finalStudentApproved);
      }
    }
  };

  const startStudent = (idx: number, herdados: number[]) => {
    if(!activeTurma) return;
    resetRound();
    const aluno = activeTurma.alunos[idx];
    emit({ 
      type: 'ABRIR_ALUNO', 
      nome: aluno.nome, 
      itens: listaItens, 
      herdados,
      img: aluno.img,
      notas: aluno.notas,
      sancoes: aluno.sancoes,
      laudo: aluno.laudo
    });
  };

  const getComputedApprovedIds = (forItems: typeof currentItems) => {
    const computedIds: number[] = [];
    forItems.forEach(i => {
      const v = totalVotesPerItem[i.idx] || 0;
      const isBaseApproved = v > numProfs / 2;
      const isVetoed = vetoedLocally.has(i.idx);
      const actuallyApproved = isVetoed ? !isBaseApproved : isBaseApproved;
      if (actuallyApproved) computedIds.push(i.idGlob);
    });
    return computedIds;
  };

  const salvarReuniao = async (lastStudentId?: string, lastStudentApproved?: number[]) => {
    if (!activeTurma) return;
    setIsSaving(true);

    const finalResults = { ...studentResults };
    if (lastStudentId !== undefined && lastStudentApproved !== undefined) {
      finalResults[lastStudentId] = lastStudentApproved;
    }

    // Constrói o payload para o Supabase conforme requisito
    const payload = {
      turma_id: activeTurma.id,
      turma_nome: activeTurma.nome,
      professores_presentes: professors,
      itens_aprovados_turma: classApprovedItems,
      resultados_individuais: finalResults
    };

    console.log("=== ENVIANDO PARA O BANCO DE DADOS (SUPABASE) ===");
    console.log(JSON.stringify(payload, null, 2));

    const success = await salvarReuniaoDb(payload);
    setIsSaving(false);
    if (success) {
      alert(`Conselho da turma ${activeTurma.nome} finalizado e salvo com sucesso! Confira o console para detalhes do payload.`);
      window.location.reload();
    } else {
      alert("Houve um erro ao tentar salvar a reunião. Verifique o console.");
    }
  };

  const handleLockPhase = () => {
    emit({ type: 'BLOQUEAR' });
    if (phase === 'DIF_TURMA') setPhase('VALID_DIF');
    else if (phase === 'INT_TURMA') setPhase('VALID_INT');
    else if (phase === 'INDIVIDUAL') setPhase('VALID_INDIVIDUAL');
  };

  const toggleVeto = (idx: number) => {
    setVetoedLocally(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const [sancoesModal, setSancoesModal] = useState<import('../lib/data').Sancao[] | null>(null);
  const [laudoModal, setLaudoModal] = useState<string | null>(null);

  const renderItemsList = (itemsToRender: typeof currentItems) => {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {itemsToRender.map(item => {
          const v = totalVotesPerItem[item.idx] || 0;
          const pct = professors.length ? (v / professors.length) * 100 : 0;
          const isApproved = pct > 50;
          
          return (
            <div key={item.idx} className={cn(
              "bg-white p-6 rounded-2xl border-2 shadow-sm flex flex-col justify-between transition-all h-full",
              isApproved ? "border-fmm-green bg-[#f4faeb]" : "border-slate-200"
            )}>
              <div className="flex flex-col mb-4">
                <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-2">ITEM {item.num}</span>
                <span className="font-bold text-lg text-slate-800 leading-snug">{item.texto}</span>
                {item.subtext && <span className="text-xs text-slate-500 mt-2">{item.subtext}</span>}
              </div>
              <div className="mt-auto">
                <div className="flex justify-between items-center mb-2">
                  <span className={cn("text-xl font-black", isApproved ? "text-fmm-green" : "text-fmm-blue-dark")}>{pct.toFixed(0)}%</span>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">{v} / {professors.length} Votos</span>
                </div>
                <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                  <div 
                    className={cn("h-full transition-all duration-500", isApproved ? "bg-fmm-green" : "bg-fmm-blue-light")} 
                    style={{ width: `${pct}%` }} 
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const renderStudentSlide = () => {
    if (!activeTurma || !activeTurma.alunos[studentIndex]) return null;
    const aluno = activeTurma.alunos[studentIndex];
    return (
      <div className="flex flex-col xl:flex-row gap-8 items-stretch justify-center w-full max-w-7xl mx-auto mb-8">
        {/* Left Col: Student Info */}
        <div className="bg-white p-8 rounded-3xl border-2 border-slate-100 shadow-xl flex-1 flex flex-col items-center text-center relative overflow-hidden">
          {aluno.laudo && (
            <div className="absolute top-0 left-0 right-0 bg-purple-600 text-white text-[10px] font-black uppercase tracking-widest py-1 flex items-center justify-center gap-2 shadow-sm">
              <span className="animate-pulse">⚠️ Aluno Neurodivergente</span>
            </div>
          )}
          
          <img 
            src={aluno.img} 
            alt="Aluno" 
            className="w-48 h-48 rounded-full shadow-lg object-cover cursor-pointer hover:scale-105 transition-transform mt-4 border-4 border-fmm-blue-light" 
            onClick={() => {
              if (aluno.img) setEnlargedPhoto(aluno.img);
            }}
          />
          <h3 className="text-4xl font-black text-slate-800 uppercase mt-6 leading-tight">{aluno.nome}</h3>
          
          <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
            <button 
              onClick={() => setSancoesModal(aluno.sancoes || [])} 
              className="bg-fmm-blue-light hover:bg-fmm-blue-dark text-white px-6 py-3 rounded-2xl text-sm font-black shadow-md transition-colors uppercase tracking-wider flex items-center gap-2"
            >
              Sanções ({aluno.sancoes?.length || 0})
            </button>
            
            {aluno.laudo && (
              <button 
                onClick={() => setLaudoModal(aluno.laudo || null)}
                className="bg-purple-100 hover:bg-purple-200 text-purple-700 border-2 border-purple-200 px-6 py-3 rounded-2xl text-sm font-black shadow-md transition-colors uppercase tracking-wider flex items-center gap-2"
              >
                Ler Laudo
              </button>
            )}
          </div>
        </div>

        {/* Right Col: Grades */}
        <div className="bg-[#f0f4f8] p-8 rounded-3xl border-2 border-slate-200 shadow-inner flex-[1.5] flex flex-col">
          <h4 className="text-xl font-black text-fmm-blue-dark uppercase tracking-widest mb-6 flex items-center gap-2 border-b-2 border-slate-300 pb-4">
            Painel de Notas <span>({aluno.notas?.length || 0})</span>
          </h4>
          
          {!aluno.notas || aluno.notas.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-slate-400 font-bold uppercase tracking-widest flex-col gap-4">
              <span className="text-6xl opacity-30">📭</span>
              Nenhuma nota registrada
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 auto-rows-max overflow-y-auto custom-scrollbar pr-2 pb-2">
              {aluno.notas.map((n, i) => {
                const isFailing = Number(n.nota) < 6;
                return (
                  <div key={i} className={cn(
                    "flex flex-col items-center justify-center p-4 rounded-2xl shadow-sm border-2 transition-transform hover:scale-[1.02]",
                    isFailing ? "bg-rose-50 border-danger" : "bg-white border-slate-200"
                  )}>
                    <span className={cn(
                      "text-[10px] uppercase font-black tracking-widest text-center h-8 leading-tight line-clamp-2",
                      isFailing ? "text-danger" : "text-slate-500"
                    )}>
                      {n.disciplina}
                    </span>
                    <span className={cn(
                      "text-3xl font-black mt-2",
                      isFailing ? "text-rose-600" : "text-slate-800"
                    )}>
                      {n.nota}
                    </span>
                    {(n.p1 !== undefined || n.p2 !== undefined) && (
                      <div className="flex gap-2 mt-2 text-xs font-bold text-slate-400">
                        {n.p1 !== undefined && n.p1 !== null && <span>P1: {n.p1}</span>}
                        {n.p2 !== undefined && n.p2 !== null && <span>P2: {n.p2}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderLiveVoting = (title: string, context?: string) => {
    const isIndiv = phase === 'INDIVIDUAL';
    return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col flex-1 bg-slate-50 min-h-0">
      <div className="bg-white p-6 md:p-8 text-center border-b border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.02)] z-10">
        <h2 className="text-3xl font-black text-fmm-blue-dark tracking-tight">{title}</h2>
        {context && <div className="text-xl font-bold text-fmm-blue-light mt-2">{context}</div>}
        
        <div className={cn(
          "inline-flex items-center gap-2 mt-6 px-6 py-2 rounded-full font-bold text-white transition-colors uppercase tracking-widest text-sm shadow-sm",
          finishedProfessors.size >= professors.length && professors.length > 0 ? "bg-fmm-green" : "bg-fmm-blue-dark"
        )}>
           Professores Concluíram: {finishedProfessors.size} / {professors.length}
        </div>
      </div>
      
      <div className="flex-1 p-6 md:p-8 w-full">
        {isIndiv ? (
          <div className="max-w-7xl mx-auto flex flex-col gap-8">
            {renderStudentSlide()}
            <div className="bg-white p-8 rounded-3xl border-2 border-slate-100 shadow-xl w-full">
              <h3 className="text-2xl font-black text-slate-800 uppercase tracking-tight mb-8 text-center border-b-2 border-slate-100 pb-4">
                Votação em Tempo Real
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 xl:gap-12 w-full">
                <div>
                  <h4 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-fmm-blue-light animate-pulse"></span> Dificuldades Identificadas
                  </h4>
                  <div className="space-y-4">
                    {renderItemsListCompact(currentItems.filter(i => i.tipo === 'Dificuldades'))}
                  </div>
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-fmm-green animate-pulse"></span> Intervenções Propostas
                  </h4>
                  <div className="space-y-4">
                    {renderItemsListCompact(currentItems.filter(i => i.tipo === 'Intervenções'))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-5xl mx-auto space-y-4">
            {renderItemsList(currentItems)}
          </div>
        )}
      </div>

      <div className="bg-white p-6 mt-6 shadow-[0_-4px_10px_rgba(0,0,0,0.05)] flex justify-center z-20 border-t border-slate-200">
        <button 
          onClick={handleLockPhase}
          className="flex items-center gap-2 px-8 py-4 bg-fmm-blue-dark hover:bg-fmm-blue text-white font-black uppercase tracking-widest text-sm rounded-xl transition-all hover:scale-105 shadow-md"
        >
          Encerrar e Validar Resultados <ChevronRight />
        </button>
      </div>
    </motion.div>
  )};

  const renderItemsListCompact = (itemsToRender: typeof currentItems) => {
    return itemsToRender.map(item => {
      const v = totalVotesPerItem[item.idx] || 0;
      const pct = professors.length ? (v / professors.length) * 100 : 0;
      const isApproved = pct > 50;
      
      return (
        <div key={item.idx} className="bg-slate-50 p-4 rounded-2xl flex items-center gap-4 relative overflow-hidden group">
          <div 
            className={cn("absolute top-0 bottom-0 left-0 opacity-10 transition-all duration-700", isApproved ? "bg-fmm-green" : "bg-fmm-blue-light")} 
            style={{ width: `${pct}%` }} 
          />
          <div className="w-12 h-12 bg-white rounded-xl shadow-sm flex items-center justify-center font-black text-slate-400 shrink-0 z-10">
            {item.num}
          </div>
          <div className="flex flex-col flex-1 z-10 min-w-0">
            <span className="font-bold text-sm text-slate-800 leading-tight block truncate" title={item.texto}>{item.texto}</span>
          </div>
          <div className="flex flex-col items-end shrink-0 z-10 pl-2">
            <span className={cn("text-lg font-black leading-none", isApproved ? "text-fmm-green" : "text-slate-600")}>{pct.toFixed(0)}%</span>
            <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider mix-blend-multiply">{v}/{professors.length} votos</span>
          </div>
        </div>
      );
    });
  };

  const renderValidationItems = (itemsToRender: typeof currentItems) => {
    return itemsToRender.map(i => {
      const v = totalVotesPerItem[i.idx] || 0;
      const isBaseApproved = v > numProfs / 2;
      const isVetoedLocally = vetoedLocally.has(i.idx);
      const actuallyApproved = isVetoedLocally ? !isBaseApproved : isBaseApproved;

      return (
        <div 
          key={i.idx} 
          className={cn(
            "flex flex-col p-6 rounded-2xl border border-slate-200 shadow-sm bg-white transition-colors h-full",
            actuallyApproved ? "border-l-4 border-l-fmm-green" : "border-l-4 border-l-danger opacity-80"
          )}
        >
          <div className="flex justify-between items-center mb-3 text-xs font-black text-slate-500 tracking-wider">
            <span>ITEM {i.num}</span>
            <span className="bg-slate-200 text-slate-700 px-2 py-1 rounded-md">{v} VOTOS</span>
          </div>
          <div className="flex-1 text-base font-bold text-slate-800 mb-4">{i.texto}</div>
          <button 
            onClick={() => toggleVeto(i.idx)}
            className={cn(
              "w-full py-2.5 rounded-lg font-black tracking-wide flex items-center justify-center gap-2 transition-colors",
              actuallyApproved ? "bg-danger text-white hover:bg-danger/90" : "bg-fmm-green text-white hover:bg-fmm-green/90"
            )}
          >
            {actuallyApproved ? <><XCircle size={18}/> VETAR</> : <><CheckCircle2 size={18}/> APROVAR</>}
          </button>
        </div>
      );
    });
  };

  const renderValidation = (title: string, btnText: string) => (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex flex-col h-full">
      <div className="bg-white p-6 md:p-8 text-center border-b border-slate-200">
        <h2 className="text-3xl font-black text-fmm-blue-dark">{title}</h2>
        <p className="text-slate-500 font-medium mt-2">Analise os itens votados. Você tem poder de veto final.</p>
      </div>
      
      <div className="flex flex-col lg:flex-row flex-1 bg-slate-50">
        {(phase === 'VALID_INDIVIDUAL') && activeTurma && (
          <div className="w-full lg:w-80 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
            <div className="p-4 bg-fmm-blue-dark text-white font-black text-sm tracking-wider">
              FILA DE ALUNOS
            </div>
            <div className="p-3 space-y-2">
              {activeTurma.alunos.map((a, i) => (
                <div 
                  key={a.id} 
                  className={cn(
                    "flex items-center gap-3 p-3 rounded-lg border transition-all cursor-default",
                    i === studentIndex ? "border-fmm-green bg-[#f4faeb] border-l-4" : 
                    i < studentIndex ? "border-slate-200 bg-slate-50 opacity-60" : "border-slate-100 bg-white"
                  )}
                >
                  <img 
                    src={a.img} 
                    alt={a.nome} 
                    className="w-10 h-10 rounded-full shadow-sm cursor-pointer hover:opacity-80 transition-opacity"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (a.img) setEnlargedPhoto(a.img);
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-sm text-slate-800 truncate">{a.nome}</h4>
                    <p className="text-xs text-danger font-bold truncate">{a.recuperacoes}</p>
                  </div>
                  {i < studentIndex && <CheckCircle2 className="text-fmm-green w-5 h-5" />}
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="flex-1 p-6 md:p-8">
          {phase === 'VALID_INDIVIDUAL' ? (
            <div className="space-y-8">
              {renderStudentSlide()}
              <div>
                <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2">Dificuldades Identificadas</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 auto-rows-max">
                  {renderValidationItems(currentItems.filter(i => i.tipo === 'Dificuldades'))}
                </div>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4 border-b border-slate-200 pb-2">Intervenções Propostas</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 auto-rows-max">
                  {renderValidationItems(currentItems.filter(i => i.tipo === 'Intervenções'))}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 auto-rows-max">
              {renderValidationItems(currentItems)}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white p-6 border-t border-slate-200 flex justify-center mt-6">
        <button 
          onClick={handleNextPhase}
          disabled={isSaving}
          className="flex items-center gap-2 px-8 py-4 bg-fmm-green hover:bg-lime-600 text-white font-bold rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-md hover:scale-105"
        >
          {isSaving ? "Salvando..." : btnText} <ChevronRight />
        </button>
      </div>
    </motion.div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 overflow-y-auto">
      <header className="bg-white px-8 py-5 flex items-center justify-between shadow-sm border-b border-slate-200 shrink-0 z-50">
        <div className="flex items-center gap-6">
          <Link to="/" className="hover:opacity-80 transition-opacity">
            <h1 className="text-2xl font-bold tracking-tight text-fmm-blue-dark border-r border-slate-200 pr-6">Conselho FMM</h1>
          </Link>
          <span className="font-semibold text-sm text-slate-500 uppercase tracking-wider hidden md:inline">PAINEL DO COORDENADOR</span>
          {activeTurma && (
            <div className="bg-fmm-blue-light/10 text-fmm-blue-light px-4 py-1.5 rounded-lg font-bold text-sm tracking-wider">
              {activeTurma.nome}
            </div>
          )}
        </div>
        <div className="flex bg-slate-100 p-1 rounded-xl shadow-inner text-sm font-semibold text-slate-600">
          <div className="px-5 py-2 flex items-center gap-2">
            <div className="flex h-3 w-3 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-fmm-lime opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-fmm-green"></span>
            </div>
            <span>{professors.length} Professores</span>
          </div>
        </div>
      </header>

      <main className="flex-1 relative flex flex-col min-h-0">
        {phase === 'SELECAO' && (
          <div className="p-8 lg:p-12 max-w-7xl mx-auto w-full h-full flex flex-col">
            <header className="flex justify-between items-end mb-8">
              <div>
                <h2 className="text-3xl font-bold tracking-tight text-slate-800">Escolha a Turma para Iniciar</h2>
                <p className="text-slate-500 font-medium mt-1">Selecione uma turma para abrir a sala do conselho.</p>
              </div>
            </header>
            
            {isLoadingTurmas ? (
              <div className="flex-1 flex flex-col items-center justify-center">
                <Loader2 size={48} className="animate-spin text-fmm-blue-light mb-4" />
                <p className="text-slate-500 font-medium">Sincronizando com Supabase...</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto min-h-0 pb-12 pr-4 -mr-4 custom-scrollbar">
                <div className="grid grid-cols-12 auto-rows-max gap-5">
                  {realTurmas.map((t, index) => (
                    <button 
                      key={t.id}
                    onClick={() => handleStartTurma(t.id)}
                    className={cn(
                      "col-span-12 md:col-span-6 lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-8 flex flex-col justify-between shadow-sm text-left transition-all hover:-translate-y-1 hover:shadow-md group",
                      index % 3 === 0 ? "hover:border-fmm-blue-dark" : index % 3 === 1 ? "hover:border-fmm-blue-light" : "hover:border-fmm-green"
                    )}
                  >
                  <div>
                    <h3 className={cn(
                      "text-2xl font-bold text-slate-800 mb-2 transition-colors",
                      index % 3 === 0 ? "group-hover:text-fmm-blue-dark" : index % 3 === 1 ? "group-hover:text-fmm-blue-light" : "group-hover:text-fmm-green"
                    )}>{t.nome}</h3>
                    <p className="text-slate-500 font-medium mb-8">{t.curso}</p>
                  </div>
                  <div className="flex justify-between items-center w-full">
                    <span className="text-sm font-semibold text-slate-400">{t.alunos.length} Alunos</span>
                    <div className={cn(
                      "p-2 rounded-lg transition-colors border",
                      index % 3 === 0 ? "bg-slate-50 text-fmm-blue-dark border-transparent group-hover:border-fmm-blue-dark/20 group-hover:bg-fmm-blue-dark/5" : 
                      index % 3 === 1 ? "bg-slate-50 text-fmm-blue-light border-transparent group-hover:border-fmm-blue-light/20 group-hover:bg-fmm-blue-light/5" : 
                      "bg-slate-50 text-fmm-green border-transparent group-hover:border-fmm-green/20 group-hover:bg-fmm-green/5"
                    )}>
                      <ChevronRight size={20} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
          )}
        </div>
      )}

        {phase === 'LOBBY' && (
          <div className="flex-1 flex justify-center p-8 lg:p-12 max-w-7xl mx-auto w-full">
            <div className="grid grid-cols-12 gap-5 w-full max-w-5xl">
              <motion.div initial={{scale:0.95, opacity:0}} animate={{scale:1, opacity:1}} className="col-span-12 lg:col-span-8 bg-fmm-blue-dark rounded-2xl p-10 text-white relative overflow-hidden flex flex-col justify-center items-center text-center shadow-lg">
                <div className="relative z-10 w-full">
                  <h2 className="text-4xl font-bold mb-4 tracking-tight">Sala de Votação Aberta</h2>
                  <p className="text-slate-300 text-lg mb-10">Aguardando a entrada dos professores...</p>
                  
                  <button 
                    onClick={handleNextPhase}
                    disabled={professors.length === 0}
                    className="mx-auto flex items-center gap-2 px-8 py-4 bg-fmm-green text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-lime-600 font-bold rounded-xl transition-all shadow-xl"
                  >
                    Iniciar Etapa 1 <ChevronRight />
                  </button>
                </div>
                <div className="absolute -bottom-20 -right-20 w-64 h-64 bg-fmm-blue-light rounded-full opacity-20"></div>
                <div className="absolute -top-10 -left-10 w-40 h-40 bg-fmm-blue-light rounded-full opacity-10"></div>
              </motion.div>

              <motion.div initial={{opacity:0, x: 20}} animate={{opacity:1, x: 0}} className="col-span-12 lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 flex flex-col shadow-sm">
                <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
                  <h3 className="font-bold text-slate-700 tracking-tight">Professores Conectados</h3>
                  <div className="bg-fmm-green/10 text-fmm-green font-bold px-3 py-1 rounded-full text-sm">
                    {professors.length}
                  </div>
                </div>
                
                <div className="flex-1 overflow-y-auto pr-2">
                  <div className="space-y-3">
                    {professors.length === 0 ? (
                      <p className="text-slate-400 italic text-sm text-center mt-10">Nenhum professor conectado ainda.</p>
                    ) : (
                      professors.map((p, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-100 rounded-xl">
                          <div className="w-8 h-8 rounded-full bg-fmm-blue-light/10 flex items-center justify-center text-fmm-blue-light font-bold text-xs uppercase">
                            {p.substring(0, 2)}
                          </div>
                          <span className="font-semibold text-slate-700">{p}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        )}

        {phase === 'DIF_TURMA' && renderLiveVoting('Votação em Tempo Real', 'Etapa 1: Dificuldades da Turma')}
        {phase === 'INT_TURMA' && renderLiveVoting('Votação em Tempo Real', 'Etapa 2: Intervenções da Turma')}
        {phase === 'INDIVIDUAL' && activeTurma && renderLiveVoting('Análise Individual', `ALUNO: ${activeTurma.alunos[studentIndex]?.nome || 'Sem alunos'}`)}
        
        {phase === 'VALID_DIF' && renderValidation('Quadro de Validação', 'Confirmar Dificuldades')}
        {phase === 'VALID_INT' && renderValidation('Quadro de Validação', 'Confirmar e Iniciar Alunos')}
        {phase === 'VALID_INDIVIDUAL' && activeTurma && renderValidation(
          `Validação: ${activeTurma.alunos[studentIndex]?.nome || 'Sem alunos'}`, 
          studentIndex < activeTurma.alunos.length - 1 ? 'Próximo Aluno' : 'Concluir Conselho'
        )}

      </main>

      {/* Modal for enlarged photo */}
      <AnimatePresence>
        {enlargedPhoto && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm"
            onClick={() => setEnlargedPhoto(null)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-3xl w-full max-h-[90vh] flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button 
                onClick={() => setEnlargedPhoto(null)}
                className="absolute -top-12 right-0 md:-right-12 text-white/70 hover:text-white bg-black/50 hover:bg-black/80 p-2 rounded-full transition-all"
              >
                <XCircle size={32} />
              </button>
              <img 
                src={enlargedPhoto} 
                alt="Foto Ampliada" 
                className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-2xl border border-white/10" 
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sancoesModal && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[250] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm"
            onClick={() => setSancoesModal(null)}
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-50 w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-white p-6 border-b border-slate-200 flex justify-between items-center shrink-0">
                <h2 className="text-xl font-black text-fmm-blue-dark uppercase tracking-tight">Histórico de Sanções</h2>
                <button onClick={() => setSancoesModal(null)} className="text-slate-400 hover:text-danger transition-colors">
                  <XCircle size={24} />
                </button>
              </div>
              <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
                {sancoesModal.length === 0 ? (
                  <div className="text-center py-12 text-slate-500 font-medium">Nenhuma sanção disciplinar registrada.</div>
                ) : (
                  <div className="flex flex-col gap-4">
                    {sancoesModal.map((s, idx) => (
                      <div key={idx} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col gap-2">
                         <div className="flex justify-between items-start">
                           <span className={cn(
                             "text-[10px] font-black uppercase px-3 py-1 rounded-full border",
                             s.nivel === 1 ? "bg-blue-50 text-blue-700 border-blue-200" :
                             s.nivel === 2 ? "bg-yellow-50 text-yellow-700 border-yellow-200" :
                             s.nivel === 3 ? "bg-orange-50 text-orange-700 border-orange-200" :
                             "bg-red-50 text-red-700 border-red-200"
                           )}>
                             NÍVEL {s.nivel}
                           </span>
                           <span className="text-xs font-bold text-slate-400">{s.data_sancao || "S/ Data"}</span>
                         </div>
                         <p className="text-sm font-bold text-slate-800 uppercase leading-snug">{s.infracao}</p>
                         {s.observacao && <p className="text-xs text-slate-500 italic bg-slate-50 p-3 rounded-xl mt-1">{s.observacao}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {laudoModal && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[300] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm"
            onClick={() => setLaudoModal(null)}
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }} 
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-50 w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-purple-100 p-6 border-b border-purple-200 flex justify-between items-center shrink-0">
                <h2 className="text-xl font-black text-purple-900 uppercase tracking-tight">Aluno Neurodivergente - Laudo</h2>
                <button onClick={() => setLaudoModal(null)} className="text-purple-400 hover:text-purple-600 transition-colors">
                  <XCircle size={24} />
                </button>
              </div>
              <div className="p-8 overflow-y-auto flex-1 custom-scrollbar text-slate-700 font-medium leading-relaxed whitespace-pre-wrap">
                {laudoModal}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


    </div>
  );
}
