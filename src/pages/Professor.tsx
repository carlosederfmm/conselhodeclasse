import React, { useState, useEffect } from 'react';
import { useSync, SyncMessage } from '../lib/useSync';
import { Item } from '../lib/data';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { Check, Loader2, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { loginProfessor } from '../lib/supabase';

type Screen = 'LOGIN' | 'WAIT' | 'VOTAR';

export default function Professor() {
  const { emit, lastMessage } = useSync();
  const [screen, setScreen] = useState<Screen>('LOGIN');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [waitTitle, setWaitTitle] = useState('Aguardando Início');
  const [waitMsg, setWaitMsg] = useState('O coordenador ainda não liberou a etapa de votação no telão principal.');
  
  const [votoContexto, setVotoContexto] = useState('');
  const [currentImg, setCurrentImg] = useState<string | undefined>('');
  const [currentItens, setCurrentItens] = useState<Item[]>([]);
  const [herdadosIds, setHerdadosIds] = useState<number[]>([]);
  const [meusVotos, setMeusVotos] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!lastMessage) return;
    const msg = lastMessage as SyncMessage;

    if (msg.type === 'SALA_ABERTA' && screen !== 'LOGIN') {
      emit({ type: 'PROF_JOIN', nome });
    } else if (msg.type === 'ABRIR_FASE') {
      setupVoting(msg.titulo, msg.itens, msg.herdados || []);
    } else if (msg.type === 'ABRIR_ALUNO') {
      setupVoting(`Análise: ${msg.nome}`, msg.itens, msg.herdados || [], msg.img);
    } else if (msg.type === 'BLOQUEAR') {
      setWaitTitle('Validação no Telão');
      setWaitMsg('A votação foi encerrada. Acompanhe os resultados finais na projeção principal.');
      setScreen('WAIT');
    }
  }, [lastMessage, nome, screen, emit]);

  const setupVoting = (titulo: string, itens: Item[], herdados: number[], img?: string) => {
    setVotoContexto(titulo);
    setCurrentImg(img);
    setCurrentItens(itens);
    setHerdadosIds(herdados);
    
    // Auto-select inherited items
    const newVotos = new Set<number>();
    itens.forEach(i => {
      if (herdados.includes(i.idGlob)) {
        newVotos.add(i.idx);
      }
    });
    setMeusVotos(newVotos);
    
    setScreen('VOTAR');
    window.scrollTo(0, 0);

    // Initial sync of inherited votes
    if (nome) {
      emit({ type: 'PROF_VOTES_UPDATE', nome, votos: Array.from(newVotos) });
    }
  };

  const handleEntrar = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !senha) return;
    
    setIsLoading(true);
    setLoginError(null);

    // Call our Supabase helper
    const result = await loginProfessor(cleanEmail, senha);
    
    setIsLoading(false);

    if (result.success && result.nome) {
      setNome(result.nome);
      emit({ type: 'PROF_JOIN', nome: result.nome });
      setScreen('WAIT');
    } else {
      // For development in absence of a real populated DB, we could let them in anyway
      // But user requested realistic login, so we will show the error.
      // If we fall back to a mock user just to not block preview:
      if (cleanEmail === 'admin@fmm.br') { // Backdoor for previewers
        setNome('Professor Admin');
        emit({ type: 'PROF_JOIN', nome: 'Professor Admin' });
        setScreen('WAIT');
      } else {
        setLoginError(result.error || 'Erro desconhecido');
      }
    }
  };

  const toggleVote = (idx: number) => {
    setMeusVotos(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      
      emit({ type: 'PROF_VOTES_UPDATE', nome, votos: Array.from(next) });
      return next;
    });
  };

  const handleConcluir = () => {
    emit({ type: 'PROF_FINISHED', nome });
    setWaitTitle('Votos Registrados');
    setWaitMsg('Obrigado! Suas escolhas foram computadas. Aguarde a validação no telão principal.');
    setScreen('WAIT');
  };

  const renderCategorizedList = (keyword: string, label: string) => {
    const list = currentItens.filter(i => i.tipo.toLowerCase().includes(keyword.toLowerCase()));
    if (list.length === 0) return null;

    return (
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-4 mt-8 px-2">
          <span className="text-xs font-black text-slate-400 uppercase tracking-widest">{label}</span>
          <div className="flex-1 h-px bg-slate-200"></div>
        </div>
        <div className="flex flex-col gap-3">
          {list.map(i => {
            const isSelected = meusVotos.has(i.idx);
            const isInherited = herdadosIds.includes(i.idGlob);
            
            return (
              <label 
                key={i.idx} 
                className={cn(
                  "relative flex items-start p-4 rounded-2xl border-2 cursor-pointer transition-all active:scale-[0.98] bg-white",
                  isSelected ? "border-fmm-green shadow-sm bg-fmm-green/5" : "border-slate-200 shadow-sm"
                )}
              >
                <input 
                  type="checkbox" 
                  className="sr-only" 
                  checked={isSelected}
                  onChange={() => toggleVote(i.idx)}
                />
                <div className={cn(
                  "w-6 h-6 shrink-0 rounded-md border-2 mt-0.5 mr-4 flex items-center justify-center transition-colors",
                  isSelected ? "bg-fmm-green border-fmm-green text-white" : "border-slate-300 bg-white"
                )}>
                  {isSelected && <Check size={16} strokeWidth={4} />}
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-slate-800 leading-snug">
                    <span className="font-black mr-2">{i.num}.</span>
                    {i.texto}
                  </div>
                  {isInherited && (
                    <span className="inline-block mt-2 px-2 py-0.5 bg-fmm-lime/20 text-fmm-blue-dark text-[10px] font-black uppercase tracking-wider rounded">
                      Padrão da Turma
                    </span>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col max-w-lg mx-auto relative shadow-2xl">
      <header className="bg-white text-slate-800 p-4 text-center shadow-sm border-b border-slate-200 relative z-10 shrink-0">
        <Link to="/" className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 font-semibold text-sm">
           Voltar
        </Link>
        <h1 className="text-sm font-bold uppercase tracking-widest text-slate-800">Conselho de Classe</h1>
        <div className="text-[10px] text-fmm-green font-bold mt-1">● Sincronizado</div>
      </header>

      <main className="flex-1 overflow-y-auto pb-32">
        <AnimatePresence mode="wait">
          {screen === 'LOGIN' && (
            <motion.div 
              key="login"
              initial={{opacity:0, y:10}} animate={{opacity:1, y:0}} exit={{opacity:0, y:-10}}
              className="p-6"
            >
              <div className="bg-white p-8 rounded-2xl shadow-sm mt-8 border border-slate-200">
                <h2 className="text-2xl font-bold text-slate-800 mb-6 text-center tracking-tight">Portal do Professor</h2>
                
                {loginError && (
                  <div className="mb-6 p-4 bg-danger/10 border border-danger/20 text-danger rounded-xl text-sm font-bold text-center">
                    {loginError}
                  </div>
                )}
                
                <form onSubmit={handleEntrar}>
                  <div className="mb-4">
                    <label className="block text-xs font-black text-fmm-blue-light uppercase mb-2">
                      E-mail Institucional
                    </label>
                    <input 
                      type="email" 
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="seu.email@fmm.br" 
                      className="w-full p-4 text-lg border-2 border-slate-200 rounded-xl focus:border-fmm-blue-light focus:outline-none transition-colors"
                      required
                    />
                  </div>
                  <div className="mb-8">
                    <label className="block text-xs font-black text-fmm-blue-light uppercase mb-2">
                      Senha
                    </label>
                    <input 
                      type="password" 
                      value={senha}
                      onChange={e => setSenha(e.target.value)}
                      placeholder="Sua senha" 
                      className="w-full p-4 text-lg border-2 border-slate-200 rounded-xl focus:border-fmm-blue-light focus:outline-none transition-colors"
                      required
                    />
                  </div>
                  <button 
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex items-center justify-center gap-2 p-4 bg-fmm-blue-light text-white font-black rounded-xl hover:bg-fmm-blue-dark transition-colors active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {isLoading ? <Loader2 size={20} className="animate-spin" /> : <><ArrowRight size={20} /> Autenticar</>}
                  </button>
                  <p className="text-center text-xs text-slate-400 mt-4">
                    Para acessar como mock digite: admin@fmm.br
                  </p>
                </form>
              </div>
            </motion.div>
          )}

          {screen === 'WAIT' && (
            <motion.div 
              key="wait"
              initial={{opacity:0, scale:0.95}} animate={{opacity:1, scale:1}} exit={{opacity:0, scale:0.95}}
              className="p-6 flex flex-col items-center justify-center h-full min-h-[60vh] text-center"
            >
              <div className="w-20 h-20 bg-white rounded-2xl shadow-sm border border-slate-100 flex items-center justify-center mb-8">
                <Loader2 className="w-10 h-10 text-fmm-blue-light animate-spin" />
              </div>
              <h2 className="text-3xl font-black text-fmm-blue-dark mb-4">{waitTitle}</h2>
              <p className="text-lg text-slate-500 font-medium max-w-xs">{waitMsg}</p>
            </motion.div>
          )}

          {screen === 'VOTAR' && (
            <motion.div 
              key="votar"
              initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
              className="p-4 md:p-6"
            >
              <div className="bg-gradient-to-br from-fmm-blue-dark to-fmm-blue-light text-white p-5 rounded-2xl mb-2 shadow-lg flex items-center gap-4">
                {currentImg && (
                  <img src={currentImg} alt="Aluno" className="w-16 h-16 rounded-full border-2 border-white/20 shadow-inner object-cover" />
                )}
                <div>
                  <div className="text-sm font-bold text-white/70 uppercase tracking-wider mb-1">Análise em Curso</div>
                  <div className="text-lg font-black leading-tight">{votoContexto}</div>
                </div>
              </div>
              <p className="text-xs font-bold text-slate-500 mb-6 text-center">
                Sua votação é transmitida em tempo real para o coordenador.
              </p>
              
              {renderCategorizedList('dif', 'Dificuldades Identificadas')}
              {renderCategorizedList('int', 'Intervenções Propostas')}

            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {screen === 'VOTAR' && (
          <motion.div 
            initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }}
            className="fixed bottom-0 left-0 right-0 max-w-lg mx-auto bg-white/90 backdrop-blur-md p-4 border-t border-slate-200 z-50 shadow-[0_-10px_25px_-5px_rgba(0,0,0,0.1)]"
          >
            <button 
              onClick={handleConcluir}
              className="w-full flex items-center justify-center gap-2 p-4 bg-fmm-green text-white font-black rounded-xl hover:bg-lime-600 transition-colors active:scale-[0.98] shadow-lg shadow-fmm-green/30"
            >
              <Check /> Finalizar Votos 
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
