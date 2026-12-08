// Rodada 22, banca 14 (aprendizado dos 30 virais: "música conectada ao tom" e "som ao entrar da legenda"): duas camadas SEPARADAS, o F.mp4 fica sem som extra.
//  - F-musica.mp4: trilha do banco de 15 MP3 escolhida pelo TOM do conteúdo (3 candidatas com motivo em musica.json; a 1ª entra), mesmo ducking e volume de fundo do render (-32 LUFS, sidechain).
//  - F-tique.mp4: um tique de tecla (OpenGameArt Keyboard Soundpack #1, CC0) na entrada de cada bloco da legenda, a -28 dB. Opcional: o founder liga e desliga.
//   R22_DADOS=<repo principal> npx tsx --tsconfig tsconfig.json scripts/r22-camadas-sonoras.ts [pasta-do-lote] [--so slug,slug]
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { candidatasPorTom, carregarManifesto, decidirTrilha, tiqueLigado, TOM_DO_CONTEXTO, volumeDaFaixa, type TomDoVideo } from "../src/lib/video/musica";
import { LUFS_ALVO } from "../src/lib/video/tarefa-midia";
import { blocosDaLegenda, palavrasFinais } from "../src/lib/video/legenda";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";

/** Auditoria da 14: a trilha a -32 LUFS ficava inaudível nas pausas. Piso de -19 LUFS (≈ 5 dB abaixo da voz a -14), com o ducking sob a voz mantido (a trilha cai quando ele fala). */
const VOLUME_AUDIVEL_LUFS = -17;
/** Banca 14 (Bruno não ouvia a música): o ducking do render (ratio 12) a esmagava sob qualquer fala; aqui é suave (ratio 4), a trilha segue audível ~10 dB abaixo da voz e sobe nas pausas. */
const DUCKING_AUDIVEL = "threshold=0.03:ratio=4:attack=20:release=500";
const D = process.env.R22_DADOS ?? "/Users/brunoarantes/Hackton-Ai/social.Ai-1";
const lote = path.join(D, "data/qualidade/r22", process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "banca-imagens-14");
const so = process.argv.includes("--so") ? process.argv[process.argv.indexOf("--so") + 1].split(",") : null;
const ff = caminhoFfmpeg();
const sh = (args: string[]) => execFileSync(ff, ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 1 << 26 });
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const MP3 = path.join(D, "docs/rodada-22-video/musicas/arquivos");
/** Banca 14 (Bruno não ouvia o tique): a amostra tem pico de -12,9 dB; a -28 dB ficava inaudível. a tecla 001 (pico -3,6 dB, média -30,8) é a mais forte do pacote; +3 dB leva o pico a ~-0,6 dB (a 005 a +11 ficava mascarado pela voz: +0,4 a +1 dB na janela do tique), perceptível sobre voz + música (a F-tique parte da F-musica); alimiter evita estourar. */
const GANHO_TIQUE_DB = 3;
const TIQUE = path.join(D, "data/qualidade/r22/sons/opengameart-keyboard-soundpack-1/tecla-keypress-001.wav");

function duracao(f: string): number {
  const r = (() => { try { execFileSync(ff, ["-hide_banner", "-i", f], { stdio: ["ignore", "pipe", "pipe"] }); return ""; } catch (e) { return String((e as { stderr?: Buffer }).stderr ?? ""); } })();
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r);
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0;
}

const manifesto = carregarManifesto(path.join(process.cwd(), "catalogo/sons/manifesto.json"));
for (const slug of readdirSync(path.join(lote, "V"))) {
  if (so && !so.includes(slug)) continue;
  const dir = path.join(lote, "V", slug);
  const F = path.join(dir, "F.mp4");
  if (!existsSync(F)) continue;
  const rec = existsSync(path.join(dir, "legenda-receita.json")) ? ler<{ contexto_pelo_conteudo?: { contexto?: string } }>(path.join(dir, "legenda-receita.json")) : {};
  const tom: TomDoVideo = TOM_DO_CONTEXTO[rec.contexto_pelo_conteudo?.contexto ?? ""] ?? "leve";
  const cand = candidatasPorTom(manifesto, { semente: slug, tom });
  const dur = duracao(F);
  // música: a 1ª candidata, em loop, no volume de fundo, com ducking sob a voz e fades
  // fechamento da R22: a escolha do founder (edicao.musica = { ativa, faixa }) manda; desligada = SEM trilha (o F-musica velho some); padrão ligada, faixa recomendada pelo tom
  const escolhaDoFounder = (existsSync(path.join(dir, "edicao-C.json")) ? ler<{ musica?: { ativa?: boolean; faixa?: string | null } }>(path.join(dir, "edicao-C.json")).musica : undefined) ?? null;
  const decisao = decidirTrilha(manifesto, escolhaDoFounder, { semente: slug, tom });
  if (decisao.aviso) console.warn(`  ${slug}: ${decisao.aviso}`);
  const faixa = decisao.faixa ?? cand[0];
  const arq = path.join(MP3, faixa.arquivo.split("/").pop()!);
  if (!decisao.ativa) rmSync(path.join(dir, "F-musica.mp4"), { force: true });
  if (decisao.ativa && existsSync(arq) && dur > 0) {
    const filtro = `[1:a]aloop=loop=-1:size=14400000,atrim=duration=${dur.toFixed(3)},asetpts=PTS-STARTPTS,volume=${volumeDaFaixa(faixa, VOLUME_AUDIVEL_LUFS)}dB,afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(0, dur - 1.5).toFixed(3)}:d=1.5[mus];[0:a]asplit=2[voz][vozsc];[mus][vozsc]sidechaincompress=${DUCKING_AUDIVEL}[duck];[voz][duck]amix=inputs=2:duration=first:normalize=0,loudnorm=I=${LUFS_ALVO}:TP=-1.5:LRA=11,aresample=48000[a]`;
    sh(["-i", F, "-i", arq, "-filter_complex", filtro, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", path.join(dir, "F-musica.mp4")]);
  }
  writeFileSync(path.join(dir, "musica.json"), JSON.stringify({ ativa: decisao.ativa, origem: decisao.origem, tom, contexto: rec.contexto_pelo_conteudo?.contexto ?? null, escolhida: faixa.id, candidatas: cand.map((c) => ({ id: c.id, titulo: c.titulo, autor: c.autor, clima: c.clima, energia: c.energia, ia_gerada: c.ia_gerada, porque: c.porque, licenca: c.licenca })), volume_db: volumeDaFaixa(faixa, VOLUME_AUDIVEL_LUFS), so_se_o_site_declara_musica: true }, null, 1));
  // tique: no início de cada bloco da legenda
  const e = ler<EdicaoVideo>(path.join(dir, "edicao-C.json"));
  const t = ler<Transcricao>(path.join(D, "data/qualidade/r22/banca-cortes", slug, "transcricao.json"));
  const blocos = blocosDaLegenda(palavrasFinais(e, t), e.legenda.estilo, e.legenda.palavras_por_bloco ?? 3, {});
  const instantes = blocos.map((b) => b.ini_ms).filter((ms, i, a) => ms >= 2200 && (i === 0 || ms - a[i - 1] > 350)).slice(0, 60);
  if (instantes.length && existsSync(TIQUE) && tiqueLigado(e as { tique_teclado?: boolean })) {
    const partes = instantes.map((ms, i) => `[c${i}]adelay=${ms}|${ms}[d${i}]`).join(";");
    const split = `[1:a]volume=${GANHO_TIQUE_DB}dB,asplit=${instantes.length}${instantes.map((_, i) => `[c${i}]`).join("")}`;
    // o tique é um clique curto: sob a fala ele some. Cada tique abre um vão de -4 dB (80 ms, só na base voz+música) para o clique aparecer; discreto, sem "bombear".
    const vao = instantes.map((ms) => `between(t,${(ms / 1000).toFixed(3)},${((ms + 80) / 1000).toFixed(3)})`).join("+");
    const mix = `[0:a]volume=0.63:enable='${vao}'[base];[base]${instantes.map((_, i) => `[d${i}]`).join("")}amix=inputs=${instantes.length + 1}:duration=first:normalize=0,alimiter=limit=0.95:level=disabled[a]`;
    sh(["-i", existsSync(path.join(dir, "F-musica.mp4")) ? path.join(dir, "F-musica.mp4") : F, "-i", TIQUE, "-filter_complex", `${split};${partes};${mix}`, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", path.join(dir, "F-tique.mp4")]);
  }
  writeFileSync(path.join(dir, "tique.json"), JSON.stringify({ som: "OpenGameArt Keyboard Soundpack #1 (CC0)", volume_db: GANHO_TIQUE_DB, sobre: "voz + música", instantes_ms: instantes }, null, 1));
  console.log(`${slug.slice(0, 26).padEnd(27)} tom ${tom} -> ${faixa.titulo} (${faixa.id}, ${faixa.clima}); tiques ${instantes.length}`);
}
