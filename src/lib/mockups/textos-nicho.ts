// Textos dos mockups que não podem vir das respostas cruas do onboarding (auditoria A3): o par de antes e depois, os
// itens de lista e o miolo do carrossel. Escritos uma vez por nicho, sem número nem promessa, falando com o cliente do
// nicho. Em saúde, nada de conselho de saúde (dormir, beber água, se exercitar): a marca não deu esse conselho (N4). A resposta da pessoa só vai para o post quando ele é, de fato, a fala dela (frase em destaque, bastidor).
// Sem custo: nenhuma chamada de IA.
import type { Nicho } from "@/lib/types";

export interface TextosNicho {
  /** Pares [antes, depois]: o jeito de sempre e o jeito novo, do ponto de vista do cliente do nicho. */
  antesDepois: [string, string][];
  /** Listas de 3 itens curtos, que dá vontade de salvar. */
  listas: [string, string, string][];
}

export const TEXTOS_NICHO: Record<Nicho, TextosNicho> = {
  "ecommerce-dtc": {
    antesDepois: [
      ["Comprar online e torcer para servir", "Saber como fica antes de clicar em comprar"],
      ["Descobrir o frete só no fim da compra", "Saber o custo total antes de encher o carrinho"],
    ],
    listas: [
      ["Compare pelo uso, não pelo preço", "Leia a avaliação de quem já usou", "Guarde a embalagem até testar"],
      ["Confira as medidas, não só o tamanho", "Veja o produto em uso real", "Leia a política de troca antes"],
    ],
  },
  fintech: {
    antesDepois: [
      ["Anotar gastos numa planilha que ninguém abre", "Ver para onde o dinheiro vai sem planilha"],
      ["Descobrir a taxa só na fatura", "Saber o custo antes de pagar"],
    ],
    listas: [
      ["Separe o dinheiro do mês no dia do pagamento", "Revise as assinaturas esquecidas", "Tenha uma reserva antes de investir"],
      ["Compare o custo total, não a parcela", "Leia a taxa do ano, não a do mês", "Desconfie de retorno garantido"],
    ],
  },
  healthtech: {
    antesDepois: [
      ["Esperar semanas por uma consulta", "Ter acompanhamento sem sair de casa"],
      ["Procurar sintoma na internet de madrugada", "Tirar a dúvida com quem entende"],
    ],
    // Sobre o serviço (escolher, perguntar, quando procurar), nunca conselho de saúde que a marca não deu (N4).
    listas: [
      ["Como escolher o profissional certo", "O que perguntar na primeira consulta", "Quando é hora de procurar ajuda"],
      ["O que levar para a primeira consulta", "Como saber se o atendimento é para você", "Quais dúvidas vale anotar antes"],
    ],
  },
  edtech: {
    antesDepois: [
      ["Assistir à aula e esquecer tudo na semana seguinte", "Aprender praticando um pouco por dia"],
      ["Estudar sem saber por onde começar", "Seguir um plano feito para o seu objetivo"],
    ],
    listas: [
      ["Estude em blocos curtos", "Explique o que aprendeu para alguém", "Revise no dia seguinte"],
      ["Defina um objetivo por semana", "Tente antes de ver a resposta", "Anote o que você errou"],
    ],
  },
  "saas-b2b": {
    antesDepois: [
      ["Relatório montado à mão toda sexta", "O número certo na tela quando você precisa"],
      ["Informação espalhada em cinco planilhas", "Um lugar só que o time inteiro usa"],
    ],
    listas: [
      ["Comece pelo processo que mais trava", "Meça antes de automatizar", "Treine o time junto com a ferramenta"],
      ["Documente o que funciona", "Corte a reunião que podia ser um e-mail", "Olhe os números toda semana"],
    ],
  },
  "marketing-agencias": {
    antesDepois: [
      ["Postar todo dia sem saber o que funciona", "Postar menos e repetir o que traz cliente"],
      ["Relatório cheio de curtidas", "Relatório que mostra venda"],
    ],
    listas: [
      ["Defina para quem você fala", "Repita o que já deu certo", "Olhe salvamentos, não curtidas"],
      ["Uma ideia por post", "Abra com o problema do cliente", "Termine dizendo o próximo passo"],
    ],
  },
  "servicos-locais": {
    antesDepois: [
      ["Cliente que some depois da primeira visita", "Cliente que volta e indica"],
      ["Agenda cheia num dia e vazia no outro", "Agenda organizada, com lembrete para o cliente"],
    ],
    listas: [
      ["Responda a mensagem no mesmo dia", "Peça a avaliação logo depois do atendimento", "Mostre quem faz o trabalho"],
      ["Poste o que o cliente mais pergunta", "Deixe horário e endereço fáceis de achar", "Mostre o trabalho pronto"],
    ],
  },
  "ia-dev": {
    antesDepois: [
      ["Copiar código da IA sem entender", "Usar a IA e saber o que ela escreveu"],
      ["Horas procurando um erro em produção", "O erro achado por um teste antes de subir"],
    ],
    listas: [
      ["Escreva o teste antes da correção", "Leia a mensagem de erro inteira", "Faça commits pequenos"],
      ["Peça à IA o porquê, não só o código", "Revise o que ela escreveu", "Guarde os pedidos que funcionam"],
    ],
  },
  // Profissionais liberais. Advocacia: nunca promessa de causa ganha; fala de direito, prazo e documento.
  advocacia: {
    antesDepois: [
      ["Assinar o contrato e ler depois", "Tirar as dúvidas antes de assinar"],
      ["Perder o prazo por não saber que ele existia", "Saber o prazo e juntar os documentos com calma"],
    ],
    listas: [
      ["Guarde cópia de tudo que você assina", "Anote datas e prazos", "Pergunte antes de decidir"],
      ["O que levar para a primeira conversa", "Quais documentos separar", "Que perguntas fazer ao advogado"],
    ],
  },
  contabilidade: {
    antesDepois: [
      ["Misturar a conta da empresa com a pessoal", "Saber quanto a empresa ganha de verdade"],
      ["Descobrir o imposto no dia de pagar", "Saber o imposto antes de fechar a venda"],
    ],
    listas: [
      ["Separe a conta da empresa da sua", "Guarde as notas do mês", "Confira as datas de pagamento"],
      ["O que muda ao sair do MEI", "Quando vale trocar de regime", "Que documentos o contador pede"],
    ],
  },
  arquitetura: {
    antesDepois: [
      ["Começar a obra sem projeto", "Saber o custo antes de quebrar a primeira parede"],
      ["Escolher o acabamento pela foto", "Escolher pelo uso de todo dia"],
    ],
    listas: [
      ["Defina o orçamento antes do projeto", "Pense no uso de cada cômodo", "Deixe uma folga para imprevistos"],
      ["O que perguntar antes de contratar", "Quais etapas a obra tem", "O que conferir na entrega"],
    ],
  },
  consultoria: {
    antesDepois: [
      ["Decidir no feeling e descobrir o erro no fim do mês", "Decidir olhando os números da semana"],
      ["Um dono que resolve tudo sozinho", "Um time que sabe o que fazer sem perguntar"],
    ],
    listas: [
      ["Escreva o processo que mais se repete", "Defina um número para acompanhar", "Revise uma vez por semana"],
      ["Onde a empresa perde tempo", "Onde perde dinheiro", "O que dá para delegar primeiro"],
    ],
  },
  // Saúde e bem-estar: sobre o serviço (escolher, perguntar, quando procurar), nunca conselho de saúde nem promessa de
  // resultado.
  odontologia: {
    antesDepois: [
      ["Ir ao dentista só quando dói", "Saber quando marcar a revisão"],
      ["Chegar à consulta sem saber o que perguntar", "Sair da consulta entendendo o tratamento"],
    ],
    listas: [
      ["O que perguntar na primeira consulta", "Como entender o orçamento", "Quando é hora de marcar retorno"],
      ["Como escolher o seu dentista", "O que levar para a consulta", "Quais dúvidas vale anotar antes"],
    ],
  },
  estetica: {
    antesDepois: [
      ["Escolher o procedimento pela moda", "Escolher com avaliação e informação"],
      ["Marcar sem saber quem vai atender", "Conhecer a formação de quem atende"],
    ],
    listas: [
      ["O que perguntar na avaliação", "Como conferir a formação do profissional", "Quais cuidados pedir antes e depois"],
      ["Como escolher a clínica", "O que o orçamento precisa dizer", "Quando esperar para decidir"],
    ],
  },
  nutricao: {
    antesDepois: [
      ["Seguir a dieta da moda", "Ter um plano feito para a sua rotina"],
      ["Chegar à consulta sem saber o que contar", "Chegar com a sua rotina anotada"],
    ],
    listas: [
      ["O que perguntar na primeira consulta", "Como escolher o seu nutricionista", "O que anotar antes de ir"],
      ["Como é uma consulta de nutrição", "O que levar para o retorno", "Quando vale procurar ajuda"],
    ],
  },
  psicologia: {
    antesDepois: [
      ["Adiar a terapia até não aguentar mais", "Saber quando é hora de procurar ajuda"],
      ["Achar que terapia é só para crise", "Entender para que a terapia serve"],
    ],
    listas: [
      ["Como escolher o seu psicólogo", "O que perguntar na primeira sessão", "Como saber se a abordagem combina com você"],
      ["O que esperar das primeiras sessões", "Como falar do que você sente", "Quando é hora de procurar ajuda"],
    ],
  },
  fitness: {
    antesDepois: [
      ["Copiar o treino de outra pessoa", "Treinar com um plano pensado para você"],
      ["Começar forte e parar na terceira semana", "Começar do seu nível e seguir"],
    ],
    listas: [
      ["O que perguntar ao escolher o personal", "Como conferir a formação de quem treina você", "O que contar na primeira avaliação"],
      ["Como escolher a academia", "O que observar na aula experimental", "Quando é hora de ajustar o treino"],
    ],
  },
  // Varejo e consumo.
  moda: {
    antesDepois: [
      ["Comprar pela foto e descobrir que não veste bem", "Saber como a peça veste antes de comprar"],
      ["Um armário cheio e nada para vestir", "Peças que combinam entre si"],
    ],
    listas: [
      ["Confira as medidas, não só o tamanho", "Veja a peça em uso real", "Leia a composição do tecido"],
      ["Como a peça é feita", "Como cuidar para durar", "Com o que ela combina"],
    ],
  },
  beleza: {
    antesDepois: [
      ["Comprar o produto pela propaganda", "Escolher pelo seu tipo de pele e de cabelo"],
      ["Sair do salão sem saber manter em casa", "Sair sabendo como manter"],
    ],
    listas: [
      ["O que perguntar antes do procedimento", "Como manter o resultado em casa", "Quando voltar ao salão"],
      ["Como escolher o produto certo", "Como ler o rótulo", "O que o profissional precisa saber de você"],
    ],
  },
  alimentacao: {
    antesDepois: [
      ["Pedir no escuro e torcer para chegar bem", "Saber como o prato é feito e como chega"],
      ["Escolher pelo preço do cardápio", "Escolher sabendo o que vai no prato"],
    ],
    listas: [
      ["Como o prato é feito", "O que muda na versão para viagem", "Como guardar o que sobrou"],
      ["O que pedir na primeira vez", "Como fazer a encomenda com antecedência", "O que perguntar sobre ingredientes"],
    ],
  },
  pets: {
    antesDepois: [
      ["Levar ao veterinário só quando o bicho adoece", "Saber quando marcar a consulta de rotina"],
      ["Escolher o banho e tosa pelo preço", "Escolher sabendo como o seu pet é tratado"],
    ],
    listas: [
      ["O que perguntar na primeira consulta", "Como escolher o pet shop", "O que levar no primeiro banho"],
      ["Como preparar o pet para a visita", "Que dúvidas anotar antes", "Quando é hora de procurar ajuda"],
    ],
  },
  medicina: {
    antesDepois: [
      ["Sair da consulta sem entender o que o médico disse", "Sair sabendo o próximo passo do cuidado"],
      ["Procurar o sintoma na internet antes de marcar", "Saber quando vale marcar a consulta"],
    ],
    listas: [
      ["O que levar na primeira consulta", "Que dúvidas anotar antes", "Como contar o histórico"],
      ["Como se preparar para o exame", "O que perguntar sobre o resultado", "Quando pedir retorno"],
    ],
  },
  fisioterapia: {
    antesDepois: [
      ["Esperar a dor passar sozinha", "Saber quando vale procurar avaliação"],
      ["Fazer exercício de vídeo sem orientação", "Fazer o que foi pensado para o seu caso"],
    ],
    listas: [
      ["O que contar na primeira avaliação", "Que exame levar", "Que roupa usar na sessão"],
      ["Como anotar quando a dor aparece", "O que perguntar ao fisioterapeuta", "Como seguir os exercícios em casa"],
    ],
  },
  seguros: {
    antesDepois: [
      ["Contratar o seguro mais barato e torcer", "Saber o que a apólice cobre antes de assinar"],
      ["Descobrir a franquia só na hora do sinistro", "Conhecer franquia e cobertura desde o começo"],
    ],
    listas: [
      ["O que ler na apólice", "Que pergunta fazer ao corretor", "Onde guardar os documentos"],
      ["Como comparar duas propostas", "O que muda na renovação", "O que fazer na hora do sinistro"],
    ],
  },
  imobiliario: {
    antesDepois: [
      ["Visitar imóvel sem saber o que olhar", "Visitar com uma lista do que conferir"],
      ["Descobrir os custos da compra no cartório", "Saber os custos antes de dar a entrada"],
    ],
    listas: [
      ["O que conferir na visita", "Que documento pedir", "Que custo somar ao preço"],
      ["Como comparar dois imóveis", "O que perguntar ao corretor", "Como ler o contrato de aluguel"],
    ],
  },
  fotografia: {
    antesDepois: [
      ["Chegar ao ensaio sem saber o que vestir", "Chegar com o figurino combinado"],
      ["Escolher o fotógrafo só pelo preço", "Escolher pelo estilo do portfólio"],
    ],
    listas: [
      ["O que combinar antes do ensaio", "Que roupa levar", "Como escolher o lugar"],
      ["O que perguntar ao fotógrafo", "Como escolher as fotos", "Quando recebe o material"],
    ],
  },
  turismo: {
    antesDepois: [
      ["Montar a viagem sozinho em dez abas abertas", "Ter o roteiro organizado num lugar só"],
      ["Descobrir na véspera que faltava um documento", "Saber com antecedência o que levar e o que pedir"],
    ],
    listas: [
      ["Que documento conferir antes", "O que levar na bagagem de mão", "Como organizar o roteiro"],
      ["O que perguntar na agência", "Como escolher a época da viagem", "O que fazer se o voo atrasar"],
    ],
  },
  hotelaria: {
    antesDepois: [
      ["Reservar pela foto e se surpreender na chegada", "Saber como é o quarto antes de reservar"],
      ["Pagar taxa de plataforma sem perceber", "Reservar direto com quem hospeda"],
    ],
    listas: [
      ["O que perguntar antes de reservar", "O que conferir no check-in", "Como pedir o horário de chegada"],
      ["Como escolher o quarto", "O que a diária inclui", "Como falar com a recepção antes"],
    ],
  },
  escolas: {
    antesDepois: [
      ["Escolher a escola só pela distância", "Escolher sabendo como a escola ensina"],
      ["Descobrir as regras no primeiro dia de aula", "Conhecer a rotina antes da matrícula"],
    ],
    listas: [
      ["O que perguntar na visita", "Que espaço conhecer", "Como é a comunicação com as famílias"],
      ["Como preparar a criança para o primeiro dia", "O que ter na mochila", "Como acompanhar a rotina"],
    ],
  },
  automotivo: {
    antesDepois: [
      ["Levar o carro à oficina só quando quebra", "Saber quando fazer a revisão"],
      ["Aprovar o serviço sem entender o orçamento", "Entender cada item antes de aprovar"],
    ],
    listas: [
      ["O que conferir no orçamento", "Que barulho vale avisar", "O que perguntar ao mecânico"],
      ["Como preparar o carro para viagem", "O que olhar no painel", "Quando trocar o óleo pelo manual"],
    ],
  },
  artesanato: {
    antesDepois: [
      ["Achar caro sem saber quanto trabalho tem", "Entender o tempo e o material de cada peça"],
      ["Encomendar sem combinar detalhe", "Combinar medida, cor e prazo antes"],
    ],
    listas: [
      ["O que combinar na encomenda", "Como cuidar da peça", "Que material pedir"],
      ["Como escolher um presente feito à mão", "O que perguntar ao artesão", "Como guardar a peça"],
    ],
  },
  "maternidade-infantil": {
    antesDepois: [
      ["Comprar o enxoval pela lista pronta", "Comprar o que faz sentido para a sua rotina"],
      ["Ouvir mil palpites sem saber em quem confiar", "Ter uma fonte com quem tirar dúvidas"],
    ],
    listas: [
      ["O que entra no enxoval de verdade", "O que dá para deixar para depois", "O que perguntar na loja"],
      ["Como organizar a mala da maternidade", "Que roupa levar", "O que perguntar à consultora"],
    ],
  },
  agro: {
    antesDepois: [
      ["Decidir a safra pelo que o vizinho plantou", "Decidir pelos números da própria fazenda"],
      ["Anotar a produção no caderno", "Ver a produção organizada por talhão"],
    ],
    listas: [
      ["O que anotar em cada safra", "Que número acompanhar", "O que perguntar ao agrônomo"],
      ["Como planejar a compra de insumos", "O que conferir antes do plantio", "Como organizar a colheita"],
    ],
  },
  "ti-servicos": {
    antesDepois: [
      ["Chamar o suporte só quando tudo para", "Ter manutenção antes do problema"],
      ["Descobrir que o backup não funcionava", "Testar a cópia antes de precisar"],
    ],
    listas: [
      ["O que conferir no backup", "Que senha trocar primeiro", "O que pedir ao suporte"],
      ["Como escolher um fornecedor de TI", "O que deve estar no contrato", "Como saber se o serviço está em dia"],
    ],
  },
  franquias: {
    antesDepois: [
      ["Escolher a franquia pelo nome famoso", "Escolher pelo que a rede entrega ao franqueado"],
      ["Descobrir os custos depois de assinar", "Saber taxa, royalties e capital de giro antes"],
    ],
    listas: [
      ["O que perguntar à franqueadora", "Com que franqueado conversar", "Que documento ler antes"],
      ["Como avaliar o ponto", "O que o suporte da rede inclui", "Que custo mensal entra na conta"],
    ],
  },
  farmacia: {
    antesDepois: [
      ["Tomar o remédio do jeito que lembrou", "Tirar a dúvida com o farmacêutico antes"],
      ["Comprar pelo nome que ouviu falar", "Perguntar se serve para o seu caso"],
    ],
    listas: [
      ["O que perguntar no balcão", "Como guardar o remédio em casa", "Quando procurar o médico"],
      ["Como organizar os horários", "O que levar na receita", "Que dúvida anotar"],
    ],
  },
  "financas-pessoais": {
    antesDepois: [
      ["Descobrir no fim do mês para onde foi o dinheiro", "Saber antes para onde ele vai"],
      ["Investir porque alguém indicou", "Entender o investimento antes de pôr dinheiro"],
    ],
    listas: [
      ["O que anotar no orçamento", "Que conta olhar primeiro", "Quando montar a reserva"],
      ["Como sair do cartão rotativo", "Que pergunta fazer ao assessor", "O que conferir antes de investir"],
    ],
  },
  "rh-carreira": {
    antesDepois: [
      ["Mandar o mesmo currículo para tudo", "Ajustar o currículo para cada vaga"],
      ["Chegar à entrevista sem saber o que falar", "Chegar com exemplos do que você fez"],
    ],
    listas: [
      ["O que tirar do currículo", "Como contar uma conquista", "O que perguntar ao recrutador"],
      ["Como se preparar para a entrevista", "O que pôr no LinkedIn", "Como pedir feedback"],
    ],
  },
  eventos: {
    antesDepois: [
      ["Fechar fornecedor pelo preço e torcer", "Fechar sabendo o que está no contrato"],
      ["Resolver tudo sozinha na semana da festa", "Ter um cronograma com tudo combinado"],
    ],
    listas: [
      ["O que perguntar ao buffet", "Que prazo combinar com cada fornecedor", "O que conferir na véspera"],
      ["Como montar a lista de convidados", "O que entra no contrato", "Quem cuida do dia"],
    ],
  },
  autoescola: {
    antesDepois: [
      ["Marcar o exame sem se sentir pronto", "Marcar quando dirigir já está tranquilo"],
      ["Decorar a prova sem entender", "Entender a regra antes da prova"],
    ],
    listas: [
      ["O que treinar antes do exame", "Como perder o medo da baliza", "O que levar no dia"],
      ["Como escolher a autoescola", "Quantas aulas fazer", "O que perguntar ao instrutor"],
    ],
  },
  musica: {
    antesDepois: [
      ["Estudar a música inteira de uma vez", "Estudar um trecho até sair limpo"],
      ["Desistir na primeira dificuldade", "Ter uma rotina curta todo dia"],
    ],
    listas: [
      ["Como montar a rotina de estudo", "O que treinar primeiro", "Como escolher o instrumento"],
      ["O que levar na primeira aula", "Como estudar sozinho entre as aulas", "Quando trocar de instrumento"],
    ],
  },
  construcao: {
    antesDepois: [
      ["Começar a obra sem orçamento fechado", "Saber o custo antes da primeira parede"],
      ["Contratar pelo menor preço", "Contratar quem mostra obra entregue"],
    ],
    listas: [
      ["O que pedir no orçamento", "Que documento a obra precisa", "O que conferir toda semana"],
      ["Como escolher o material", "O que entra no contrato", "Quando chamar o engenheiro"],
    ],
  },
  "energia-solar": {
    antesDepois: [
      ["Instalar placa pelo preço mais baixo", "Entender o projeto antes de fechar"],
      ["Achar que a conta some sozinha", "Saber o que muda na conta de luz"],
    ],
    listas: [
      ["O que perguntar à integradora", "Que documento a instalação pede", "Como acompanhar a geração"],
      ["Como saber o tamanho do sistema", "O que olhar na garantia", "Quando limpar as placas"],
    ],
  },
  industria: {
    antesDepois: [
      ["Parar a linha quando a máquina quebra", "Fazer a manutenção antes da parada"],
      ["Medir a produção no fim do mês", "Acompanhar a produção todo dia"],
    ],
    listas: [
      ["O que anotar na passagem de turno", "Que indicador olhar primeiro", "Como evitar retrabalho"],
      ["Como organizar o almoxarifado", "O que entra no plano de manutenção", "Como treinar quem chega"],
    ],
  },
  logistica: {
    antesDepois: [
      ["Descobrir o atraso quando o cliente reclama", "Saber do atraso antes do cliente"],
      ["Escolher o frete só pelo preço", "Escolher pelo prazo que cumpre"],
    ],
    listas: [
      ["O que conferir na coleta", "Como embalar para não avariar", "Que dado acompanhar na entrega"],
      ["Como calcular o frete", "O que entra no contrato com a transportadora", "Como avisar o cliente do prazo"],
    ],
  },
};

/** O assunto do nicho para as frases-modelo quando não há segmento ("O que ninguém te conta sobre saúde"). */
export const TEMA_DO_NICHO: Record<Nicho, string> = {
  "saas-b2b": "gestão",
  fintech: "finanças",
  healthtech: "saúde",
  edtech: "estudos",
  "ecommerce-dtc": "compras online",
  "marketing-agencias": "marketing",
  "servicos-locais": "atendimento",
  "ia-dev": "tecnologia",
  advocacia: "os seus direitos",
  contabilidade: "impostos",
  arquitetura: "reforma",
  consultoria: "gestão",
  odontologia: "saúde bucal",
  estetica: "estética",
  nutricao: "alimentação",
  psicologia: "saúde mental",
  fitness: "treino",
  moda: "moda",
  beleza: "beleza",
  alimentacao: "comida",
  pets: "pets",
  medicina: "saúde",
  fisioterapia: "dor e movimento",
  seguros: "seguros",
  imobiliario: "imóveis",
  fotografia: "fotos",
  turismo: "viagens",
  hotelaria: "hospedagem",
  escolas: "escola",
  automotivo: "o seu carro",
  artesanato: "peças feitas à mão",
  "maternidade-infantil": "maternidade",
  agro: "o campo",
  "ti-servicos": "tecnologia na empresa",
  franquias: "franquias",
  farmacia: "remédio e cuidado",
  "financas-pessoais": "dinheiro",
  "rh-carreira": "carreira",
  eventos: "eventos",
  autoescola: "a habilitação",
  musica: "música",
  construcao: "obra",
  "energia-solar": "energia solar",
  industria: "a fábrica",
  logistica: "entregas",
};

/** Um índice estável por marca (a mesma marca vê sempre o mesmo texto; marcas diferentes variam). */
export function indiceDaMarca(marca: string, tamanho: number): number {
  let h = 0;
  for (const c of marca) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return tamanho ? h % tamanho : 0;
}

/**
 * Título de cada lista de TEXTOS_NICHO.listas (mesma ordem), para a capa do passo a passo e do checklist dos mockups
 * (R10, auditoria da folha da Cora): a capa promete o que os itens entregam, com o assunto do nicho, nunca a frase
 * genérica "3 coisas para saber sobre X". Sem número, sem promessa de resultado (saúde, obra, sistema).
 */
export const TITULOS_DAS_LISTAS: Record<Nicho, [string, string]> = {
  "ecommerce-dtc": ["Como acertar na compra online", "Antes de clicar em comprar"],
  fintech: ["Para o dinheiro do mês durar até o fim", "Antes de aceitar qualquer parcela"],
  healthtech: ["Como escolher quem vai cuidar de você", "Antes da primeira consulta"],
  edtech: ["Para lembrar do que você estudou", "Para estudar sem travar"],
  "saas-b2b": ["Antes de comprar uma ferramenta nova", "Para o time parar de apagar incêndio"],
  "marketing-agencias": ["Para saber o que funciona no seu perfil", "Para o post ser lido até o fim"],
  "servicos-locais": ["Para o cliente voltar", "Para quem procura achar você"],
  "ia-dev": ["Para achar o erro mais rápido", "Para usar IA sem perder o controle do código"],
  advocacia: ["Para se proteger antes de assinar", "Antes da primeira conversa com o advogado"],
  contabilidade: ["Para o mês fechar sem susto", "Antes de mudar de regime"],
  arquitetura: ["Antes de começar a obra", "Antes de contratar um arquiteto"],
  consultoria: ["Para sair do modo apagar incêndio", "Para achar onde a empresa perde"],
  odontologia: ["Para entender o seu tratamento", "Antes de marcar com um dentista novo"],
  estetica: ["Antes de fazer um procedimento", "Para escolher a clínica com segurança"],
  nutricao: ["Antes da primeira consulta de nutrição", "Para aproveitar o acompanhamento"],
  psicologia: ["Para escolher quem vai te ouvir", "Para começar a terapia com menos medo"],
  fitness: ["Antes de escolher quem vai treinar você", "Para o treino seguir depois do primeiro mês"],
  moda: ["Antes de comprar uma peça online", "Para a peça durar mais"],
  beleza: ["Para cuidar do resultado depois do salão", "Antes de comprar um produto novo"],
  alimentacao: ["Para o pedido chegar como você imaginou", "Antes de fazer a primeira encomenda"],
  pets: ["Para o primeiro dia do seu pet", "Antes de levar o pet ao veterinário"],
  medicina: ["Para sair da consulta entendendo tudo", "Antes e depois do exame"],
  fisioterapia: ["Antes da primeira sessão", "Para acompanhar a sua recuperação"],
  seguros: ["Para não ter surpresa na apólice", "Antes de renovar o seguro"],
  imobiliario: ["Antes de fechar um imóvel", "Para escolher entre dois imóveis"],
  fotografia: ["Para o ensaio sair do jeito que você quer", "Antes de fechar com um fotógrafo"],
  turismo: ["Antes de embarcar", "Antes de fechar a viagem"],
  hotelaria: ["Antes de reservar uma hospedagem", "Para a estadia não ter surpresa"],
  escolas: ["Na visita à escola", "Para o primeiro dia de aula"],
  automotivo: ["Antes de aprovar o serviço do carro", "Antes de pegar a estrada"],
  artesanato: ["Antes de encomendar uma peça feita à mão", "Para dar um presente feito à mão"],
  "maternidade-infantil": ["Para montar o enxoval sem exagero", "Para a mala da maternidade"],
  agro: ["Para decidir a próxima safra com dado", "Antes do plantio"],
  "ti-servicos": ["Para não perder os dados da empresa", "Antes de contratar um suporte de TI"],
  franquias: ["Antes de assinar com uma franqueadora", "Para escolher o ponto da franquia"],
  farmacia: ["Para tomar o remédio do jeito certo", "Para organizar os remédios da casa"],
  "financas-pessoais": ["Para o salário durar o mês", "Antes de investir o primeiro real"],
  "rh-carreira": ["Para o currículo chamar a entrevista", "Antes da entrevista"],
  eventos: ["Para o evento não virar correria", "Antes de fechar a festa"],
  autoescola: ["Antes do exame do Detran", "Para escolher a autoescola"],
  musica: ["Para não desistir do instrumento", "Para aproveitar as aulas"],
  construcao: ["Para a obra caber no orçamento", "Antes de assinar com a construtora"],
  "energia-solar": ["Antes de instalar energia solar", "Para cuidar do seu sistema solar"],
  industria: ["Para a passagem de turno não perder informação", "Para organizar a manutenção da fábrica"],
  logistica: ["Para a carga chegar inteira", "Antes de fechar com uma transportadora"],
};
