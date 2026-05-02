import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const serviceRoleKey = process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, serviceRoleKey);

async function test() {
  const { data: turmas } = await supabase.from('turmas').select('*').like('nome', '%5EFA%').limit(1);
  if (turmas?.length) {
     const t = turmas[0];
     const { data: notas } = await supabase.from('notas_alunos').select('*').limit(5);
     console.log("notas sample:", notas);
  }
}
test();
