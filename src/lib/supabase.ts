import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://mock.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'mock-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function loginProfessor(email: string, senhaPlana: string) {
  try {
    // Attempt standard Supabase Auth first, in case they are actually using it
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password: senhaPlana
    });

    if (!authError && authData?.user) {
      // If successful with auth, try to get their profile name
      const { data: perfil } = await supabase
        .from('perfis')
        .select('nome_completo')
        .eq('email', email)
        .single();
      
      return { success: true, nome: perfil?.nome_completo || email.split('@')[0], error: null };
    }

    // Fallback: Query their custom `usuarios` table simulating the check
    // (This works if they stored raw password in senha_hash for testing, or we just trust the email for the prototype)
    const { data: user, error: userError } = await supabase
      .from('usuarios')
      .select('id, email, senha_hash')
      .eq('email', email)
      .single();

    if (user && userError == null) {
      // Very basic simulation for unhashed or mock passwords
      if (user.senha_hash === senhaPlana) {
         const { data: perfil } = await supabase
          .from('perfis')
          .select('nome_completo')
          .eq('id', user.id)
          .single();
         return { success: true, nome: perfil?.nome_completo || email.split('@')[0], error: null };
      }
      return { success: false, nome: null, error: 'Senha incorreta (verificação customizada).' };
    }

    return { success: false, nome: null, error: 'Credenciais inválidas.' };

  } catch (error: any) {
    console.error("Login attempt failed:", error);
    return { success: false, nome: null, error: error.message || 'Erro ao conectar no banco.' };
  }
}
