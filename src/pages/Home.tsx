import { Link } from 'react-router-dom';
import { Users, MonitorPlay } from 'lucide-react';
import { motion } from 'motion/react';

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
      <motion.div 
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center mb-12"
      >
        <h1 className="text-4xl md:text-5xl font-black text-fmm-blue-dark tracking-tight mb-4">
          Conselho de Classe FMM
        </h1>
        <p className="text-lg text-slate-500 font-medium max-w-xl mx-auto">
          Sistema de votação e análise de desempenho em tempo real. Selecione o seu perfil de acesso abaixo para iniciar.
        </p>
      </motion.div>

      <div className="grid md:grid-cols-2 gap-8 w-full max-w-4xl">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 }}
        >
          <Link
            to="/coordinator"
            className="group relative flex flex-col items-center justify-center p-10 bg-white rounded-2xl shadow-sm border border-slate-200 hover:border-fmm-blue-light transition-all duration-300 hover:-translate-y-1 hover:shadow-md overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <MonitorPlay size={120} />
            </div>
            <div className="w-20 h-20 bg-fmm-blue-dark/5 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
              <MonitorPlay className="w-10 h-10 text-fmm-blue-dark" />
            </div>
            <h2 className="text-2xl font-black text-fmm-blue-dark mb-2">Painel do Coordenador</h2>
            <p className="text-slate-500 text-center font-medium">
              Gerencie as turmas, controle as fases da reunião e valide as votações.
            </p>
            <span className="mt-8 inline-flex items-center text-sm font-bold text-fmm-blue-light uppercase tracking-wider">
              Acessar Painel &rarr;
            </span>
          </Link>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.2 }}
        >
          <Link
            to="/professor"
            className="group relative flex flex-col items-center justify-center p-10 bg-white rounded-2xl shadow-sm border border-slate-200 hover:border-fmm-green transition-all duration-300 hover:-translate-y-1 hover:shadow-md overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
              <Users size={120} />
            </div>
            <div className="w-20 h-20 bg-fmm-green/10 rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300">
              <Users className="w-10 h-10 text-fmm-green" />
            </div>
            <h2 className="text-2xl font-black text-slate-800 mb-2">Área do Professor</h2>
            <p className="text-slate-500 text-center font-medium">
              Acesse pelo dispostivo móvel para registrar seus votos e análises sobre os alunos.
            </p>
            <span className="mt-8 inline-flex items-center text-sm font-bold text-fmm-green uppercase tracking-wider">
              Entrar na Sala &rarr;
            </span>
          </Link>
        </motion.div>
      </div>

      <motion.p 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
        className="mt-16 text-sm font-semibold text-slate-400"
      >
        Fundação Matias Machline &copy; {new Date().getFullYear()}
      </motion.p>
    </div>
  );
}
