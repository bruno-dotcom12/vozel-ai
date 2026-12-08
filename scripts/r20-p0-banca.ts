/** Prepara materiais congelados; não gera conteúdo, chama IA, acessa rede ou banco. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash, randomInt, randomBytes } from "node:crypto";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { extrairNaturezaDaFonte } from "../src/lib/brand/natureza-fonte";

const base = "data/qualidade/r20/banca-p0";
const publico = `${base}/participante`;
const privado = `${base}/coordenacao`;
const arquivo = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
const gravar = (p: string, valor: unknown) => writeFileSync(p, JSON.stringify(valor, null, 2) + "\n");
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const embaralhar = <T,>(itens: T[]): T[] => { const a = [...itens]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
mkdirSync(`${publico}/imagens`, { recursive: true }); mkdirSync(`${publico}/materiais`, { recursive: true }); mkdirSync(privado, { recursive: true });
// Não re-randomiza uma banca entregue: código↔braço fica estável em reexecuções.
const gabaritoPath = `${privado}/gabarito.json`;
const antigo = existsSync(gabaritoPath) ? arquivo(gabaritoPath) : null;
const comparacao = arquivo("data/qualidade/r20/p0-c/comparacao.json");
const ordem = antigo?.pares ?? embaralhar(comparacao.registros as { post: string; slide: number }[]).map((r: { post: string; slide: number }) => ({ codigo: `P-${randomBytes(3).toString("hex").toUpperCase()}`, post: r.post, slide: r.slide, bracos: embaralhar(["antes", "depois"]) }));
const pares = [];
for (const r of ordem) {
  const lados = [];
  for (let i = 0; i < 2; i++) {
    const origem = `data/qualidade/r20/p0-c/${r.bracos[i]}/${r.post}-s${r.slide}.png`;
    const saida = `${publico}/imagens/${r.codigo}-${i + 1}.png`;
    copyFileSync(origem, saida);
    if (sha(origem) !== sha(saida)) throw new Error("PNG alterado ao copiar");
    lados.push({ lado: i + 1, braco: r.bracos[i], origem, arquivo: path.relative(base, saida), sha256: sha(saida) });
  }
  pares.push({ ...r, lados });
}
gravar(gabaritoPath, { apenasCoordenador: true, criadoEm: antigo?.criadoEm ?? new Date().toISOString(), pares });
const rascunhos = [];
// Captura real de teste anterior, separada da leitura congelada na amostra: não é retroativamente seu HTML.
const htmlFixture = "src/lib/brand/__fixtures__/recallo/e413f98bb9eb.gz";
copyFileSync(htmlFixture, `${publico}/materiais/recallo-html-fixture.gz`);
gravar(`${publico}/materiais/recallo-natureza-fixture.json`, { origem: htmlFixture, sha256: sha(htmlFixture), captura: "2026-10-08T14:15:08.540Z", limitacao: "Captura real anterior da bateria; não prova que o HTML da leitura da amostra era idêntico.", trechos: extrairNaturezaDaFonte(gunzipSync(readFileSync(htmlFixture)).toString("utf8"), "https://recallo.com.br/") });
for (const marca of ["recallo", "tecer-papel"]) {
  const origem = `data/qualidade/r20/amostra/${marca}`;
  const a = arquivo(`${origem}/analise.json`).analise;
  for (const f of ["brand.json", "fontes.json", "preferencias.json", "interpretacao.json"]) {
    const saida = `${publico}/materiais/${marca}-${f}`; copyFileSync(`${origem}/${f}`, saida);
    if (sha(`${origem}/${f}`) !== sha(saida)) throw new Error("Fonte congelada mudou");
  }
  for (const post of a.posts) {
    const codigo: string = `R-${rascunhos.length + 1}`;
    const saida = `${publico}/materiais/${codigo}.json`;
    // A análise original também fica com hash no manifesto; o objeto post é preservado integralmente.
    gravar(saida, post);
    rascunhos.push({ codigo, marca, postId: post.id, postSha256: createHash("sha256").update(JSON.stringify(post)).digest("hex"), analiseSha256: sha(`${origem}/analise.json`), arquivo: path.relative(base, saida),
      fonteArquivo: `participante/materiais/${marca}-fontes.json`, fonteSha256: sha(`${origem}/fontes.json`), brandSha256: sha(`${origem}/brand.json`),
      naturezaEntrada: marca === "recallo" ? "Leitura real do site durante a amostra; parágrafos e rótulos preservados; HTML bruto não congelado" : "Contexto manual autorizado de perfil @ local; sem Meta e sem verificação da conta",
      diagnosticoGravado: { origem: "Portão já gravado na amostra original, não é julgamento novo", portaoFidelidade: (post.avaliacao?.portao ?? []).filter((x: { regra: string }) => x.regra === "fidelidade") },
      tratamentosAB: { controle: "Rascunho original congelado", fonteNatureza: "Não executado: saída aguarda rodada autorizada", fidelidadeBloqueante: "Não executado: conserto/reavaliação/UI aguarda rodada autorizada" },
    });
  }
}
const ledger = arquivo("data/qualidade/r20/amostra/gasto.json");
const medido = ledger.chamadas.filter((c: { estado: string }) => c.estado === "medida").reduce((s: number, c: { usd: number }) => s + c.usd, 0);
const incerto = ledger.chamadas.filter((c: { estado: string }) => c.estado === "incerta" || c.estado === "reservada").reduce((s: number, c: { reserva_usd: number }) => s + c.reserva_usd, 0);
const custos = { custoPreparacaoIA: 0, reservaEtapa2NaoAutorizada: 0.610036, usoHistoricoMedido: medido, reservaHistoricaIncerta: incerto,
  referenciaFutura: "Comparação histórica de lote completo (inclui onboarding e arte), não custo marginal de conserto. Para dois lotes de 4 posts semelhantes, referência linear = 2× histórico; não é promessa/teto. A/B usam fontes e fotos congeladas, então podem custar menos, mas número de consertos e tokens não é conhecido. Exige novo orçamento explícito.",
  doisLotesHistoricoMedido: 2 * medido, doisLotesHistoricoComprometido: 2 * (medido + incerto), modelosHistoricos: [...new Set(ledger.chamadas.map((c: { modelo: string }) => c.modelo))], ledgerSha256: sha("data/qualidade/r20/amostra/gasto.json") };
gravar(`${privado}/manifesto-ab.json`, { dataBancaPretendida: "2026-10-11", timezone: "America/Sao_Paulo", rascunhos, custos, julgamentoNovo: false, bancaAB: "Preparada, ainda não executada" });
const conteudo = pares.map((r: { codigo: string }) => `<section><h2>${r.codigo}</h2><div class="par">${[1, 2].map(i => `<figure><figcaption>Opção ${i}</figcaption><a href="imagens/${r.codigo}-${i}.png"><img src="imagens/${r.codigo}-${i}.png" alt="${r.codigo}, opção ${i}" loading="lazy"></a></figure>`).join("")}</div><label>Qual opção representa melhor a identidade e continua legível? <select data-resposta="${r.codigo}"><option value="">Escolha</option><option value="1">Opção 1</option><option value="2">Opção 2</option><option value="empate">Empate</option><option value="nenhuma">Nenhuma</option></select></label><label>O que pesou? <textarea data-motivo="${r.codigo}"></textarea></label></section>`).join("");
const materiais = rascunhos.map(r => `<li>${r.codigo} · ${esc(r.marca)}: <a href="materiais/${r.codigo}.json">rascunho original</a>, <a href="materiais/${r.marca}-fontes.json">fontes congeladas</a>, <a href="materiais/${r.marca}-brand.json">marca lida</a></li>`).join("");
writeFileSync(`${publico}/index.html`, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Banca de identidade · opções codificadas</title><style>body{font:16px system-ui;max-width:1100px;margin:24px auto;padding:0 16px}.par{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{width:100%;height:auto}section{margin:40px 0}label{display:block;margin:12px 0}textarea{display:block;width:90%;min-height:64px}select,button{font:inherit;padding:10px}@media(max-width:600px){.par{grid-template-columns:1fr}}</style><h1>Banca de identidade</h1><p>Compare cor, identidade e legibilidade. As duas opções mantêm texto e fotos iguais. Os rascunhos originais têm questões factuais abertas: não avalie como conteúdo liberado para publicação. Fonte real Outfit; logo ausente nas duas opções.</p><p>Ordem codificada sem indicação de versão. Examine no celular e no computador. Respostas ficam apenas neste navegador até baixar o arquivo.</p>${conteudo}<button id="baixar">Baixar minhas respostas</button><h2>Materiais de fidelidade</h2><p>São quatro originais e fontes para a próxima rodada. Ainda não há saídas de tratamento para comparar. Os avisos nos JSONs são históricos do motor; não representam julgamento novo. Perfil @ é exemplo local com contexto manual autorizado, não conta verificada.</p><ul>${materiais}</ul><script>document.querySelector('#baixar').onclick=()=>{const respostas=[...document.querySelectorAll('[data-resposta]')].map(e=>({codigo:e.dataset.resposta,escolha:e.value,motivo:document.querySelector('[data-motivo="'+e.dataset.resposta+'"]').value}));const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({em:new Date().toISOString(),respostas},null,2)],{type:'application/json'}));a.download='respostas-banca.json';a.click();URL.revokeObjectURL(a.href)};</script></html>`);
console.log(`Banca offline pronta: ${pares.length} pares cegos C, ${rascunhos.length} rascunhos A/B; IA US$0. Index: ${publico}/index.html`);
