export type Nota = {
  disciplina: string;
  nota: number | string;
  p1?: number | null;
  p2?: number | null;
};

export type Sancao = {
  data_sancao: string;
  nivel: number;
  infracao: string;
  observacao: string;
};

export type Aluno = {
  id: string; // ra
  nome: string; // nome_completo
  recuperacoes?: string;
  img?: string;
  notas?: Nota[];
  sancoes?: Sancao[];
  laudo?: string | null;
};


export type Turma = {
  id: string; // uuid
  nome: string;
  curso: string;
  alunos: Aluno[];
};

export const mockTurmas: Turma[] = [
  {
    id: '101',
    nome: '1º Ano A',
    curso: 'Informática',
    alunos: [
      { id: '1', nome: 'Ana Silva', recuperacoes: 'Mat: 4.5 | Fis: 5.0', img: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Ana' },
      { id: '2', nome: 'Bruno Rocha', recuperacoes: 'Port: 3.8', img: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Bruno' },
      { id: '3', nome: 'Carla Lima', recuperacoes: 'Qui: 5.0 | Bio: 4.2', img: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Carla' }
    ]
  },
  {
    id: '102',
    nome: '1º Ano B',
    curso: 'Mecatrônica',
    alunos: [
      { id: '4', nome: 'Daniel Gomes', recuperacoes: 'Mat: 2.0', img: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Daniel' }
    ]
  }
];

const textDificuldades = [
  'Apresentou dificuldades com relação às bases da disciplina.',
  'Não demonstrou saber interpretar os diversos gêneros textuais: texto escrito, mapa, gráfico, tabelas, imagens em geral, equações, etc.',
  'Apresentou dificuldades, na leitura e interpretação de textos diversos e em decodificar corretamente o enunciado da atividade e/ou texto.',
  'Mostrou dificuldades em estruturar uma resposta ou texto com coesão, paragrafação correta e coerência.',
  'Apresentou muitos erros de ortografia na escrita.',
  'Apresentou dificuldades de enxergar o que está na lousa.',
  'Apresentou dificuldade em escutar o que o professor e/ou colegas dizem em sala.',
  'Não apresentou organização pessoal e responsabilidade com os materiais escolares.',
  'Não cumpriu com frequência os prazos estipulados para entrega e/ou apresentação de tarefas, trabalhos, etc.',
  'Apresentou indisciplina para aprender: conversas paralelas, brincadeiras impróprias para o momento, mesmo após intervenções do professor.',
  'Faltou com o respeito com professores e colegas.',
  'Apresentou dificuldades de relacionamento com colegas e/ou professores.',
  'Não realizou as atividades propostas em sala.',
  'Não frequentou de forma pontual às aulas.',
  'Não demonstrou entendimento do conteúdo ensinado.',
  'Não demonstrou concentração e interesse em sala de aula.',
  'Não expôs suas dúvidas em sala de aula e não participou das aulas com comentários pertinentes.',
  'Não frequentou de forma pontual às aulas de recuperação paralela.',
  'Não realizou instrumento avaliativo de:'
];

const textIntervencoes = [
  'Notificar os pais para que estejam cientes das dificuldades apresentadas pelos alunos e possam, junto com a escola, buscar a melhoria do aluno.',
  'Recuperação contínua de: (Vide boletim), o professor buscará intensificar atividades, indicar leituras e outras estratégias de ensino em classe, a fim de promover a aprendizagem do aluno.',
  'Encaminhar para recuperação paralela de: (Vide boletim), uma vez que a estratégia de recuperação contínua não foi suficiente para sanar as dificuldades apresentadas.',
  'Encaminhar para sondagem pelo Setor de Orientação Educacional a fim de verificar possíveis dificuldades/transtornos de aprendizado do aluno.',
  'Estruturar Projeto de Orientação aos estudos.',
  'Realizar atividades/leituras extraclasse a fim de resgatar e/ou consolidar conteúdos.',
  'Ter horário de estudo fixo em casa, em local adequado.',
  'Interagir mais em sala de aula, tirando sempre suas dúvidas com o professor.'
];

export type Item = {
  idx: number;
  idGlob: number;
  num: number;
  tipo: string;
  texto: string;
};

export const listaItens: Item[] = [];
textDificuldades.forEach((t, i) => listaItens.push({ idx: listaItens.length, idGlob: i + 1, num: i + 1, tipo: 'Dificuldades', texto: t }));
textIntervencoes.forEach((t, i) => listaItens.push({ idx: listaItens.length, idGlob: i + 21, num: i + 1, tipo: 'Intervenções', texto: t }));
