// Render gratuito e sequencial; nenhuma chamada IA autorizada no subprocesso.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const base='data/qualidade/r21/automatico-revisao4';
const empresas=JSON.parse(readFileSync(base+'/selecao-antes-geracao.json')).empresas;
for(const e of empresas){console.log('Render gratuito: '+e.nome);execFileSync(process.execPath,['--import','tsx','scripts/r21-validacao.ts','--url',e.site,'--marca',e.marca,'--posts','2','--pasta',base,'--ledger-base','data/qualidade/r21/automatico','--revisao-r21','--render','--env-arquivo','/Users/brunoarantes/Hackton-Ai/social.Ai-1/.env.local'],{stdio:'inherit'});}
