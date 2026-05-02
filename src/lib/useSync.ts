import { useEffect, useState, useCallback, useRef } from 'react';
import type { Item } from './data';
import { supabase } from './supabase';

export type SyncMessage =
  | { type: 'SALA_ABERTA'; turma: string }
  | { type: 'ABRIR_FASE'; titulo: string; itens: Item[]; herdados?: number[] }
  | { type: 'ABRIR_ALUNO'; nome: string; itens: Item[]; herdados?: number[]; img?: string; notas?: import('./data').Nota[]; sancoes?: import('./data').Sancao[]; laudo?: string | null }
  | { type: 'BLOQUEAR' }
  | { type: 'PROF_JOIN'; nome: string }
  | { type: 'PROF_VOTES_UPDATE'; nome: string; votos: number[] }
  | { type: 'PROF_FINISHED'; nome: string };

const CHANNEL_NAME = 'fmm_conselho_room';

export function useSync(onMessage?: (msg: SyncMessage) => void) {
  const [lastMessage, setLastMessage] = useState<SyncMessage | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    const channel = supabase.channel(CHANNEL_NAME);
    channelRef.current = channel;

    channel
      .on(
        'broadcast',
        { event: 'sync_msg' },
        (payload) => {
          const msg = payload.payload as SyncMessage;
          setLastMessage(msg);
          if (onMessage) onMessage(msg);
        }
      )
      .subscribe((status) => {
         if (status === 'SUBSCRIBED') {
           console.log('Connected to Supabase Realtime');
         }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [onMessage]);

  const emit = useCallback(async (msg: SyncMessage) => {
    if (channelRef.current) {
      const resp = await channelRef.current.send({
        type: 'broadcast',
        event: 'sync_msg',
        payload: msg
      });
      // se der erro, mostra no log
      if (resp !== 'ok') {
        console.error('Erro ao enviar mensagem:', resp);
      }
      // Sempre simulamos o recebimento localmente para refletir na própria tela
      setLastMessage(msg);
      if (onMessage) onMessage(msg);
    }
  }, [onMessage]);

  return { emit, lastMessage };
}

